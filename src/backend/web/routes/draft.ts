import { DraftDelete, DraftFields, DraftUpdate } from "#shared/draft.ts";
import type { Api } from "../../core/api.ts";
import { parseId, readJson, readQuery, routes, withToken } from "../http.ts";

/** The routes of the user's drafts of new tasks: the list, one draft, and the writes of the new task form. */
export function createDraftRoutes(api: Api) {
	return routes({
		"/api/drafts": {
			GET: withToken((token) => Response.json(api.listDrafts(token))),
			POST: withToken(async (token, req) =>
				Response.json(api.createDraft(token, await readJson(req, DraftFields)), { status: 201 }),
			),
		},
		"/api/drafts/:draftNumber": {
			GET: withToken((token, req) => Response.json(api.getDraft(token, parseId(req.params.draftNumber, "draft number")))),
			PUT: withToken(async (token, req) =>
				Response.json(api.updateDraft(token, parseId(req.params.draftNumber, "draft number"), await readJson(req, DraftUpdate))),
			),
			DELETE: withToken((token, req) => {
				api.deleteDraft(token, parseId(req.params.draftNumber, "draft number"), readQuery(req, DraftDelete));
				return new Response(null, { status: 204 });
			}),
		},
	});
}
