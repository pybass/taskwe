import { z } from "zod";
import { AccessGate } from "./core/accessGate.ts";
import { Core, type ExternalApp } from "./core/core.ts";
import { createServer } from "./web/server.ts";

// Destructured: `Bun.env` is an index signature, and both the type check and the linter reject the other spellings.
const { DATA_PATH = "data", HOST = "127.0.0.1", AIWE_URL, AIWE_TOKEN, VOXO_URL, VOXO_TOKEN } = Bun.env;

/** The address and the token of the service `name`, or null when neither is set. One alone is a mistake in the setup, so the start fails. */
function readService(name: string, url: string | undefined, token: string | undefined): ExternalApp | null {
	if (url === undefined && token === undefined) return null;
	const service = z.object({ url: z.url({ protocol: /^https?$/ }), token: z.string().min(1) }).safeParse({ url, token });
	if (!service.success) throw new Error(`Set both ${name}_URL, an http or https address, and ${name}_TOKEN, or neither`);
	return { url: service.data.url.replace(/\/+$/, ""), token: service.data.token };
}

const checked = z
	.object({ PORT: z.coerce.number().int().min(1).max(65535).default(3000), SITE_URL: z.url({ protocol: /^https?$/ }).optional() })
	.safeParse(Bun.env);
if (!checked.success) throw new Error(`Wrong settings:\n${z.prettifyError(checked.error)}`);
const { PORT, SITE_URL } = checked.data;

const core = new Core({
	dataPath: DATA_PATH === ":memory:" ? null : DATA_PATH,
	siteUrl: SITE_URL ?? "https://localhost",
	aiwe: readService("AIWE", AIWE_URL, AIWE_TOKEN),
	voxo: readService("VOXO", VOXO_URL, VOXO_TOKEN),
});
// An unset SITE_URL means a plain local server over HTTP, where a Secure cookie would not work.
const server = createServer(new AccessGate(core), HOST, PORT, SITE_URL?.startsWith("https:") ?? false);
console.log(`Listening on ${server.url}`);
