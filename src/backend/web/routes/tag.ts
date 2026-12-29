import {
	IconQuery,
	NewTag,
	NewTagGroup,
	TagGroupName,
	TagGroupOrder,
	TagGroupPatch,
	TagName,
	TagOrder,
	TagPatch,
} from "#shared/tag.ts";
import type { Api } from "../../core/api.ts";
import { parseParam, readJson, readQuery, routes, withToken } from "../http.ts";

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
		// Not under `/api/tags/`: a tag may be named `order`.
		"/api/tag-order": {
			PUT: withToken(async (token, req) => Response.json(api.orderTags(token, await readJson(req, TagOrder)))),
		},
		"/api/tag-group-order": {
			PUT: withToken(async (token, req) => Response.json(api.orderTagGroups(token, await readJson(req, TagGroupOrder)))),
		},
		"/api/icons": {
			GET: withToken((token, req) => Response.json(api.searchIcons(token, readQuery(req, IconQuery).q))),
		},
		"/api/tag-groups": {
			GET: withToken((token) => Response.json(api.listTagGroups(token))),
			POST: withToken(async (token, req) =>
				Response.json(api.createTagGroup(token, await readJson(req, NewTagGroup)), { status: 201 }),
			),
		},
		// `:name` as above, the group's.
		"/api/tag-groups/:name": {
			PATCH: withToken(async (token, req) =>
				Response.json(
					api.updateTagGroup(
						token,
						parseParam(req.params.name, TagGroupName, "tag group name"),
						await readJson(req, TagGroupPatch),
					),
				),
			),
			DELETE: withToken((token, req) => {
				api.deleteTagGroup(token, parseParam(req.params.name, TagGroupName, "tag group name"));
				return new Response(null, { status: 204 });
			}),
		},
	});
}
