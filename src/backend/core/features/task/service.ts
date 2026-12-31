import { z } from "zod";
import type { DraftFields } from "#shared/models/draft.ts";
import type { TaskCreatedData, TaskUpdatedData } from "#shared/models/event.ts";
import {
	type ChecklistItem,
	canBeAssignee,
	defaultTaskOrder,
	type NewTask,
	sameMembers,
	TASK_PAGE_SIZE,
	type Task,
	TaskCounts,
	type TaskListQuery,
	type TaskMember,
	type TaskPage,
	type TaskPatch,
} from "#shared/models/task.ts";
import type { Core } from "../../core.ts";
import { AppError } from "../../errors.ts";
import type { NewTaskEvent } from "../event/service.ts";
import { normalizeMembers, normalizeTags, READABLE_TASKS, TAGGED_TASKS, TASK_COLUMNS, TaskRow } from "./rows.ts";

/** An assignee must be an editor or a manager of the task. */
function assertAssignee(members: TaskMember[], assignee: string | null): void {
	if (assignee !== null && !canBeAssignee(members, assignee)) {
		throw new AppError("invalid_request", `User "${assignee}" is not an editor or a manager of the task`);
	}
}

/** A user to notify must be a member of the task after the write, and never the actor. */
function assertNotifyUsers(members: TaskMember[], actor: string, usernames: string[]): void {
	if (usernames.includes(actor)) throw new AppError("invalid_request", "You cannot notify yourself");
	const outsider = usernames.find((username) => !members.some((member) => member.username === username));
	if (outsider !== undefined) throw new AppError("invalid_request", `User "${outsider}" is not a member of the task`);
}

type ChecklistChanges = NonNullable<z.infer<typeof TaskUpdatedData>["checklist"]>;

/**
 * The checklist after `patch`, and the part of it that changed something, for the event; null when nothing changed.
 * See `TaskPatch` for the rules. A renamed item the list lacks is a `not_found`, a result with two items of one text
 * an `invalid_request`.
 */
function patchChecklist(
	items: ChecklistItem[],
	patch: NonNullable<TaskPatch["checklist"]>,
): { items: ChecklistItem[]; changes: ChecklistChanges | null } {
	const checked = patch.checked.filter((text) => items.some((item) => item.text === text && !item.checked));
	const unchecked = patch.unchecked.filter((text) => items.some((item) => item.text === text && item.checked));
	const removed = patch.removed.filter((text) => items.some((item) => item.text === text));
	const renamed = patch.renamed.filter(({ from, to }) => from !== to);
	const missing = renamed.find(({ from }) => !items.some((item) => item.text === from));
	if (missing !== undefined) throw new AppError("not_found", `No checklist item "${missing.from}"`);
	const next = [
		...items
			.filter((item) => !removed.includes(item.text))
			.map((item) => ({
				text: renamed.find(({ from }) => from === item.text)?.to ?? item.text,
				checked: checked.includes(item.text) || (item.checked && !unchecked.includes(item.text)),
			})),
		...patch.added.map((text) => ({ text, checked: false })),
	];
	const twice = next.find((item, index) => next.findIndex((other) => other.text === item.text) !== index);
	if (twice !== undefined) throw new AppError("invalid_request", `The checklist has "${twice.text}" already`);
	const named = (patch.order ?? []).flatMap((text) => next.filter((item) => item.text === text));
	const ordered = [...named, ...next.filter((item) => !named.includes(item))];
	const moved = ordered.some((item, index) => item !== next[index]);
	// An event holds no empty list.
	const changes: ChecklistChanges = {
		...(checked.length > 0 ? { checked } : {}),
		...(unchecked.length > 0 ? { unchecked } : {}),
		...(removed.length > 0 ? { removed } : {}),
		...(renamed.length > 0 ? { renamed } : {}),
		...(patch.added.length > 0 ? { added: patch.added } : {}),
		...(moved ? { order: ordered.map((item) => item.text) } : {}),
	};
	return { items: ordered, changes: Object.keys(changes).length > 0 ? changes : null };
}

/**
 * Owner of the `tasks`, `task_members`, `task_repeat_dones`, `task_checklist_items`, and `task_tags` tables. The tag service
 * writes `task_tags` too: a rename of a tag changes its name on every task in one update, which is no change of a task.
 */
export class TaskService {
	constructor(private readonly core: Core) {}

