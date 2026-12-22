import type { Api } from "../../core/api.ts";
import { routes, withToken } from "../http.ts";

/** The page script of voxo posts the sound to `dictations` beside itself, so the two paths share their folder. */
export function createDictationRoutes(api: Api) {
	const dictate = withToken<"/api/dictations">(async (token, req) => {
		const answer = await api.dictate(token, new URL(req.url).search.slice(1), await req.arrayBuffer());
		return new Response(answer, { headers: { "content-type": "application/json" } });
	});
	return routes({
		"/api/voxo.js": {
			GET: withToken(
				async (token) =>
					new Response(await api.getDictationScript(token), { headers: { "content-type": "text/javascript; charset=utf-8" } }),
			),
		},
		"/api/dictations": {
			POST: (req, server) => {
				// Over the 60 s voxo gets: Bun drops a silent request after 10 s, and the first piece may wait for its model.
				server.timeout(req, 65);
				return dictate(req);
			},
		},
		"/api/dictations/models": {
			GET: withToken(async (token) => Response.json(await api.listSpeechModels(token))),
		},
	});
}
