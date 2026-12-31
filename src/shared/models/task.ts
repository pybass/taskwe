// Reference file: a task with its members and its repeat, the rule of who may do what with it, and the bodies and
// queries of the task routes.

import { z } from "zod";
import { Day, Id, stored, Timestamp } from "#shared/base.ts";
import { CommentBody, CommentNumber } from "#shared/models/comment.ts";
import { TagName } from "#shared/models/tag.ts";
import { type User, Username } from "#shared/models/user.ts";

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
export const TaskMember = z.object({ username: stored(Username), role: TaskRole });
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

/**
 * One press of Done. The event that recorded it is its key; `actor` repeats that event's actor. `doneAt` is when the
 * work was done: the event's time, or an earlier one the user gave, so a done may be recorded days later.
 */
export const RepeatDone = z.object({
	eventId: Id,
	doneAt: Timestamp, // in UTC with milliseconds, as `Date.toISOString` gives, so it sorts as text
	actor: stored(Username), // the user who pressed
});
export type RepeatDone = z.infer<typeof RepeatDone>;

export const TaskTitle = z.string().trim().min(1).max(200);

/**
 * GitHub-flavored markdown, stored as written: one new line is a line break, and raw HTML is shown as text. Trimmed;
 * may be empty.
 */
export const TaskBody = z.string().trim().max(10_000);

/**
 * The text of a checklist item: one line, trimmed. It is the item's key within its task: two items of one task never
 * have the same text, so a write that would make two is rejected. An item has no assignee and no due date.
 */
export const ChecklistItemText = z
	.string()
	.trim()
	.min(1)
	.max(200)
	.refine((text) => !/[\r\n]/.test(text), "An item is one line");

/** A list of item texts that names each text once. */
const eachItemOnce = (text: z.ZodString) =>
	z.array(text).refine((texts) => new Set(texts).size === texts.length, "An item is named once");
/** The texts of new items. */
const NewItems = eachItemOnce(ChecklistItemText);
/** Items the task has, named by their texts. */
const ItemNames = eachItemOnce(stored(ChecklistItemText));

/** One item of a task's checklist: a line of text and a tick. Who checked it and when is in the events only. */
export const ChecklistItem = z.object({ text: stored(ChecklistItemText), checked: z.boolean() });
export type ChecklistItem = z.infer<typeof ChecklistItem>;

/**
 * A task and who sees it: its own list of members, each with a role, see `TaskRole`. There is no "everyone": a user
 * added to the app later sees no old task until a manager of it adds them. A member sees all of the task, its whole
 * history included; a user taken off the list sees none of it again, their unread notifications of it included. A
 * task is open or closed; closing keeps every field. Nobody deletes a task. No task is ever created by the app:
 * nothing runs in the background.
 */
export const Task = z.object({
	// The public number too, one sequence: shown as #{id}, the URL is /t/{id}, and a mention in a body or a comment is
	// #{id}. Never reused, and never changes, so links and mentions keep working. Guessable is fine: access is decided
	// by membership, never by secrecy.
	id: Id,
	title: stored(TaskTitle),
	body: stored(TaskBody),
	closedAt: Timestamp.nullable(), // null means open; set on close, cleared on reopen
	dueDate: Day.nullable(), // kept on close
	// An editor or a manager of the task when set. Taking the assignee off the list, or making them a viewer, clears it
	// in the same write.
	assignee: stored(Username).nullable(),
	author: stored(Username), // never changes; a member only while the list holds them
	createdAt: Timestamp,
	updatedAt: Timestamp, // last change to the task or its comments, a done included; lists sort by it, newest first
	// The member list, sorted by username; always at least one manager.
	members: z.array(TaskMember),
	// Names, sorted, each once. A page shows the ones the tag list has in its order, then the others in grey: they
	// stayed after a delete.
	tags: z.array(stored(TagName)),
	commentCount: z.int(), // counted on every read, not stored
	repeatDays: stored(RepeatDays).nullable(), // null: the task does not repeat
	repeatDones: z.array(RepeatDone), // latest `doneAt` first; always empty when `repeatDays` is null. Removing the days drops them; closing keeps them
	// The optional checklist, in the list's order: a new item goes at the end, and a patch's `order` moves them; empty
	// when the task has none. An editor ticks an item and changes the list with the `checklist` of `TaskPatch`.
	checklist: z.array(ChecklistItem),
});
export type Task = z.infer<typeof Task>;

