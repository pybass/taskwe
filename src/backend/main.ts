import { z } from "zod";
import { Api } from "./core/api.ts";
import { Core } from "./core/core.ts";
import { createServer } from "./web/server.ts";

// Destructured: `Bun.env` is an index signature, and both the type check and the linter reject the other spellings.
// SITE_URL falls back to Core's default when unset; unset also means a plain local server, so the cookie is not Secure.
const { DATA_PATH = "data", HOST = "127.0.0.1", SITE_URL, AIWE_URL, AIWE_TOKEN } = Bun.env;
// Both or neither: one alone is a mistake in the setup, so the start fails.
const aiwe = z
	.union([
		z.object({ AIWE_URL: z.undefined(), AIWE_TOKEN: z.undefined() }).transform(() => null),
		z
			.object({ AIWE_URL: z.url({ protocol: /^https?$/ }), AIWE_TOKEN: z.string().min(1) })
			.transform(({ AIWE_URL, AIWE_TOKEN }) => ({ url: AIWE_URL.replace(/\/+$/, ""), token: AIWE_TOKEN })),
	])
	.safeParse({ AIWE_URL, AIWE_TOKEN });
if (!aiwe.success) throw new Error("Set both AIWE_URL, an http or https address, and AIWE_TOKEN, or neither");
const server = createServer(new Api(new Core(DATA_PATH, SITE_URL, aiwe.data)), HOST, SITE_URL?.startsWith("https:") ?? false);
console.log(`Listening on ${server.url}`);
