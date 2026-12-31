import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { type Backup, BackupFileName, type BackupInfo } from "#shared/models/backup.ts";
import type { Core } from "../../core.ts";
import { readSchemaVersion } from "../../db/db.ts";
import { SCHEMA_VERSION } from "../../db/migrations.ts";
import { schemaDifferences } from "../../db/structure.ts";
import { AppError } from "../../errors.ts";

/** What the database file at `path` holds; null when it does not open as a database or a query fails. */
function readBackupInfo(path: string): BackupInfo | null {
	try {
		using db = new Database(path, { readonly: true });
		const counts = z
			.object({ users: z.int(), tasks: z.int(), lastEventAt: z.iso.datetime().nullable() })
			.parse(
				db
					.query(
						"SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM tasks) AS tasks, (SELECT created_at FROM events ORDER BY id DESC LIMIT 1) AS lastEventAt",
					)
					.get(),
			);
		return { schemaVersion: readSchemaVersion(db), schemaDifferences: schemaDifferences(db), ...counts };
	} catch {
		return null;
	}
}

function readBackup(path: string, name: string): Backup {
	return { name, sizeBytes: statSync(path).size, info: readBackupInfo(path) };
}

/** The backup files under the data path. A system service: it owns no table and works on the file system. */
export class BackupService {
	constructor(private readonly core: Core) {}

	/**
	 * A consistent copy of the database as a new file in `backups/`, named by the current UTC second plus `-suffix`, which
	 * must fit a `BackupName`.
	 */
	createBackup(suffix?: string): Backup {
		const dir = this.backupsDir();
		mkdirSync(dir, { recursive: true });
		const second = new Date().toISOString().replace(/\.\d+Z$/, "Z");
		const name = `taskwe-${second.replace(/:/g, "-")}${suffix === undefined ? "" : `-${suffix}`}.db`;
		if (existsSync(join(dir, name))) throw new AppError("invalid_request", "A backup was made this second; try again");
		this.core.db.query("VACUUM INTO $path").run({ path: join(dir, name) });
		return readBackup(join(dir, name), name);
	}

	/**
	 * Save `content` as the backup file `name` in `backups/`. The file is written as `upload.tmp` and read first: it is
	 * refused, and nothing is kept, when its info cannot be read. `invalid_request` when a file named `name` exists.
	 */
	uploadBackup(name: string, content: Uint8Array): Backup {
		const dir = this.backupsDir();
		mkdirSync(dir, { recursive: true });
		const path = join(dir, name);
		if (existsSync(path)) throw new AppError("invalid_request", `Backup "${name}" exists`);
		const tmp = join(dir, "upload.tmp");
		writeFileSync(tmp, content);
		try {
			if (readBackupInfo(tmp) === null) throw new AppError("invalid_request", "The file is not a taskwe database");
			renameSync(tmp, path);
		} finally {
			rmSync(tmp, { force: true });
		}
		return readBackup(path, name);
	}

	/**
	 * Every backup file, newest last event first, then by name; files with no info last. A file in the folder whose name
	 * is not a `BackupFileName` is left out.
	 */
	listBackups(): Backup[] {
		const dir = this.backupsDir();
		mkdirSync(dir, { recursive: true });
		return readdirSync(dir)
			.filter((name) => BackupFileName.safeParse(name).success)
			.map((name) => readBackup(join(dir, name), name))
			.sort((a, b) => (b.info?.lastEventAt ?? "").localeCompare(a.info?.lastEventAt ?? "") || a.name.localeCompare(b.name));
	}

	/** The path of the backup file `name`. `not_found` for a name that is not a `BackupFileName` or a file that is gone. */
	getBackupPath(name: string): string {
		const path = join(this.backupsDir(), name);
		if (!BackupFileName.safeParse(name).success || !existsSync(path))
			throw new AppError("not_found", `Backup "${name}" not found`);
		return path;
	}

