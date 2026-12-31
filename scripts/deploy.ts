// Deploy to a Debian or Ubuntu host over SSH, fresh or already running: docs/deployment.md. Every host step is a
// no-op when already done, so the same run serves the first deploy and an update. The firewall stays with the host
// owner. The service runs as a user of its own, whose closed home holds the binary and the data.
//
//   bun scripts/deploy.ts <ssh-host> [bun-target]     e.g. bun scripts/deploy.ts root@tasks.example.com bun-linux-arm64
//
// The target must match the host CPU; the default is bun-linux-x64. The script asks for the site's domain only when
// the host has no vhost file yet, and for the port only when it has no unit yet; an update keeps the current ones.
//
// Caddy layout: /etc/caddy/Caddyfile holds only the global options and `import /etc/caddy/sites/*.caddy`; every app
// owns its vhost file there, since Caddy cannot read the closed home of an app's user. The global file is written
// only when missing or still the package default; a file edited by hand that lacks the import stops the deploy, so
// another app on the same host keeps working.
import { join } from "node:path";
import pkg from "../package.json";

/** The name of the app. The user, the data folder, the unit, the vhost, and the binary have it too. */
const APP = pkg.name;
const HOME_DIR = `/home/${APP}`;
const BIN_DIR = `${HOME_DIR}/.local/bin`;
const DATA_DIR = `${HOME_DIR}/${APP}`;
const UNIT_PATH = `/etc/systemd/system/${APP}.service`;
const VHOST_PATH = `/etc/caddy/sites/${APP}.caddy`;
const IMPORT_LINE = "import /etc/caddy/sites/*.caddy";
const CADDY_REPO = "https://dl.cloudsmith.io/public/caddy/stable";
const CADDY_KEY_PATH = "/usr/share/keyrings/caddy-stable-archive-keyring.gpg";
const CADDY_LIST_PATH = "/etc/apt/sources.list.d/caddy-stable.list";

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

function run(step: string, command: string[], stdin?: string): void {
	console.log(`==> ${step}`);
	const { exitCode } = Bun.spawnSync(command, {
		cwd: join(import.meta.dir, ".."),
		stdin: stdin === undefined ? "ignore" : Buffer.from(stdin),
		stdout: "inherit",
		stderr: "inherit",
	});
	if (exitCode !== 0) fail(`${step}: exit code ${exitCode}`);
}

/** The file's content, or an empty string when the host has no such file. */
function readHostFile(host: string, path: string): string {
	const { exitCode, stdout } = Bun.spawnSync(["ssh", host, `cat ${path} 2>/dev/null || true`], { stderr: "inherit" });
	if (exitCode !== 0) fail(`ssh ${host}: exit code ${exitCode}`);
	return stdout.toString();
}

const [host, target = "bun-linux-x64"] = Bun.argv.slice(2);
if (host === undefined || Bun.argv.length > 4) fail("Usage: bun scripts/deploy.ts <ssh-host> [bun-target]");

