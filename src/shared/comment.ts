// Reference file: a comment on a task.

import { z } from "zod";
import { Id, ItemNumber, Timestamp, Username } from "#shared/base.ts";

/** The text of a comment: markdown, same rule as a task body in task.ts, but never empty. */
export const CommentBody = z.string().trim().min(1).max(10_000);

/**
 * A comment on a task, as its row holds it. No operation returns one: a page reads a comment through the task's events
 * (event.ts), `commentAdded` and `commentEdited`.
 * A comment is added only as the `comment` of a task patch, by an editor of the task, on an open or a closed task.
 * A comment is a message, so only its author edits it, with the `editComment` of a task patch, and only while still
 * an editor of the task; the rules are on `Api.updateTask`. An edit replaces the text: the comment holds only the
 * current one. A comment is never deleted: a mistake is edited.
 */
export const Comment = z.object({
	taskId: Id,
	// The key within the task: 1 for its first comment, then one more each. The task page shows it at /t/{taskId}#c{number}.
	// A restore of an older backup may give a lost comment's number to the next new one of the task.
	number: ItemNumber,
	author: Username, // never changes
	body: CommentBody,
	createdAt: Timestamp, // the task's `updatedAt` becomes this on add
});
export type Comment = z.infer<typeof Comment>;
