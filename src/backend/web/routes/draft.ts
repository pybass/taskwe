import { ops } from "#shared/api/index.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { serve } from "../http.ts";

/** The routes of the user's drafts of new tasks: the list, one draft, and the writes of the new task form. */
export function createDraftRoutes(gate: AccessGate) {
	return serve(ops.draft, {
		listDrafts: (token) => gate.listDrafts(token),
		createDraft: (token, { body }) => gate.createDraft(token, body),
		getDraft: (token, { params }) => gate.getDraft(token, params.draftNumber),
		updateDraft: (token, { params, body }) => gate.updateDraft(token, params.draftNumber, body),
		deleteDraft: (token, { params, query }) => gate.deleteDraft(token, params.draftNumber, query),
	});
}
