import { z } from "zod";
import type { TaskChanges } from "#shared/event.ts";
import {
	defaultTaskOrder,
	type NewTask,
	TASK_PAGE_SIZE,
	type Task,
	TaskCounts,
	type TaskListQuery,
	type TaskMember,
	type TaskPage,
	type TaskPatch,
} from "#shared/task.ts";
import type { Core } from "../../core.ts";
import { InvalidOperationError, NotFoundError } from "../../errors.ts";
import { normalizeMembers, normalizeTags, READABLE_TASKS, TASK_COLUMNS, TaskRow } from "./models.ts";

/** Whether `username` is an editor or a manager in `members`: who may be the assignee. */
function canBeAssignee(members: TaskMember[], username: string): boolean {
	return members.some((member) => member.username === username && member.role !== "viewer");
}

/** An assignee must be an editor or a manager of the task. */
function assertAssignee(members: TaskMember[], assignee: string | null): void {
	if (assignee !== null && !canBeAssignee(members, assignee)) {
		throw new InvalidOperationError(`User "${assignee}" is not an editor or a manager of the task`);
	}
}

/** A user to notify must be a member of the task after the write, and never the actor. */
function assertNotifyUsers(members: TaskMember[], actor: string, usernames: string[]): void {
	if (usernames.includes(actor)) throw new InvalidOperationError("You cannot notify yourself");
	const outsider = usernames.find((username) => !members.some((member) => member.username === username));
	if (outsider !== undefined) throw new InvalidOperationError(`User "${outsider}" is not a member of the task`);
}

/**
 * Owner of the `tasks`, `task_members`, and `task_dones` tables and of the rows of `task_tags`; the tag service
 * renames the names in them. Not cached: there may be thousands of tasks.
 */
export class TaskService {
	constructor(private readonly core: Core) {}

	/** One page of the tasks `username` reads that match the query, in its order, with the counts of the open and the closed under its filters. */
	listTasks(username: string, query: TaskListQuery): TaskPage {
		const clauses = [`tasks.id IN (${READABLE_TASKS})`];
		const params: { username: string; author?: string; assignee?: string; tags?: string; tagCount?: number } = { username };
		if (query.author !== undefined) {
			clauses.push("author = $author");
			params.author = query.author;
		}
		if (query.assignee === "none") clauses.push("assignee IS NULL");
		else if (query.assignee !== undefined) {
			clauses.push("assignee = $assignee");
			params.assignee = query.assignee;
		}
		// Only the tasks carrying every name; each name once, so the count matches.
		const tags = [...new Set(query.tag)];
		if (tags.length > 0) {
			clauses.push(
				`tasks.id IN (SELECT task_id FROM task_tags WHERE tag IN (SELECT value FROM json_each($tags))
				GROUP BY task_id HAVING count(*) = $tagCount)`,
			);
			params.tags = JSON.stringify(tags);
			params.tagCount = tags.length;
		}
		const where = clauses.join(" AND ");
		const status = query.status === "open" ? " AND closed_at IS NULL" : " AND closed_at IS NOT NULL";
		const order = query.order ?? defaultTaskOrder(query.sort);
		// The id breaks ties, so a page boundary is stable between the two queries of a pagination.
		const orderBy = {
			updated: `updated_at ${order}`,
			created: `created_at ${order}`,
			due: `due_date IS NULL, due_date ${order}`,
		}[query.sort];
		const tasks = z
			.array(TaskRow)
			.parse(
				this.core.db
					.query(
						`SELECT ${TASK_COLUMNS} FROM tasks WHERE ${where}${status} ORDER BY ${orderBy}, id DESC LIMIT $limit OFFSET $offset`,
					)
					.all({ ...params, limit: TASK_PAGE_SIZE, offset: (query.page - 1) * TASK_PAGE_SIZE }),
			);
		const counts = z.object({ open: z.int(), closed: z.int() }).parse(
			this.core.db
				.query(
					`SELECT count(*) FILTER (WHERE closed_at IS NULL) AS open, count(*) FILTER (WHERE closed_at IS NOT NULL) AS closed
					FROM tasks WHERE ${where}`,
				)
				.get(params),
		);
		return { tasks, ...counts };
	}

