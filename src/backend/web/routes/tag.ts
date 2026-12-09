import { NewTag, TagPatch } from "#shared/tag.ts";
import type { Api } from "../../core/api.ts";
import { parseId, readJson, routes, withToken } from "../http.ts";

export function createTagRoutes(api: Api) {
	return routes({
		"/api/tags": {
			GET: withToken((token) => Response.json(api.listTags(token))),
			POST: withToken(async (token, req) => Response.json(api.createTag(token, await readJson(req, NewTag)), { status: 201 })),
		},
		"/api/tags/:tagId": {
			PATCH: withToken(async (token, req) =>
				Response.json(api.updateTag(token, parseId(req.params.tagId), await readJson(req, TagPatch))),
			),
			DELETE: withToken((token, req) => {
				api.deleteTag(token, parseId(req.params.tagId));
				return new Response(null, { status: 204 });
			}),
		},
	});
}
