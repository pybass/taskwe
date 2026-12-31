import type { Server } from "bun";
import type { ops } from "#shared/api/index.ts";
import icon192 from "../../frontend/icon-192.png" with { type: "file" };
import icon512 from "../../frontend/icon-512.png" with { type: "file" };
import iconDictate from "../../frontend/icon-dictate-192.png" with { type: "file" };
import index from "../../frontend/index.html";
import sw from "../../frontend/sw.js" with { type: "file" };
import type { AccessGate } from "../core/accessGate.ts";
import { AppError } from "../core/errors.ts";
import { handle, mergeRoutes, type RouteTable } from "./http.ts";
import { createAuthRoutes } from "./routes/auth.ts";
import { createBackupRoutes } from "./routes/backup.ts";
import { createChatRoutes } from "./routes/chat.ts";
import { createDictationRoutes } from "./routes/dictation.ts";
import { createDraftRoutes } from "./routes/draft.ts";
import { createEventRoutes } from "./routes/event.ts";
import { createMcpRoutes } from "./routes/mcp.ts";
import { createNotificationRoutes } from "./routes/notification.ts";
import { createPushRoutes } from "./routes/push.ts";
import { createSearchRoutes } from "./routes/search.ts";
import { createTagRoutes } from "./routes/tag.ts";
import { createTaskRoutes } from "./routes/task.ts";
import { createUserRoutes } from "./routes/user.ts";

/**
 * `hostname` is the address to listen on: loopback when the reverse proxy is on the same host, `0.0.0.0` in a
 * container. `secureCookie`: whether the site is served over HTTPS, so the session cookie gets `Secure`.
 */
export function createServer(gate: AccessGate, hostname: string, secureCookie: boolean): Server<undefined> {
	// By the names of `ops`, so the type check fails when a group is not served.
	const tables: Record<keyof typeof ops, RouteTable> = {
		auth: createAuthRoutes(gate, secureCookie),
		backup: createBackupRoutes(gate),
		chat: createChatRoutes(gate),
		dictation: createDictationRoutes(gate),
		draft: createDraftRoutes(gate),
		event: createEventRoutes(gate),
		notification: createNotificationRoutes(gate),
		push: createPushRoutes(gate),
		search: createSearchRoutes(gate),
		tag: createTagRoutes(gate),
		task: createTaskRoutes(gate),
		user: createUserRoutes(gate),
	};
	return Bun.serve({
		// PORT comes from the environment, read by Bun.serve itself.
		hostname,
		// No `development`: Bun serves a production bundle, and a development one with hot reload under `bun --watch`,
		// which only scripts/dev.ts uses.
		routes: {
			...mergeRoutes(...Object.values(tables), createMcpRoutes(gate)),
			// Keeps an unknown API path from falling through to the SPA with a 200.
			"/api/*": handle(() => {
				throw new AppError("not_found", "Not found.");
			}),
			// The manifest names the icons by these paths; the HTML bundler cannot rewrite paths inside JSON, so they
			// are fixed routes, embedded in the binary. Inside the binary `Bun.file` is an in-memory blob, which a route
			// takes only wrapped in a Response.
			"/icon-192.png": new Response(Bun.file(icon192)),
			"/icon-512.png": new Response(Bun.file(icon512)),
			"/icon-dictate-192.png": new Response(Bun.file(iconDictate)),
			// Served as is, not bundled: a worker's scope is its URL's folder, so it must sit at the root under its own name.
			"/sw.js": new Response(Bun.file(sw)),
			// Every other path is the SPA; the client router decides what to show.
			"/*": index,
		},
	});
}
