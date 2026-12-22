import { z } from "zod";
import { Api } from "./core/api.ts";
import { Core } from "./core/core.ts";
import { createServer } from "./web/server.ts";

// Destructured: `Bun.env` is an index signature, and both the type check and the linter reject the other spellings.
// SITE_URL falls back to Core's default when unset; unset also means a plain local server, so the cookie is not Secure.
const { DATA_PATH = "data", HOST = "127.0.0.1", SITE_URL, AIWE_URL, AIWE_TOKEN, VOXO_URL, VOXO_TOKEN } = Bun.env;

/** The address and the token of the service `name`, or null when neither is set. One alone is a mistake in the setup, so the start fails. */
function readService(name: string, url: string | undefined, token: string | undefined): { url: string; token: string } | null {
	if (url === undefined && token === undefined) return null;
	const service = z.object({ url: z.url({ protocol: /^https?$/ }), token: z.string().min(1) }).safeParse({ url, token });
	if (!service.success) throw new Error(`Set both ${name}_URL, an http or https address, and ${name}_TOKEN, or neither`);
	return { url: service.data.url.replace(/\/+$/, ""), token: service.data.token };
}

const core = new Core(DATA_PATH, SITE_URL, readService("AIWE", AIWE_URL, AIWE_TOKEN), readService("VOXO", VOXO_URL, VOXO_TOKEN));
const server = createServer(new Api(core), HOST, SITE_URL?.startsWith("https:") ?? false);
console.log(`Listening on ${server.url}`);
