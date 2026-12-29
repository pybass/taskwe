// Reference file: a draft of a new task, which its author or the agent of the chat writes and the author turns into a task.

import { z } from "zod";
import { DraftNumber, Timestamp, Username } from "#shared/base.ts";
import { NewTask } from "#shared/task.ts";

/**
 * What a draft holds: the fields of the new task form, `NewTask` without `notify` and `draft`, with their defaults, so a title alone is a draft. A write gives the whole of it, and is checked at once as
 * `Api.createTask` checks a new task, with the draft's author as the task's author: an unknown user, an assignee who is
 * not an editor or a manager of the members with the author added as a manager, a tag the tag list lacks, or two tags of one group with `onePerTask`, `TagGroup` in tag.ts, is
 * refused, and the writer gets the reason. A tag renamed later is renamed in the draft
 * too; one deleted later stays in it, and the new task form drops it.
 */
export const DraftFields = NewTask.omit({ notify: true, draft: true });
export type DraftFields = z.infer<typeof DraftFields>;

/**
 * What the agent of the chat gives for a new draft: `DraftFields`, but a missing `assignee` is the draft's author, as
 * the new task form starts, and null is nobody.
 */
export const AgentNewDraft = DraftFields.extend({ assignee: Username.nullable().optional() });
export type AgentNewDraft = z.infer<typeof AgentNewDraft>;

/**
 * What the agent of the chat changes in a draft: a field left out stays as the draft has it, and null, or an empty
 * text or list, clears it. A list replaces the whole list. The draft with the change is checked as `DraftFields`.
 */
export const AgentDraftPatch = z.object({
	// Not `DraftFields.partial()`: that keeps the defaults, so a missing field would reset.
	title: DraftFields.shape.title.optional(),
	body: DraftFields.shape.body.unwrap().optional(),
	dueDate: DraftFields.shape.dueDate.unwrap().optional(),
	assignee: DraftFields.shape.assignee.unwrap().optional(),
	members: DraftFields.shape.members.unwrap().optional(),
	tags: DraftFields.shape.tags.unwrap().optional(),
	repeatDays: DraftFields.shape.repeatDays.unwrap().optional(),
	checklist: DraftFields.shape.checklist.unwrap().optional(),
});
export type AgentDraftPatch = z.infer<typeof AgentDraftPatch>;

/**
 * A draft of a new task. Only its author sees it, until it becomes a task through `NewTask.draft` or is deleted.
 * One kind of draft with two writers: the author saves it from the new task form, and the agent of the chat writes it
 * for the author; each changes and deletes a draft the other made. It does not keep who is ticked for a notification.
 * Kept apart from the chat messages, so a draft stays when old messages go. Writes no event.
 */
export const Draft = DraftFields.extend({
	number: DraftNumber,
	author: Username,
	createdAt: Timestamp, // never changes; a form sends it back to say which draft it opened, since a number comes back
	updatedAt: Timestamp, // the last write, a tag rename apart; a form sends it back to say which version it read
});
export type Draft = z.infer<typeof Draft>;

/**
 * The body of Save draft on an opened draft: every field, and `createdAt` and `updatedAt` as the form read them. A
 * draft written since, by the agent or from another device, or another draft that got the number, is not overwritten:
 * `Api.updateDraft` refuses the write.
 */
export const DraftUpdate = DraftFields.extend({ createdAt: Timestamp, updatedAt: Timestamp });
export type DraftUpdate = z.infer<typeof DraftUpdate>;

/**
 * The query of Delete draft: `createdAt` as the form read it, so another draft that got the number is not deleted. A
 * change of the draft since does not matter.
 */
export const DraftDelete = z.object({ createdAt: Timestamp });
export type DraftDelete = z.infer<typeof DraftDelete>;