	/**
	 * One page of the tasks `username` reads that match the query, in its order, with the counts of the open and the closed
	 * under its filters. `dueFrom` and `dueTo`, days, keep only the tasks due from the one to the other, both included.
	 */
	listTasks(username: string, query: TaskListQuery & { dueFrom?: string; dueTo?: string }, pageSize = TASK_PAGE_SIZE): TaskPage {
		const { author, assignee, tag, dueFrom, dueTo } = query;
		const where = [
			`tasks.id IN (${READABLE_TASKS})`,
			...(author === undefined ? [] : ["author = $author"]),
			...(assignee === undefined ? [] : [assignee === "none" ? "assignee IS NULL" : "assignee = $assignee"]),
			...(tag.length === 0 ? [] : [`tasks.id IN (${TAGGED_TASKS})`]),
			...(dueFrom === undefined ? [] : ["due_date >= $dueFrom"]),
			...(dueTo === undefined ? [] : ["due_date <= $dueTo"]),
		].join(" AND ");
		const params = {
			username,
			...(dueFrom === undefined ? {} : { dueFrom }),
			...(dueTo === undefined ? {} : { dueTo }),
			...(author === undefined ? {} : { author }),
			...(assignee === undefined || assignee === "none" ? {} : { assignee }),
			...(tag.length === 0 ? {} : { tags: JSON.stringify(tag) }),
		};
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
					.all({ ...params, limit: pageSize, offset: (query.page - 1) * pageSize }),
			);
		return { tasks, ...this.countByStatus(where, params) };
	}

	/** How many tasks match `where`, a condition on `tasks` with its `params`, open and closed: the counts of a list's tabs. */
	countByStatus(where: string, params: Record<string, string>): { open: number; closed: number } {
		return z.object({ open: z.int(), closed: z.int() }).parse(
			this.core.db
				.query(
					`SELECT count(*) FILTER (WHERE closed_at IS NULL) AS open, count(*) FILTER (WHERE closed_at IS NOT NULL) AS closed
					FROM tasks WHERE ${where}`,
				)
				.get(params),
		);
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

	/** The open tasks `username` reads, in all and per tag name; see `TaskCounts`. */
	countOpenTasks(username: string): TaskCounts {
		const totals = z.object({ open: z.int() }).parse(
			this.core.db
				.query(
					`SELECT count(*) AS open
					FROM tasks WHERE closed_at IS NULL AND tasks.id IN (${READABLE_TASKS})`,
				)
				.get({ username }),
		);
		const tags = TaskCounts.shape.tags.parse(
			this.core.db
				.query(
					`SELECT task_tags.name, count(*) AS open
					FROM task_tags JOIN tasks ON tasks.id = task_tags.task_id
					WHERE tasks.closed_at IS NULL AND tasks.id IN (${READABLE_TASKS})
					GROUP BY task_tags.name ORDER BY task_tags.name`,
				)
				.all({ username }),
		);
		return { ...totals, tags };
	}

	getTask(taskId: number): Task {
		const row = this.core.db.query(`SELECT ${TASK_COLUMNS} FROM tasks WHERE id = $taskId`).get({ taskId });
		if (row === null) throw new AppError("not_found", `No task ${taskId}`);
		return TaskRow.parse(row);
	}

	/**
	 * The members of a new task by `author`, the author a manager among them, after the checks of `AccessGate.createTask` that
	 * do not involve `notify`; a draft is checked with it too.
	 */
	checkNewTask(author: string, input: DraftFields): TaskMember[] {
		const members = normalizeMembers([
			...input.members.filter((member) => member.username !== author),
			{ username: author, role: "manager" },
		]);
		this.assertUsersExist(members);
		assertAssignee(members, input.assignee);
		this.assertTagsKnown(input.tags);
		this.assertOneTagPerGroup(input.tags);
		return members;
	}

	/** Create a task; `author` is its author and a manager of it. The rules are on `AccessGate.createTask`. */
	createTask(author: string, input: NewTask): Task {
		const members = this.checkNewTask(author, input);
		assertNotifyUsers(members, author, input.notify);
		const { title, body, assignee, dueDate, repeatDays, checklist } = input;
		const tags = normalizeTags(input.tags);
		const data: z.infer<typeof TaskCreatedData> = {
			title,
			body,
			assignee,
			members,
			tags,
			dueDate,
			repeatDays,
			checklist,
		};
		const now = new Date().toISOString();
		const event = this.core.db.transaction((): NewTaskEvent => {
			const { lastInsertRowid } = this.core.db
				.query(
					`INSERT INTO tasks (title, body, due_date, assignee, repeat_days, author, created_at, updated_at)
					VALUES ($title, $body, $dueDate, $assignee, $repeatDays, $author, $now, $now)`,
				)
				.run({ title, body, dueDate, assignee, repeatDays, author, now });
			const taskId = Number(lastInsertRowid);
			this.replaceMembers(taskId, members);
			this.replaceTags(taskId, tags);
			this.replaceChecklist(
				taskId,
				checklist.map((text) => ({ text, checked: false })),
			);
			if (input.draft !== undefined) this.core.services.draft.consumeDraft(author, input.draft.number, input.draft);
			const event: NewTaskEvent = { kind: "task.created", taskId, actor: author, data, createdAt: now };
			this.core.services.notification.recordNotifications(this.core.services.event.recordEvent(event), input.notify);
			return event;
		})();
		this.core.services.push.sendTaskPush(event, input.notify);
		return this.getTask(event.taskId);
	}

	/** Apply a patch by `actor` in one transaction at one time; the rules and the errors are on `AccessGate.updateTask`. */
	updateTask(actor: string, taskId: number, patch: TaskPatch): Task {
		const task = this.getTask(taskId);
		const {
			repeatDays,
			closed,
			recordRepeatDone,
			repeatDoneAt,
			removeRepeatDones,
			addComment,
			editComment,
			notify,
			tags: tagPatch,
			members: memberList,
			assignee,
			checklist: checklistPatch,
			...fields
		} = patch;
		if (closed !== undefined && (task.closedAt !== null) === closed) {
			throw new AppError("invalid_request", `The task is already ${closed ? "closed" : "open"}`);
		}
		const now = new Date().toISOString();
		const nextRepeatDays = repeatDays === undefined ? task.repeatDays : repeatDays;
		if (recordRepeatDone !== undefined) {
			if (task.closedAt !== null) throw new AppError("invalid_request", "The task is closed");
			if (nextRepeatDays === null) throw new AppError("invalid_request", "The task does not repeat");
		}
		// Normalized, since the dones sort by it as text.
		const doneAt = repeatDoneAt === undefined ? now : new Date(repeatDoneAt).toISOString();
		if (doneAt > now) throw new AppError("invalid_request", "A done cannot be later than now");
		const unknownDone = removeRepeatDones?.find((eventId) => !task.repeatDones.some((done) => done.eventId === eventId));
		if (unknownDone !== undefined) throw new AppError("not_found", `No done ${unknownDone} on task ${taskId}`);
		// In the task's order, latest first, whatever the patch's order.
		const removedDones = task.repeatDones.filter((done) => removeRepeatDones?.includes(done.eventId));
		if (removedDones.length > 0 && task.closedAt !== null) throw new AppError("invalid_request", "The task is closed");
		const members = memberList === undefined ? task.members : normalizeMembers(memberList);
		const membersChanged = !sameMembers(members, task.members);
		if (membersChanged) {
			if (!members.some((member) => member.role === "manager")) {
				throw new AppError("invalid_request", "A task needs at least one manager");
			}
			this.assertUsersExist(members);
		}
		// The current assignee, sent again or not, goes when the new list takes their editor role away; another pick
		// must be an editor of it.
		const picked = assignee === undefined ? task.assignee : assignee;
		const nextAssignee = picked !== null && picked === task.assignee && !canBeAssignee(members, picked) ? null : picked;
		assertAssignee(members, nextAssignee);
		assertNotifyUsers(members, actor, notify);
		const next = {
			...task,
			...fields,
			assignee: nextAssignee,
			closedAt: closed === undefined ? task.closedAt : closed ? now : null,
		};
		this.assertOneTagPerGroup(tagPatch?.added ?? []);
		const newTags = normalizeTags((tagPatch?.added ?? []).filter((name) => !task.tags.includes(name)));
		this.assertTagsKnown(newTags);
		// The rules of the groups, `TagGroup`: a close takes the tags of a `clearOnClose` group off, one the patch adds
		// included, and a tag added takes the other tags of its `onePerTask` group off.
		const groupOf = (name: string) => this.core.services.tag.findGroupOfTag(name);
		const cleared = (name: string) => closed === true && groupOf(name)?.clearOnClose === true;
		const added = newTags.filter((name) => !cleared(name));
		const removed = task.tags.filter((name) => {
			const group = groupOf(name);
			const replaced = group?.onePerTask === true && added.some((other) => groupOf(other)?.name === group.name);
			return tagPatch?.removed.includes(name) || cleared(name) || replaced;
		});
		const tags = normalizeTags([...task.tags.filter((name) => !removed.includes(name)), ...added]);
		const checklist = checklistPatch === undefined ? undefined : patchChecklist(task.checklist, checklistPatch);
		const data: z.infer<typeof TaskUpdatedData> = {};
		if (closed !== undefined) data.closedAt = { from: task.closedAt, to: next.closedAt };
		if (next.title !== task.title) data.title = { from: task.title, to: next.title };
		if (next.body !== task.body) data.body = { from: task.body, to: next.body };
		if (next.assignee !== task.assignee) data.assignee = { from: task.assignee, to: next.assignee };
		if (membersChanged) data.members = { from: task.members, to: members };
		if (next.dueDate !== task.dueDate) data.dueDate = { from: task.dueDate, to: next.dueDate };
		if (added.length > 0 || removed.length > 0)
			data.tags = { ...(added.length > 0 ? { added } : {}), ...(removed.length > 0 ? { removed } : {}) };
		if (nextRepeatDays !== task.repeatDays) data.repeatDays = { from: task.repeatDays, to: nextRepeatDays };
		if (checklist?.changes) data.checklist = checklist.changes;
		if (removedDones.length > 0) data.repeatDonesRemoved = removedDones;
		if (recordRepeatDone !== undefined) data.repeatDoneRecorded = true;
		if (repeatDoneAt !== undefined) data.repeatDoneAt = doneAt;
		if (editComment !== undefined) {
			const { number, body } = this.core.services.comment.getComment(taskId, editComment.number);
			if (editComment.body !== body) data.commentEdited = { number, body: { from: body, to: editComment.body } };
		}
		if (Object.keys(data).length === 0 && addComment === undefined) throw new AppError("invalid_request", "Nothing to change");
		const event = this.core.db.transaction((): NewTaskEvent => {
			if (addComment !== undefined) {
				const number = this.core.services.comment.createComment(actor, taskId, addComment, now);
				data.commentAdded = { number, body: addComment };
			}
			if (data.commentEdited !== undefined) {
				this.core.services.comment.updateCommentBody(taskId, data.commentEdited.number, data.commentEdited.body.to);
			}
			const event: NewTaskEvent = { kind: "task.updated", taskId, actor, data, createdAt: now };
			const eventId = this.core.services.event.recordEvent(event);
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
			if (data.tags !== undefined) this.replaceTags(taskId, tags);
			if (checklist?.changes) this.replaceChecklist(taskId, checklist.items);
			const deleteDone = this.core.db.query("DELETE FROM task_repeat_dones WHERE event_id = $eventId");
			for (const done of removedDones) deleteDone.run({ eventId: done.eventId });
			// New days keep the dones; null drops them with it.
			if (nextRepeatDays === null) this.core.db.query("DELETE FROM task_repeat_dones WHERE task_id = $taskId").run({ taskId });
			if (recordRepeatDone !== undefined) {
				this.core.db
					.query("INSERT INTO task_repeat_dones (event_id, task_id, done_at, actor) VALUES ($eventId, $taskId, $doneAt, $actor)")
					.run({ eventId, taskId, doneAt, actor });
			}
			return event;
		})();
		this.core.services.push.sendTaskPush(event, notify);
		return this.getTask(taskId);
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
		const insert = this.core.db.query("INSERT INTO task_tags (task_id, name) VALUES ($taskId, $name)");
		for (const name of tags) insert.run({ taskId, name });
	}

	/** Replace the task's checklist rows with `items`, positions from 0 in their order. Call inside the caller's transaction. */
	private replaceChecklist(taskId: number, items: ChecklistItem[]): void {
		this.core.db.query("DELETE FROM task_checklist_items WHERE task_id = $taskId").run({ taskId });
		const insert = this.core.db.query(
			"INSERT INTO task_checklist_items (task_id, text, position, checked) VALUES ($taskId, $text, $position, $checked)",
		);
		for (const [position, { text, checked }] of items.entries()) insert.run({ taskId, text, position, checked: checked ? 1 : 0 });
	}

	/** A member must be a user: an unknown username is an `invalid_request`. */
	private assertUsersExist(members: TaskMember[]): void {
		const unknown = members.map((member) => member.username).filter((username) => !this.core.services.user.hasUser(username));
		if (unknown.length > 0) {
			throw new AppError("invalid_request", `No user ${unknown.map((username) => `"${username}"`).join(", ")}`);
		}
	}

	/**
	 * A write names at most one tag of a group with `onePerTask`, `TagGroup`: nothing says which one to keep. A name the
	 * tag list lacks is of no group.
	 */
	private assertOneTagPerGroup(names: string[]): void {
		const unique = normalizeTags(names);
		for (const group of this.core.services.tag.listTagGroups().filter((group) => group.onePerTask)) {
			const tags = unique.filter((name) => this.core.services.tag.findGroupOfTag(name)?.name === group.name);
			if (tags.length > 1) {
				throw new AppError(
					"invalid_request",
					`A task takes one tag of the group "${group.name}": pick one of ${tags.map((name) => `"${name}"`).join(", ")}`,
				);
			}
		}
	}

	/** A tag a task gets must be in the tag list. */
	private assertTagsKnown(names: string[]): void {
		const known = new Set(this.core.services.tag.listTags().map((tag) => tag.name));
		const unknown = names.filter((name) => !known.has(name));
		if (unknown.length > 0) throw new AppError("invalid_request", `No tag ${unknown.map((name) => `"${name}"`).join(", ")}`);
	}
}
