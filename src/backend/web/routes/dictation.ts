import { ops } from "#shared/api/index.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { handle, mergeRoutes, serve, sessionToken } from "../http.ts";

/** The page script of voxo posts the sound to `dictations` beside itself, so the two paths share their folder. */
export function createDictationRoutes(gate: AccessGate) {
	const dictate = handle(async (req) => {
		const answer = await gate.dictate(sessionToken(req), new URL(req.url).search.slice(1), await req.arrayBuffer());
		return new Response(answer, { headers: { "content-type": "application/json" } });
	});
	return mergeRoutes(serve(ops.dictation, { listSpeechModels: (token) => gate.listSpeechModels(token) }), {
		"/api/voxo.js": {
			GET: handle(
				async (req) =>
					new Response(await gate.getDictationScript(sessionToken(req)), {
						headers: { "content-type": "text/javascript; charset=utf-8" },
					}),
			),
		},
		"/api/dictations": {
			POST: (req, server) => {
				// Over the 60 s voxo gets: Bun drops a silent request after 10 s, and the first piece may wait for its model.
				server.timeout(req, 65);
				return dictate(req, server);
			},
		},
	});
}