	/** Every open task `username` reads and is assigned to, due soonest first, then the undated by last update, newest first. */
	listMyTasks(username: string): Task[] {
		return z.array(TaskRow).parse(
			this.core.db
				.query(
					`SELECT ${TASK_COLUMNS} FROM tasks
					WHERE closed_at IS NULL AND assignee = $username AND tasks.id IN (${READABLE_TASKS})
					ORDER BY due_date IS NULL, due_date, updated_at DESC, id DESC`,
				)
				.all({ username }),
		);
	}

	/** The open tasks `username` reads and how many are assigned to them, in all and per tag name; see `TaskCounts`. */
	countOpenTasks(username: string): TaskCounts {
		const totals = z.object({ open: z.int(), mine: z.int() }).parse(
			this.core.db
				.query(
					`SELECT count(*) AS open, count(*) FILTER (WHERE assignee = $username) AS mine
					FROM tasks WHERE closed_at IS NULL AND tasks.id IN (${READABLE_TASKS})`,
				)
				.get({ username }),
		);
		const tags = TaskCounts.shape.tags.parse(
			this.core.db
				.query(
					`SELECT task_tags.tag AS name, count(*) AS open, count(*) FILTER (WHERE tasks.assignee = $username) AS mine
					FROM task_tags JOIN tasks ON tasks.id = task_tags.task_id
					WHERE tasks.closed_at IS NULL AND tasks.id IN (${READABLE_TASKS})
					GROUP BY task_tags.tag ORDER BY task_tags.tag`,
				)
				.all({ username }),
		);
		return { ...totals, tags };
	}

	getTask(taskId: number): Task {
		const row = this.core.db.query(`SELECT ${TASK_COLUMNS} FROM tasks WHERE id = $taskId`).get({ taskId });
		if (row === null) throw new NotFoundError(`No task ${taskId}`);
		return TaskRow.parse(row);
	}

	/** Create a task; `author` is its author and a manager of it. The rules are on `Api.createTask`. */
	createTask(author: string, input: NewTask): Task {
		const members = normalizeMembers([
			...input.members.filter((member) => member.username !== author),
			{ username: author, role: "manager" },
		]);
		this.assertUsersExist(members);
		assertAssignee(members, input.assignee);
		assertNotifyUsers(members, author, input.notify);
		this.assertTagsKnown(input.tags);
		const tags = normalizeTags(input.tags);
		const changes: TaskChanges = {
			action: "created",
			title: input.title,
			body: input.body,
			assignee: input.assignee,
			members,
			tags,
			dueDate: input.dueDate,
			repeatDays: input.repeatDays,
		};
		const taskId = this.core.db.transaction(() => {
			const now = new Date().toISOString();
			const { lastInsertRowid } = this.core.db
				.query(
					`INSERT INTO tasks (title, body, due_date, assignee, repeat_days, author, created_at, updated_at)
					VALUES ($title, $body, $dueDate, $assignee, $repeatDays, $author, $now, $now)`,
				)
				.run({
					title: input.title,
					body: input.body,
					dueDate: input.dueDate,
					assignee: input.assignee,
					repeatDays: input.repeatDays,
					author,
					now,
				});
			const taskId = Number(lastInsertRowid);
			this.replaceMembers(taskId, members);
			this.replaceTags(taskId, tags);
			const eventId = this.core.services.event.recordTaskEvent(author, taskId, changes, now);
			this.core.services.notification.recordNotifications(eventId, input.notify);
			return taskId;
		})();
		this.core.services.push.sendTaskPush(author, taskId, changes, input.notify);
		return this.getTask(taskId);
	}

