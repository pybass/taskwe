import { z } from "zod";
import { TagName } from "#shared/models/tag.ts";
import { ChecklistItem, RepeatDone, Task, TaskMember } from "#shared/models/task.ts";
import { jsonText } from "../../db/json.ts";

/** The tag names of the task `taskId` as one JSON array, sorted; '[]' for none. `taskId` is a column reference. */
export function tagsJson(taskId: string): string {
	return `(SELECT json_group_array(name ORDER BY name) FROM task_tags WHERE task_id = ${taskId})`;
}

/**
 * The tasks `$username` is a member of, any role, as a subquery of task ids: `tasks.id IN (${READABLE_TASKS})`. Every
 * read over many tasks limits itself with it.
 */
export const READABLE_TASKS = "SELECT task_id FROM task_members WHERE username = $username";

/**
 * The tasks that carry every name of `$tags`, a JSON array of names, as a subquery of task ids:
 * `tasks.id IN (${TAGGED_TASKS})`. A name given twice counts once.
 */
export const TAGGED_TASKS = `SELECT task_id FROM task_tags WHERE name IN (SELECT value FROM json_each($tags))
	GROUP BY task_id HAVING count(*) = (SELECT count(DISTINCT value) FROM json_each($tags))`;

/**
 * The columns of a task row aliased to the JSON names, with its members, its tags, its dones, its comment count, and
 * its checklist packed from their tables: `SELECT ${TASK_COLUMNS} FROM tasks ...`, parsed with `TaskRow`. Each is a
 * lookup per row read.
 */
export const TASK_COLUMNS = `id, title, body, closed_at AS closedAt, due_date AS dueDate,
	assignee, author, created_at AS createdAt, updated_at AS updatedAt,
	(SELECT json_group_array(json_object('username', username, 'role', role) ORDER BY username)
		FROM task_members WHERE task_id = tasks.id) AS members,
	${tagsJson("tasks.id")} AS tags, repeat_days AS repeatDays,
	(SELECT json_group_array(json_object('eventId', event_id, 'doneAt', done_at, 'actor', actor) ORDER BY done_at DESC, event_id DESC)
		FROM task_repeat_dones WHERE task_id = tasks.id) AS repeatDones,
	(SELECT count(*) FROM task_comments WHERE task_id = tasks.id) AS commentCount,
	(SELECT json_group_array(
			json_object('text', text, 'checked', json(CASE WHEN checked THEN 'true' ELSE 'false' END)) ORDER BY position
		) FROM task_checklist_items WHERE task_id = tasks.id) AS checklist`;

/** A row of `TASK_COLUMNS`; `members`, `tags`, `repeatDones`, and `checklist` are JSON text. */
export const TaskRow = Task.extend({
	members: jsonText.pipe(z.array(TaskMember)),
	tags: jsonText.pipe(z.array(TagName)),
	repeatDones: jsonText.pipe(z.array(RepeatDone)),
	checklist: jsonText.pipe(z.array(ChecklistItem)),
});

/** A tag list as the API and the events carry it: sorted, each once, so two equal sets compare equal. */
export function normalizeTags(tags: Iterable<string>): string[] {
	return [...new Set(tags)].sort();
}

/**
 * A member list as the API and the events carry it: sorted by username, so two equal lists compare equal. The order
 * is SQLite's, by code point, as `ORDER BY username` in `TASK_COLUMNS` gives it.
 */
export function normalizeMembers(members: TaskMember[]): TaskMember[] {
	return [...members].sort((a, b) => (a.username < b.username ? -1 : a.username > b.username ? 1 : 0));
}
