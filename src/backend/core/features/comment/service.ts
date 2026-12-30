import { Comment } from "#shared/comment.ts";
import type { Core } from "../../core.ts";
import { AppError } from "../../errors.ts";

// The columns of a comment row, aliased to the JSON names, so every read parses with the shared schema. The internal
// `id` stays out: it is the search index's key only.
const COLUMNS = "task_id AS taskId, number, author, body, created_at AS createdAt";

/** Owner of the `task_comments` table. Its writes are parts of the task write, which records the event. */
export class CommentService {
	constructor(private readonly core: Core) {}

	/** Comment `number` of task `taskId`; an unknown one is a `not_found`. */
	getComment(taskId: number, number: number): Comment {
		const row = this.core.db
			.query(`SELECT ${COLUMNS} FROM task_comments WHERE task_id = $taskId AND number = $number`)
			.get({ taskId, number });
		if (row === null) throw new AppError("not_found", `No comment ${number} on task ${taskId}`);
		return Comment.parse(row);
	}

	/**
	 * Insert a comment by `author` at `createdAt` as the task's next number, the highest plus one, and return the number;
	 * call inside the task write's transaction.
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

	/** Replace the text of comment `number`; call inside the task write's transaction. */
	updateCommentBody(taskId: number, number: number, body: string): void {
		this.core.db
			.query("UPDATE task_comments SET body = $body WHERE task_id = $taskId AND number = $number")
			.run({ taskId, number, body });
	}
}
