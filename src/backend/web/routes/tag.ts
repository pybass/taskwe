import { NewTag, TagName, TagPatch } from "#shared/tag.ts";
import type { Api } from "../../core/api.ts";
import { parseParam, readJson, routes, withToken } from "../http.ts";

export function createTagRoutes(api: Api) {
	return routes({
		"/api/tags": {
			GET: withToken((token) => Response.json(api.listTags(token))),
			POST: withToken(async (token, req) => Response.json(api.createTag(token, await readJson(req, NewTag)), { status: 201 })),
		},
		// `:name` is the tag's name, percent-encoded by the client; Bun decodes it, an encoded `/` included.
		"/api/tags/:name": {
			PATCH: withToken(async (token, req) =>
				Response.json(api.updateTag(token, parseParam(req.params.name, TagName, "tag name"), await readJson(req, TagPatch))),
			),
			DELETE: withToken((token, req) => {
				api.deleteTag(token, parseParam(req.params.name, TagName, "tag name"));
				return new Response(null, { status: 204 });
			}),
		},
	});
}
