// Reference file: a task with its members and its repeat, the rule of who may do what with it, and the bodies and
// queries of the task routes.

import { z } from "zod";
import { Day, Id, Timestamp, Username } from "#shared/base.ts";
import { CommentBody } from "#shared/comment.ts";
import { TagName } from "#shared/tag.ts";
import type { User } from "#shared/user.ts";

/**
 * A member's role in a task, in rank order: a higher role may do everything a lower one may.
 * - `viewer`: reads the task and its whole history. Does not comment.
 * - `editor`: edits the title and the body, tags, assigns, sets the due date and the repeat, closes and reopens,
 *   presses Done, removes a mistaken done, comments.
 * - `manager`: the member list and the roles.
 * The admin flag gives no role: an admin reads a task only as one of its members, like anyone. A comment is edited
 * only by its author, see comment.ts.
 */
export const TaskRole = z.enum(["viewer", "editor", "manager"]);
export type TaskRole = z.infer<typeof TaskRole>;
/** The roles in rank order, for a picker. */
export const TASK_ROLES = TaskRole.options;

/** One entry of a task's member list. */
export const TaskMember = z.object({ username: Username, role: TaskRole });
export type TaskMember = z.infer<typeof TaskMember>;

/** A member list: each user once. */
const TaskMembers = z
	.array(TaskMember)
	.refine((members) => new Set(members.map((member) => member.username)).size === members.length, "A user is listed once");

/**
 * How often a task repeats, in days: "every N days". A helper for the due date, not a rule: Done suggests today plus
 * the days, and the user may pick another day. So a month is 30 days and a year 365: the drift does not matter for a
 * suggestion.
 */
export const RepeatDays = z.int().min(1);

/** One press of Done. The event that recorded it is its key; `doneAt` and `actor` repeat that event's time and actor. */
export const RepeatDone = z.object({
	eventId: Id,
	doneAt: Timestamp,
	actor: Username, // the user who pressed
});
export type RepeatDone = z.infer<typeof RepeatDone>;

export const TaskTitle = z.string().trim().min(1).max(200);

/**
 * GitHub-flavored markdown, stored as written: one new line is a line break, and raw HTML is shown as text. Trimmed;
 * may be empty.
 */
export const TaskBody = z.string().trim().max(10_000);

/**
 * A task and who sees it: its own list of members, each with a role, see `TaskRole`. There is no "everyone": a user
 * added to the app later sees no old task until a manager of it adds them. A member sees all of the task, its whole
 * history included; a user taken off the list sees none of it again, their unread notifications of it included. A
 * task is open or closed; closing keeps every field. Nobody deletes a task. No task is ever created by the app:
 * nothing runs in the background.
 */
export const Task = z.object({
	// The public number too, one sequence: shown as #{id}, the URL is /t/{id}, and a mention in a body or a comment is
	// #{id}. Never reused, and never changes, so links and mentions keep working.
	id: Id,
	title: TaskTitle,
	body: TaskBody,
	closedAt: Timestamp.nullable(), // null means open; set on close, cleared on reopen
	dueDate: Day.nullable(), // kept on close
	// An editor or a manager of the task when set. Taking the assignee off the list, or making them a viewer, clears it
	// in the same write.
	assignee: Username.nullable(),
	author: Username, // never changes; a member only while the list holds them
	createdAt: Timestamp,
	updatedAt: Timestamp, // last change to the task or its comments, a done included; lists sort by it, newest first
	// The member list, sorted by username; always at least one manager.
	members: z.array(TaskMember),
	// Names, sorted, each once. A page shows the ones the tag list has in its order, then the others in grey: they
	// stayed after a delete.
	tags: z.array(TagName),
	commentCount: z.int(), // counted on every read, not stored
	repeatDays: RepeatDays.nullable(), // null: the task does not repeat
	repeatDones: z.array(RepeatDone), // newest first; always empty when `repeatDays` is null. Removing the days drops them; closing keeps them
});
export type Task = z.infer<typeof Task>;

/**
 * Whether the user's role in the task is `minRole` or higher; false for a non-member, the admin flag giving no role.
 * The one access rule both sides share: `Api` checks a method's lowest role with it, and a page hides what the role
 * cannot do with the same call. The page never decides; a hidden button is a 403 saved.
 */
export function hasTaskRole(user: User, task: Pick<Task, "members">, minRole: TaskRole): boolean {
	const role = task.members.find((member) => member.username === user.username)?.role;
	return role !== undefined && TASK_ROLES.indexOf(role) >= TASK_ROLES.indexOf(minRole);
}

/**
 * Whether `username` may be the task's assignee under `members`: an editor or a manager there. The task service
 * rejects any other assignee with it, and a form offers only these users.
 */
export function canBeAssignee(members: TaskMember[], username: string): boolean {
	return members.some((member) => member.username === username && member.role !== "viewer");
}

/**
 * Whether two member lists hold the same users with the same roles, in any order; a list names each user once. A
 * `members` patch that differs from the task by it needs a manager, and one that does not changes nothing.
 */
export function sameMembers(a: TaskMember[], b: TaskMember[]): boolean {
	return (
		a.length === b.length &&
		a.every(({ username, role }) => b.some((other) => other.username === username && other.role === role))
	);
}

/**
 * The task behind a mention, `#42` or a `/t/42` URL in a body or a comment: what the link a page renders shows.
 * Read through `Api.getTaskMention`, which answers only for a task the caller may read.
 */
export const TaskMention = Task.pick({ id: true, title: true, closedAt: true });
export type TaskMention = z.infer<typeof TaskMention>;

