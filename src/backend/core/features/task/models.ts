import { z } from "zod";
import { TagName } from "#shared/tag.ts";
import { RepeatDone, Task, TaskMember } from "#shared/task.ts";
import { jsonText } from "../../db/json.ts";

/** The tag names of the task `taskId` as one JSON array, sorted; '[]' for none. `taskId` is a column reference. */
export function tagsJson(taskId: string): string {
	return `(SELECT json_group_array(name ORDER BY name) FROM task_tags WHERE task_id = ${taskId})`;
}

/**
 * The tasks `$userId` is a member of, any role, as a subquery of task ids: `tasks.id IN (${READABLE_TASKS})`. Every
 * read over many tasks limits itself with it.
 */
export const READABLE_TASKS = "SELECT task_id FROM task_members WHERE user_id = $userId";

/**
 * The columns of a task row aliased to the JSON names, with its members, its tags, its dones, and its comment count
 * packed from their tables: `SELECT ${TASK_COLUMNS} FROM tasks ...`, parsed with `TaskRow`. Each is a lookup per row
 * read.
 */
export const TASK_COLUMNS = `id, title, body, closed_at AS closedAt, due_date AS dueDate,
	assignee_id AS assigneeId, author_id AS authorId, created_at AS createdAt, updated_at AS updatedAt,
	(SELECT json_group_array(json_object('userId', user_id, 'role', role) ORDER BY user_id)
		FROM task_members WHERE task_id = tasks.id) AS members,
	${tagsJson("tasks.id")} AS tags, repeat_days AS repeatDays,
	(SELECT json_group_array(json_object('eventId', event_id, 'doneAt', done_at, 'actorId', actor_id) ORDER BY event_id DESC)
		FROM repeat_dones WHERE task_id = tasks.id) AS repeatDones,
	(SELECT count(*) FROM comments WHERE task_id = tasks.id) AS commentCount`;

/** A row of `TASK_COLUMNS`; `members`, `tags`, and `repeatDones` are JSON text. */
export const TaskRow = Task.extend({
	members: jsonText.pipe(z.array(TaskMember)),
	tags: jsonText.pipe(z.array(TagName)),
	repeatDones: jsonText.pipe(z.array(RepeatDone)),
});

/** A tag list as the API and the events carry it: sorted, each once, so two equal sets compare equal. */
export function normalizeTags(tags: Iterable<string>): string[] {
	return [...new Set(tags)].sort();
}

/** A member list as the API and the events carry it: sorted by user id, so two equal lists compare equal. */
export function normalizeMembers(members: TaskMember[]): TaskMember[] {
	return [...members].sort((a, b) => a.userId - b.userId);
}