	/** Apply a patch by `actor` in one transaction at one time; the rules and the errors are on `Api.updateTask`. */
	updateTask(actor: string, taskId: number, patch: TaskPatch): Task {
		const task = this.getTask(taskId);
		const {
			repeatDays,
			closed,
			recordRepeatDone,
			comment,
			notify,
			tags: tagChange,
			members: memberList,
			assignee,
			...fields
		} = patch;
		if (closed !== undefined && (task.closedAt !== null) === closed) {
			throw new InvalidOperationError(`The task is already ${closed ? "closed" : "open"}`);
		}
		const now = new Date().toISOString();
		const nextRepeatDays = repeatDays === undefined ? task.repeatDays : repeatDays;
		if (recordRepeatDone !== undefined) {
			if (task.closedAt !== null) throw new InvalidOperationError("The task is closed");
			if (nextRepeatDays === null) throw new InvalidOperationError("The task does not repeat");
		}
		const members = memberList === undefined ? task.members : normalizeMembers(memberList);
		const membersChanged = JSON.stringify(members) !== JSON.stringify(task.members);
		if (membersChanged) {
			if (!members.some((member) => member.role === "manager")) {
				throw new InvalidOperationError("A task needs at least one manager");
			}
			this.assertUsersExist(members);
		}
		// Another assignee picked, else the current one: cleared only when a new list takes their editor role away. The
		// current one sent again counts as not picked, and an unchanged list never clears, so an assignee who is no
		// editor in old data stays until someone changes the list or picks another.
		const nextAssignee =
			assignee !== undefined && assignee !== task.assignee
				? assignee
				: task.assignee !== null && membersChanged && !canBeAssignee(members, task.assignee)
					? null
					: task.assignee;
		if (nextAssignee !== task.assignee || membersChanged) assertAssignee(members, nextAssignee);
		assertNotifyUsers(members, actor, notify);
		const next = {
			...task,
			...fields,
			assignee: nextAssignee,
			closedAt: closed === undefined ? task.closedAt : closed ? now : null,
		};
		const added = normalizeTags((tagChange?.added ?? []).filter((name) => !task.tags.includes(name)));
		const removed = task.tags.filter((name) => tagChange?.removed.includes(name));
		this.assertTagsKnown(added);
		const tags = normalizeTags([...task.tags.filter((name) => !removed.includes(name)), ...added]);
		const changes: Extract<TaskChanges, { action: "updated" }> = { action: "updated" };
		if (closed !== undefined) changes.closedAt = { from: task.closedAt, to: next.closedAt };
		if (membersChanged) changes.members = { from: task.members, to: members };
		if (next.assignee !== task.assignee) changes.assignee = { from: task.assignee, to: next.assignee };
		if (next.dueDate !== task.dueDate) changes.dueDate = { from: task.dueDate, to: next.dueDate };
		if (added.length > 0 || removed.length > 0) changes.tags = { added, removed };
		if (nextRepeatDays !== task.repeatDays) changes.repeatDays = { from: task.repeatDays, to: nextRepeatDays };
		if (next.title !== task.title) changes.title = { from: task.title, to: next.title };
		if (next.body !== task.body) changes.body = { from: task.body, to: next.body };
		if (recordRepeatDone !== undefined) changes.repeatDoneRecorded = true;
		// Only `action` set: nothing differed.
		if (Object.keys(changes).length === 1 && comment === undefined) throw new InvalidOperationError("Nothing to change");
		this.core.db.transaction(() => {
			if (comment !== undefined) {
				const number = this.core.services.comment.createComment(actor, taskId, comment, now);
				changes.commentAdded = { number, body: comment };
			}
			const eventId = this.core.services.event.recordTaskEvent(actor, taskId, changes, now);
			this.core.services.notification.recordNotifications(eventId, notify);
			this.core.db
				.query(
					`UPDATE tasks SET title = $title, body = $body, due_date = $dueDate, assignee = $assignee,
					repeat_days = $repeatDays, closed_at = $closedAt, updated_at = $now WHERE id = $taskId`,
				)
				.run({
					title: next.title,
					body: next.body,
					dueDate: next.dueDate,
					assignee: next.assignee,
					repeatDays: nextRepeatDays,
					closedAt: next.closedAt,
					now,
					taskId,
				});
			if (membersChanged) this.replaceMembers(taskId, members);
			if (changes.tags !== undefined) this.replaceTags(taskId, tags);
			// New days keep the dones; null drops them with it.
			if (nextRepeatDays === null) this.core.db.query("DELETE FROM task_dones WHERE task_id = $taskId").run({ taskId });
			if (recordRepeatDone !== undefined) {
				this.core.db
					.query("INSERT INTO task_dones (event_id, task_id, done_at, actor) VALUES ($eventId, $taskId, $now, $actor)")
					.run({ eventId, taskId, now, actor });
			}
		})();
		this.core.services.push.sendTaskPush(actor, taskId, changes, notify);
		return this.getTask(taskId);
	}