/**
 * The usernames to notify of a write: members of the task after the write, any role, each once; the caller is rejected.
 * The server adds nobody: a browser preselects a new assignee and a user added to the list, and the user unticks or
 * adds. Not a change of the task: a patch with only this key is still rejected. An unread notification per user and
 * event lives until the user opens the task; the rest of the contract is in notification.ts.
 */
export const NotifyUsers = z
	.array(Username)
	.refine((usernames) => new Set(usernames).size === usernames.length, "A user is named once")
	.default([]);

/**
 * The create body. The caller is the new task's author and a manager of it, whatever `members` says; `members` adds
 * the other users with their roles. Rejected: an unknown user, an assignee who is not an editor or a manager of the
 * resulting list, and a tag that is not in the tag list.
 */
export const NewTask = z.object({
	title: TaskTitle,
	body: TaskBody.default(""),
	dueDate: Day.nullable().default(null),
	assignee: Username.nullable().default(null),
	members: TaskMembers.default([]),
	tags: z.array(TagName).default([]),
	repeatDays: RepeatDays.nullable().default(null),
	notify: NotifyUsers,
});
export type NewTask = z.infer<typeof NewTask>;

/**
 * The one write of a task: every change goes through it, so one press of the user is one patch. Only the given fields
 * change; works on a closed task too. A new assignee follows the rule of `NewTask`. A patch that changes nothing and
 * adds no comment is rejected. The rest of the contract is on `Api.updateTask`.
 */
export const TaskPatch = z
	.object({
		// Not `NewTask.partial()`: that keeps the defaults, so a missing field would reset.
		title: TaskTitle.optional(),
		body: TaskBody.optional(),
		dueDate: Day.nullable().optional(), // null clears it
		assignee: Username.nullable().optional(), // null clears it
		// The whole new member list, for a manager of the task only: a user leaves by being left out. Each user once, at
		// least one manager, no unknown user. An assignee the list leaves out or makes a viewer is cleared, unless
		// `assignee` picks another.
		members: TaskMembers.optional(),
		// Applied to the names the task carries at the write, so two users' tag changes add up. A name added must be in
		// the tag list unless the task carries it already, so one in grey is kept or removed, never added. A name added
		// that the task carries, or removed that it does not, changes nothing. A name in both lists is rejected.
		tags: z
			.object({ added: z.array(TagName).default([]), removed: z.array(TagName).default([]) })
			.refine(({ added, removed }) => !added.some((name) => removed.includes(name)), "A tag is added or removed, not both")
			.optional(),
		// A new value keeps the task's dones; null drops them with it.
		repeatDays: RepeatDays.nullable().optional(),
		closed: z.boolean().optional(), // true closes, false reopens; a task already so is rejected
		// Records a done by the caller at the server's time, on an open repeating task; `dueDate` is the next due day,
		// which the browser suggests from the days and the user may change. The server never computes a date.
		recordRepeatDone: z.literal(true).optional(),
		comment: CommentBody.optional(), // added by the caller, after the changes
		notify: NotifyUsers,
	})
	.refine((patch) => patch.recordRepeatDone === undefined || patch.dueDate !== undefined, "A done sets the next due date")
	.refine((patch) => patch.recordRepeatDone === undefined || patch.closed === undefined, "A done keeps the task open")
	.refine((patch) => patch.recordRepeatDone === undefined || patch.repeatDays !== null, "A done needs the days");
export type TaskPatch = z.infer<typeof TaskPatch>;

/** Tasks per page of a list. */
export const TASK_PAGE_SIZE = 50;

/** The sort keys of a task list, each a column of the task. */
export const TaskSort = z.enum(["updated", "created", "due"]);
export type TaskSort = z.infer<typeof TaskSort>;

/** The order of a sort: newest first for `updated` and `created`, soonest first for `due`. */
export function defaultTaskOrder(sort: TaskSort): "asc" | "desc" {
	return sort === "due" ? "asc" : "desc";
}

/**
 * The search params of the task list, over every task the caller reads; the values arrive as strings. The page URL
 * carries the same params, so a view is a link. The counts of a page follow every filter but `status`. A page past
 * the end is empty.
 */
export const TaskListQuery = z.object({
	status: z.enum(["open", "closed"]).catch("open").default("open"), // the tabs of the list; an old link's other value falls back to open
	page: z.coerce.number().int().min(1).default(1),
	// Coerced: a page URL may carry a username of digits, such as `?author=42`, as a number.
	author: z.coerce.string().optional(), // a username; one who wrote nothing, or no user, matches nothing
	assignee: z.coerce.string().optional(), // a username, or `none` for unassigned, a name no user can have
	// Only the tasks that carry every one of these names; sent as `tag=music&tag=buy`. Any name goes, one the list
	// does not have included; a name no task carries matches nothing.
	tag: z.preprocess((value) => (value === undefined || Array.isArray(value) ? value : [value]), z.array(TagName).default([])),
	sort: TaskSort.default("updated"),
	order: z.enum(["asc", "desc"]).optional(), // absent means `defaultTaskOrder(sort)`
});
export type TaskListQuery = z.infer<typeof TaskListQuery>;

/** One page of `TASK_PAGE_SIZE` tasks in the query's order, and how many open and closed tasks its filters match. */
export const TaskPage = z.object({ tasks: z.array(Task), open: z.int(), closed: z.int() });
export type TaskPage = z.infer<typeof TaskPage>;

/**
 * The open tasks the caller reads, in all and per tag name the tasks carry, sorted by name, and `mine`, how many of
 * them are assigned to the caller. A name no open task carries is left out.
 */
export const TaskCounts = z.object({
	open: z.int(),
	mine: z.int(),
	tags: z.array(z.object({ name: TagName, open: z.int() })),
});
export type TaskCounts = z.infer<typeof TaskCounts>;