	/**
	 * Rename the backup file `name` to `newName`, a `BackupName`; the answer is the renamed backup.
	 * `not_found` as `getBackupPath`. `invalid_request` when a file named `newName` exists.
	 */
	renameBackup(name: string, newName: string): Backup {
		const path = this.getBackupPath(name);
		if (newName === name) return readBackup(path, name);
		const newPath = join(this.backupsDir(), newName);
		// A case-only rename finds its own file on a case-insensitive filesystem, such as macOS in development.
		if (existsSync(newPath) && statSync(newPath).ino !== statSync(path).ino) {
			throw new AppError("invalid_request", `Backup "${newName}" exists`);
		}
		renameSync(path, newPath);
		return readBackup(newPath, newName);
	}

	/** Remove the backup file `name`. `not_found` as `getBackupPath`. */
	deleteBackup(name: string): void {
		rmSync(this.getBackupPath(name));
	}

	/**
	 * Replace the live database with the backup file `name`, by `actor`, in this order: the file is checked, the current
	 * database is backed up with `createBackup`, and `Core.replaceDatabase` swaps the file in. Then every session of the
	 * file is deleted, so everyone logs in again, every token of an agent of the chat ends, and the restore's event is
	 * recorded in the restored database. The id counters end at the higher of the two databases': an older backup would
	 * otherwise give new rows the ids of rows written since, and a task id lives on in links and mentions. The answer is
	 * the backup made before the swap. `not_found` as `getBackupPath`. `invalid_request` for a file that is not a SQLite
	 * database, fails its integrity check, or has a schema version or a schema other than this build's: a backup restores
	 * only with a binary of its schema.
	 */
	restoreBackup(actor: string, name: string): Backup {
		const source = this.getBackupPath(name);
		this.checkBackupFile(source);
		const backup = this.createBackup();
		const counters = z
			.array(z.object({ name: z.string(), seq: z.int() }))
			.parse(this.core.db.query("SELECT name, seq FROM sqlite_sequence").all());
		this.core.replaceDatabase(source);
		this.core.services.chat.revokeAllAgentTokens();
		this.core.db.transaction(() => {
			// The file's sessions include tokens that browsers may still hold, a logged-out one too: none survives.
			this.core.services.auth.deleteAllSessions();
			// sqlite_sequence has no key: a table without rows has no row, and a lower one is replaced.
			for (const { name, seq } of counters) {
				this.core.db.query("DELETE FROM sqlite_sequence WHERE name = $name AND seq < $seq").run({ name, seq });
				this.core.db
					.query(
						"INSERT INTO sqlite_sequence (name, seq) SELECT $name, $seq WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = $name)",
					)
					.run({ name, seq });
			}
			// After the counters, so the id of the event repeats no id of the replaced database.
			this.core.services.event.recordEvent({
				kind: "backup.restored",
				taskId: null,
				actor,
				data: { name },
				createdAt: new Date().toISOString(),
			});
		})();
		return backup;
	}

	private checkBackupFile(source: string): void {
		let integrity: string;
		let version: number;
		let differences: string[];
		try {
			using db = new Database(source, { readonly: true });
			integrity = z.object({ integrity_check: z.string() }).parse(db.query("PRAGMA integrity_check").get()).integrity_check;
			version = readSchemaVersion(db);
			differences = schemaDifferences(db);
		} catch (e) {
			throw new AppError("invalid_request", "The file is not a SQLite database", { cause: e });
		}
		if (integrity !== "ok") throw new AppError("invalid_request", `The file is damaged: ${integrity}`);
		if (version !== SCHEMA_VERSION) {
			throw new AppError("invalid_request", `The file has schema version ${version}; this build needs ${SCHEMA_VERSION}`);
		}
		// The version alone is not enough: a file of an older release may carry the same number with other tables.
		if (differences.length > 0) {
			throw new AppError("invalid_request", `The file's schema differs from this build's: ${differences.join("; ")}`);
		}
	}

	private backupsDir(): string {
		if (this.core.config.dataPath === null) throw new AppError("invalid_request", "An in-memory database has no backups");
		return join(this.core.config.dataPath, "backups");
	}
}
