import { Comment, type CommentPatch } from "#shared/comment.ts";
import type { Core } from "../../core.ts";
import { InvalidOperationError, NotFoundError } from "../../errors.ts";

// The columns of a comment row, aliased to the JSON names, so every read parses with the shared schema. The internal
// `id` stays out: it is the search index's key only.
const COLUMNS = "task_id AS taskId, number, author, body, created_at AS createdAt";

/** Owner of the `task_comments` table. */
export class CommentService {
	constructor(private readonly core: Core) {}

	/** Comment `number` of task `taskId`; an unknown one is a NotFoundError. */
	getComment(taskId: number, number: number): Comment {
		const row = this.core.db
			.query(`SELECT ${COLUMNS} FROM task_comments WHERE task_id = $taskId AND number = $number`)
			.get({ taskId, number });
		if (row === null) throw new NotFoundError(`No comment ${number} on task ${taskId}`);
		return Comment.parse(row);
	}

	/**
	 * Insert a comment by `author` at `createdAt` as the task's next number, the highest plus one, and return the number;
	 * call inside the task write's transaction, which moves the task's `updatedAt`.
	 */
	createComment(author: string, taskId: number, body: string, createdAt: string): number {
		const row = this.core.db
			.query(
				`INSERT INTO task_comments (task_id, number, author, body, created_at)
				VALUES ($taskId, (SELECT coalesce(max(number), 0) + 1 FROM task_comments WHERE task_id = $taskId), $author, $body, $createdAt)
				RETURNING number`,
			)
			.get({ taskId, author, body, createdAt });
		return Comment.pick({ number: true }).parse(row).number;
	}

	/** Replace the text of a comment by `actor`; the task's `updatedAt` moves. The same text is an InvalidOperationError. */
	updateComment(actor: string, taskId: number, number: number, patch: CommentPatch): Comment {
		const comment = this.getComment(taskId, number);
		if (patch.body === comment.body) throw new InvalidOperationError("Nothing to change");
		const now = new Date().toISOString();
		this.core.db.transaction(() => {
			this.core.db
				.query("UPDATE task_comments SET body = $body WHERE task_id = $taskId AND number = $number")
				.run({ taskId, number, body: patch.body });
			this.core.services.task.setUpdatedAt(taskId, now);
			this.core.services.event.recordTaskEvent(
				actor,
				taskId,
				{ action: "commentUpdated", number, body: { from: comment.body, to: patch.body } },
				now,
			);
		})();
		return this.getComment(taskId, number);
	}
}