/**
 * Whether the user's role in the task is `minRole` or higher; false for a non-member, the admin flag giving no role.
 * The one access rule both sides share: `AccessGate` checks a method's lowest role with it, and a page hides what the role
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
 * Read through `AccessGate.getTaskMention`, which answers only for a task the caller may read.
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
	.array(stored(Username))
	.refine((usernames) => new Set(usernames).size === usernames.length, "A user is named once")
	.default([]);

/**
 * A draft's key among the drafts of its author, unique only together with the author. A new draft takes the next free
 * number after the last one given, in a circle from 1 to 99; while all of these are in use, the smallest free number
 * from 100. So a number comes back once its draft is gone, and an old link may open another draft: the number with the
 * draft's `createdAt` tells one draft from a later one. A restore of a backup sets the last number given back too, so a
 * number given since the backup may come again soon. Written "Draft 27", never "#27", which is task 27.
 */
// Not in draft.ts: that file is made from `NewTask`, and the two would import each other.
export const DraftNumber = z.int().min(1);

/**
 * The create body. The caller is the new task's author and a manager of it, whatever `members` says; `members` adds
 * the other users with their roles. Rejected: an unknown user, an assignee who is not an editor or a manager of the
 * resulting list, a tag that is not in the tag list, and two tags of one group with `onePerTask`, `TagGroup` in tag.ts.
 */
export const NewTask = z.object({
	title: TaskTitle,
	body: TaskBody.default(""),
	dueDate: Day.nullable().default(null),
	assignee: stored(Username).nullable().default(null),
	members: TaskMembers.default([]),
	tags: z.array(stored(TagName)).default([]),
	repeatDays: RepeatDays.nullable().default(null),
	checklist: NewItems.default([]), // the items in order, all unchecked
	notify: NotifyUsers,
	// The caller's draft the task comes from, draft.ts, with its times as the form read them: deleted in the same write.
	// A draft written since is kept, and the task is refused; one that is gone, its number maybe given to another draft,
	// changes nothing.
	draft: z.object({ number: DraftNumber, createdAt: Timestamp, updatedAt: Timestamp }).optional(),
});
export type NewTask = z.infer<typeof NewTask>;

/**
 * The one write of a task after its creation, the update form: every change goes through it, so one press of the user
 * is one patch, one event, and one notify list, with no exception. Only the given fields change; works on a closed
 * task too. A new assignee follows the rule of `NewTask`. A patch that changes nothing and adds no comment is
 * rejected. The rest of the contract is on `AccessGate.updateTask`.
 */
