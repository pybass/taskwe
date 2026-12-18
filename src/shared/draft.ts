// Reference file: a draft of a new task, which the agent of the chat writes and its author turns into a task.

import type { z } from "zod";
import { Id, Timestamp, Username } from "#shared/base.ts";
import { NewTask } from "#shared/task.ts";

/**
 * What a draft holds: the fields of the new task form, `NewTask` without `notify` and `draftId`, with their defaults.
 * The agent writes the whole of it on each change. A write is checked at once as `Api.createTask` checks a new task,
 * with the draft's author as the task's author: an unknown user, an assignee who is not an editor or a manager of the
 * members with the author added as a manager, or a tag the tag list lacks is refused, and the agent gets the reason.
 * A tag deleted later stays in the draft; the new task form drops it.
 */
export const DraftFields = NewTask.omit({ notify: true, draftId: true });
export type DraftFields = z.infer<typeof DraftFields>;

/**
 * A draft of a new task, made in the chat. Only its author sees it, until it becomes a task through `NewTask.draftId`
 * or is deleted. Only the agent changes it; what the user changes in the new task form goes into the task, never back
 * into the draft. Kept apart from the chat messages, so a draft stays when old messages go. Writes no event.
 */
export const Draft = DraftFields.extend({
	id: Id,
	author: Username,
	createdAt: Timestamp,
	updatedAt: Timestamp, // the last write of the agent
});
export type Draft = z.infer<typeof Draft>;
