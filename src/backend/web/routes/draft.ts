import { ops } from "#shared/api/index.ts";
import type { Api } from "../../core/api.ts";
import { serve } from "../http.ts";

/** The routes of the user's drafts of new tasks: the list, one draft, and the writes of the new task form. */
export function createDraftRoutes(api: Api) {
	return serve(ops.draft, {
		listDrafts: (token) => api.listDrafts(token),
		createDraft: (token, { body }) => api.createDraft(token, body),
		getDraft: (token, { params }) => api.getDraft(token, params.draftNumber),
		updateDraft: (token, { params, body }) => api.updateDraft(token, params.draftNumber, body),
		deleteDraft: (token, { params, query }) => api.deleteDraft(token, params.draftNumber, query),
	});
}