export const TaskPatch = z
	.object({
		// Not `NewTask.partial()`: that keeps the defaults, so a missing field would reset.
		title: TaskTitle.optional(),
		body: TaskBody.optional(),
		dueDate: Day.nullable().optional(), // null clears it
		assignee: stored(Username).nullable().optional(), // null clears it
		// The whole new member list, for a manager of the task only: a user leaves by being left out. Each user once, at
		// least one manager, no unknown user. An assignee the list leaves out or makes a viewer is cleared, unless
		// `assignee` picks another.
		members: TaskMembers.optional(),
		// Applied to the names the task carries at the write, so two users' tag changes add up, but in a group with
		// `onePerTask`, `TagGroup` in tag.ts: a name added takes the group's other tags off the task, so of two users'
		// picks there the last one stays, and two names of one such group added at once are rejected. A name added must be in
		// the tag list unless the task carries it already, so one in grey is kept or removed, never added. A name added
		// that the task carries, or removed that it does not, changes nothing. A name in both lists is rejected.
		tags: z
			.object({ added: z.array(stored(TagName)).default([]), removed: z.array(stored(TagName)).default([]) })
			.refine(({ added, removed }) => !added.some((name) => removed.includes(name)), "A tag is added or removed, not both")
			.optional(),
		// A new value keeps the task's dones; null drops them with it.
		repeatDays: RepeatDays.nullable().optional(),
		// Applied to the items the task has at the write, so two users' changes add up; only `order` names the whole list. `removed`
		// takes items out; one the task no longer has changes nothing. `renamed` renames an item, keeping its tick and its
		// place; an item the task does not have is a `not_found`, and the same text as now changes nothing. The renames
		// apply at once, each to the text before the write, so two items may swap names. `added`
		// goes at the end, unchecked. A result with two items of one text is rejected. A text is removed or renamed, once.
		// `checked` and `unchecked` tick and untick items by their text before the write, so a renamed item keeps the
		// tick. An item the task does not have, or one already so, changes nothing. A text is ticked or unticked once,
		// and never in `removed`.
		checklist: z
			.object({
				added: NewItems.default([]),
				renamed: z.array(z.object({ from: stored(ChecklistItemText), to: ChecklistItemText })).default([]),
				removed: ItemNames.default([]),
				checked: ItemNames.default([]),
				unchecked: ItemNames.default([]),
				// The items' texts, as they read after the write, in the order the list takes; the one key that names the
				// whole list. The other changes apply first, then the named items move to the front in this order. An
				// item it does not name, such as one another user added meanwhile, follows in its place, and a text the
				// list lacks is skipped. The last write's order wins.
				order: ItemNames.optional(),
			})
			.refine(
				({ renamed, removed }) => ItemNames.safeParse([...removed, ...renamed.map(({ from }) => from)]).success,
				"An item is renamed or removed, once",
			)
			.refine(
				({ checked, unchecked, removed }) => ItemNames.safeParse([...checked, ...unchecked, ...removed]).success,
				"An item is ticked, unticked, or removed, once",
			)
			.optional(),
		// True closes, false reopens; a task already so is rejected. A close takes the tags of a group with `clearOnClose`
		// off the task, one this patch adds included.
		closed: z.boolean().optional(),
		// Records a done by the caller on an open repeating task; `dueDate` is the next due day, which the browser
		// suggests from the days and the user may change. The server never computes a date.
		recordRepeatDone: z.literal(true).optional(),
		// When the work of `recordRepeatDone` was done, if not now: a later time than the write's is rejected. The
		// browser sends it only for a past day, as its noon in the user's zone.
		repeatDoneAt: Timestamp.optional(),
		// Takes mistaken dones off an open task, each named by the id of the event that recorded it, each once. The due
		// date stays unless `dueDate` moves it in the same patch.
		removeRepeatDones: z
			.array(Id)
			.refine((eventIds) => new Set(eventIds).size === eventIds.length, "A done is named once")
			.optional(),
		addComment: CommentBody.optional(), // a new comment by the caller, after the changes
		// Replaces the text of the caller's own comment `number`; the same text as now changes nothing.
		editComment: z.object({ number: CommentNumber, body: CommentBody }).optional(),
		notify: NotifyUsers,
	})
	.refine((patch) => patch.addComment === undefined || patch.editComment === undefined, "A patch adds a comment or edits one")
	.refine((patch) => patch.repeatDoneAt === undefined || patch.recordRepeatDone !== undefined, "A done time needs a done")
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
	tag: z.preprocess(
		(value) => (value === undefined || Array.isArray(value) ? value : [value]),
		z.array(stored(TagName)).default([]),
	),
	sort: TaskSort.default("updated"),
	order: z.enum(["asc", "desc"]).optional(), // absent means `defaultTaskOrder(sort)`
});
export type TaskListQuery = z.infer<typeof TaskListQuery>;

/** One page of `TASK_PAGE_SIZE` tasks in the query's order, and how many open and closed tasks its filters match. */
export const TaskPage = z.object({ tasks: z.array(Task), open: z.int(), closed: z.int() });
export type TaskPage = z.infer<typeof TaskPage>;

/**
 * The open tasks the caller reads, in all and per tag name the tasks carry, sorted by name. A name no open task carries
 * is left out.
 */
export const TaskCounts = z.object({
	open: z.int(),
	tags: z.array(z.object({ name: stored(TagName), open: z.int() })),
});
export type TaskCounts = z.infer<typeof TaskCounts>;
