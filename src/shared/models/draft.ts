// Reference file: a draft of a new task, which its author or the agent of the chat writes and the author turns into a task.

import { z } from "zod";
import { stored, Timestamp } from "#shared/base.ts";
import { ChecklistItemText, DraftNumber, NewTask, Task } from "#shared/models/task.ts";
import { Username } from "#shared/models/user.ts";

/**
 * What a draft holds: the fields of the new task form, `NewTask` without `notify` and `draft`, with their defaults, so a title alone is a draft. A write gives the whole of it, and is checked at once as
 * `AccessGate.createTask` checks a new task, with the draft's author as the task's author: an unknown user, an assignee who is
 * not an editor or a manager of the members with the author added as a manager, a tag the tag list lacks, or two tags of one group with `onePerTask`, `TagGroup` in tag.ts, is
 * refused, and the writer gets the reason. A tag renamed later is renamed in the draft
 * too; one deleted later stays in it, and the new task form drops it.
 */
export const DraftFields = NewTask.omit({ notify: true, draft: true });
export type DraftFields = z.infer<typeof DraftFields>;

/**
 * A draft of a new task. Only its author sees it, until it becomes a task through `NewTask.draft` or is deleted.
 * One kind of draft with two writers: the author saves it from the new task form, and the agent of the chat writes it
 * for the author; each changes and deletes a draft the other made. It does not keep who is ticked for a notification.
 * Kept apart from the chat messages, so a draft stays when old messages go. Writes no event.
 */
export const Draft = Task.pick({
	title: true,
	body: true,
	dueDate: true,
	assignee: true,
	members: true,
	tags: true,
	repeatDays: true,
}).extend({
	checklist: z.array(stored(ChecklistItemText)), // the items in order, all unchecked
	number: stored(DraftNumber),
	author: stored(Username),
	createdAt: Timestamp, // never changes; a form sends it back to say which draft it opened, since a number comes back
	updatedAt: Timestamp, // the last write, a tag rename apart; a form sends it back to say which version it read
});
export type Draft = z.infer<typeof Draft>;

/**
 * The body of Save draft on an opened draft: every field, and `createdAt` and `updatedAt` as the form read them. A
 * draft written since, by the agent or from another device, or another draft that got the number, is not overwritten:
 * `AccessGate.updateDraft` refuses the write.
 */
export const DraftUpdate = DraftFields.extend({ createdAt: Timestamp, updatedAt: Timestamp });
export type DraftUpdate = z.infer<typeof DraftUpdate>;

/**
 * The query of Delete draft: `createdAt` as the form read it, so another draft that got the number is not deleted. A
 * change of the draft since does not matter.
 */
export const DraftDelete = z.object({ createdAt: Timestamp });
export type DraftDelete = z.infer<typeof DraftDelete>;
