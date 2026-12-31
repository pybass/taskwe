// The user's drafts of new tasks.
import { queryOptions, useMutation } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import type { Draft, DraftFields } from "#shared/models/draft.ts";
import { call } from "@/lib/httpClient.ts";
import { queryClient } from "@/lib/queryClient.ts";

/**
 * The user's drafts of new tasks, last written first, for the Drafts page and the number on its menu entry. The agent
 * writes drafts too, behind the browser's back: the chat page marks this stale when an answer ends.
 */
export function listDrafts() {
	return queryOptions({
		queryKey: ["drafts"],
		queryFn: () => call(ops.draft.listDrafts),
	});
}

/** A draft of the user, for the new task form; under the drafts key. */
export function getDraft(draftNumber: number) {
	return queryOptions({
		queryKey: ["drafts", draftNumber],
		queryFn: () => call(ops.draft.getDraft, { params: { draftNumber } }),
	});
}

/**
 * Saves the new task form as a draft: a new one, or over `opened`, the draft as the form read it, which the server
 * refuses when the draft was written since or its number is another draft's now. Only the list of drafts goes stale: the
 * form leaves the draft it shows.
 */
export function useSaveDraft() {
	return useMutation({
		mutationFn: ({ fields, opened }: { fields: DraftFields; opened?: Draft }) =>
			opened === undefined
				? call(ops.draft.createDraft, { body: fields })
				: call(ops.draft.updateDraft, {
						params: { draftNumber: opened.number },
						body: { ...fields, createdAt: opened.createdAt, updatedAt: opened.updatedAt },
					}),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["drafts"], exact: true }),
	});
}

/**
 * Deletes a draft of the user, as the form opened it: the server keeps another draft that got its number. Only the list
 * of drafts goes stale: the form that shows the draft leaves it.
 */
export function useDeleteDraft() {
	return useMutation({
		mutationFn: (opened: Draft) =>
			call(ops.draft.deleteDraft, { params: { draftNumber: opened.number }, query: { createdAt: opened.createdAt } }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["drafts"], exact: true }),
	});
}
