// Reference file: a draft of a new task, which its author or the agent of the chat writes and the author turns into a task.

import type { z } from "zod";
import { Id, Timestamp, Username } from "#shared/base.ts";
import { NewTask } from "#shared/task.ts";

/**
 * What a draft holds: the fields of the new task form, `NewTask` without `notify`, `draftId`, and `draftUpdatedAt`,
 * with their defaults, so a title alone is a draft. A write gives the whole of it, and is checked at once as
 * `Api.createTask` checks a new task, with the draft's author as the task's author: an unknown user, an assignee who is
 * not an editor or a manager of the members with the author added as a manager, or a tag the tag list lacks is
 * refused, and the writer gets the reason. A tag deleted later stays in the draft; the new task form drops it.
 */
export const DraftFields = NewTask.omit({ notify: true, draftId: true, draftUpdatedAt: true });
export type DraftFields = z.infer<typeof DraftFields>;

/**
 * A draft of a new task. Only its author sees it, until it becomes a task through `NewTask.draftId` or is deleted.
 * One kind of draft with two writers: the author saves it from the new task form, and the agent of the chat writes it
 * for the author; each changes and deletes a draft the other made. It does not keep who is ticked for a notification.
 * Kept apart from the chat messages, so a draft stays when old messages go. Writes no event.
 */
export const Draft = DraftFields.extend({
	id: Id,
	author: Username,
	createdAt: Timestamp,
	updatedAt: Timestamp, // the last write; a form sends it back to say which version it read
});
export type Draft = z.infer<typeof Draft>;

/**
 * The body of Save draft on an opened draft: every field, and `updatedAt` as the form read it. A draft written since,
 * by the agent or from another device, is not overwritten: `Api.updateDraft` refuses the write.
 */
export const DraftUpdate = DraftFields.extend({ updatedAt: Timestamp });
export type DraftUpdate = z.infer<typeof DraftUpdate>;