	/** Remove the done `eventId`, a mistaken press, by `actor`; the due date stays. A closed task is an InvalidOperationError, an unknown done a NotFoundError. */
	removeRepeatDone(actor: string, taskId: number, eventId: number): Task {
		const task = this.getTask(taskId);
		if (task.closedAt !== null) throw new InvalidOperationError("The task is closed");
		const done = task.repeatDones.find((done) => done.eventId === eventId);
		if (done === undefined) throw new NotFoundError(`No done ${eventId} on task ${taskId}`);
		const now = new Date().toISOString();
		this.core.db.transaction(() => {
			this.core.db.query("DELETE FROM task_dones WHERE event_id = $eventId").run({ eventId });
			this.setUpdatedAt(taskId, now);
			this.core.services.event.recordTaskEvent(actor, taskId, { action: "repeatDoneRemoved", done }, now);
		})();
		return this.getTask(taskId);
	}

	/** Record a change outside the row, a comment edit or a removed done; call inside the caller's transaction. */
	setUpdatedAt(taskId: number, updatedAt: string): void {
		this.core.db.query("UPDATE tasks SET updated_at = $updatedAt WHERE id = $taskId").run({ updatedAt, taskId });
	}

	/** Replace the task's member rows. Call inside the caller's transaction. */
	private replaceMembers(taskId: number, members: TaskMember[]): void {
		this.core.db.query("DELETE FROM task_members WHERE task_id = $taskId").run({ taskId });
		const insert = this.core.db.query("INSERT INTO task_members (task_id, username, role) VALUES ($taskId, $username, $role)");
		for (const { username, role } of members) insert.run({ taskId, username, role });
	}

	/** Replace the task's tag rows; `tags` must hold each name once, see `normalizeTags`. Call inside the caller's transaction. */
	private replaceTags(taskId: number, tags: string[]): void {
		this.core.db.query("DELETE FROM task_tags WHERE task_id = $taskId").run({ taskId });
		const insert = this.core.db.query("INSERT INTO task_tags (task_id, tag) VALUES ($taskId, $tag)");
		for (const tag of tags) insert.run({ taskId, tag });
	}

	/** A member must be a user: an unknown username is an InvalidOperationError. */
	private assertUsersExist(members: TaskMember[]): void {
		const unknown = members.map((member) => member.username).filter((username) => !this.core.services.user.hasUser(username));
		if (unknown.length > 0) throw new InvalidOperationError(`No user ${unknown.map((username) => `"${username}"`).join(", ")}`);
	}

	/** A tag a task gets must be in the tag list. */
	private assertTagsKnown(names: string[]): void {
		const known = new Set(this.core.services.tag.listTags().map((tag) => tag.name));
		const unknown = names.filter((name) => !known.has(name));
		if (unknown.length > 0) throw new InvalidOperationError(`No tag ${unknown.map((name) => `"${name}"`).join(", ")}`);
	}
}
