import { z } from "zod";
import { IntParam } from "#shared/base.ts";
import { Draft, DraftDelete, DraftFields, DraftUpdate } from "#shared/models/draft.ts";
import { operations } from "#shared/operation.ts";

/** The caller's drafts of new tasks. */
export const draftApi = operations({
	listDrafts: { method: "GET", path: "/api/drafts", answer: z.array(Draft) },
	createDraft: { method: "POST", path: "/api/drafts", body: DraftFields, answer: Draft },
	getDraft: { method: "GET", path: "/api/drafts/:draftNumber", params: { draftNumber: IntParam }, answer: Draft },
	updateDraft: {
		method: "PUT",
		path: "/api/drafts/:draftNumber",
		params: { draftNumber: IntParam },
		body: DraftUpdate,
		answer: Draft,
	},
	deleteDraft: { method: "DELETE", path: "/api/drafts/:draftNumber", params: { draftNumber: IntParam }, query: DraftDelete },
});