// The domain and the port of the files an earlier run of this script wrote, else asked.
const domain = readHostFile(host, VHOST_PATH).match(/^([^\s:{]\S*) \{$/m)?.[1] ?? prompt("Domain of the site");
if (domain === null || domain === "") fail("A domain is required: Caddy serves the site on it");
// Another app on the host may already hold 3000.
const port = readHostFile(host, UNIT_PATH).match(/^Environment=PORT=(\d+)$/m)?.[1] ?? prompt("Port the app listens on", "3000");
if (port === null || !/^\d+$/.test(port)) fail("A numeric port is required");

run(`build ${target}`, ["just", "build", target]);
// Updating Caddy is the host owner's job, like the firewall: a package repository that is down must not stop a deploy.
// The package comes from Caddy's own repository: Debian and Ubuntu ship 2.6.2, and before 2.10.1 a reload leaves the
// open HTTP/3 connections of Chrome hanging. The list file names the path of the key.
run(`install caddy on ${host}`, [
	"ssh",
	host,
	`(command -v caddy >/dev/null || (apt-get update -q && apt-get install -y ca-certificates curl gnupg && curl -fsSL ${CADDY_REPO}/gpg.key | gpg --dearmor --yes -o ${CADDY_KEY_PATH} && curl -fsSL ${CADDY_REPO}/debian.deb.txt -o ${CADDY_LIST_PATH} && chmod o+r ${CADDY_KEY_PATH} ${CADDY_LIST_PATH} && apt-get update -q && apt-get install -y caddy)) && mkdir -p /etc/caddy/sites`,
]);
// The chmod and the chown run on every deploy: the closed home keeps the database away from the host's other users,
// and a file root copied in, such as a restored backup, becomes the service's.
run(`create the service user on ${host}`, [
	"ssh",
	host,
	`(id -u ${APP} >/dev/null 2>&1 || useradd -m -s /bin/bash ${APP}) && chmod 700 ${HOME_DIR} && mkdir -p ${BIN_DIR} ${DATA_DIR} && chown -R ${APP}:${APP} ${HOME_DIR}/.local ${DATA_DIR}`,
]);

const globalCaddyfile = readHostFile(host, "/etc/caddy/Caddyfile");
if (!globalCaddyfile.includes(IMPORT_LINE)) {
	// `dpkg -V` names the conffile only when it differs from the package's, so an empty match means the untouched
	// default, which is safe to replace. Any other file is someone's config: never overwrite it.
	const { exitCode, stdout } = Bun.spawnSync(["ssh", host, "dpkg -V caddy 2>/dev/null | grep /etc/caddy/Caddyfile || true"], {
		stderr: "inherit",
	});
	if (exitCode !== 0) fail(`ssh ${host}: exit code ${exitCode}`);
	if (globalCaddyfile !== "" && stdout.toString() !== "") {
		fail(
			`/etc/caddy/Caddyfile on ${host} was edited by hand and lacks "${IMPORT_LINE}". Add that line to it and run the deploy again.`,
		);
	}
	// Caddy runs without an ACME account email; the CA uses it only for expiry notices.
	const email = prompt("Email for the certificate authority (empty to skip)") ?? "";
	const globalBlock = email === "" ? "" : `{\n\temail ${email}\n}\n\n`;
	run(
		"write the global Caddyfile",
		["ssh", host, "cat > /etc/caddy/Caddyfile"],
		`# Nothing site-specific lives here. Each app owns its own vhost file in /etc/caddy/sites.\n${globalBlock}${IMPORT_LINE}\n`,
	);
}

run(
	"write the service unit",
	["ssh", host, `cat > ${UNIT_PATH}`],
	`[Unit]
Description=${APP}
After=network.target

[Service]
User=${APP}
Environment=DATA_PATH=${DATA_DIR}
Environment=PORT=${port}
Environment=SITE_URL=https://${domain}
EnvironmentFile=-${HOME_DIR}/${APP}.env
ExecStart=${BIN_DIR}/${APP}
Restart=on-failure

[Install]
WantedBy=multi-user.target
`,
);
run(
	"write the vhost Caddyfile",
	["ssh", host, `cat > ${VHOST_PATH}`],
	`${domain} {\n\tencode zstd gzip\n\treverse_proxy 127.0.0.1:${port}\n}\n`,
);
run("enable the service and reload caddy", [
	"ssh",
	host,
	`systemctl daemon-reload && systemctl enable ${APP} && systemctl reload caddy`,
]);
run(`upload to ${host}:${BIN_DIR}/${APP}.new`, ["scp", `dist/${APP}`, `${host}:${BIN_DIR}/${APP}.new`]);
// Before the swap, not after: a new binary that does not start ends the script there, and that is when it is needed.
console.log(`==> rollback, if needed after the swap:
    ssh ${host} 'cd ${BIN_DIR} && mv ${APP}.prev ${APP} && systemctl restart ${APP}'
    If this deploy migrated the database, ${DATA_DIR}/backups/ has a new file *-before-v*.db, and the previous binary
    does not start on the migrated database. After the command above, restore that file by hand: docs/deployment.md,
    "Backup and restore". The restore loses everything written since the deploy.`);
// The rename is atomic and the running process keeps the old file open, so the upload never hits "text file busy".
// `is-active` fails when the new binary died right after the restart, which `restart` itself does not report.
run("swap and restart", [
	"ssh",
	host,
	`cd ${BIN_DIR} && chown ${APP}:${APP} ${APP}.new && ([ ! -e ${APP} ] || mv -f ${APP} ${APP}.prev) && mv ${APP}.new ${APP} && systemctl restart ${APP} && sleep 1 && systemctl is-active ${APP}`,
]);
console.log(`==> done: https://${domain}`);
