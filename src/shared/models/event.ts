// Reference file: the events, one per write of the data, each naming its kind and carrying what the write changed.

import { z } from "zod";
import { Day, Id, stored, Timestamp } from "#shared/base.ts";
import { BackupName } from "#shared/models/backup.ts";
import { CommentBody, CommentNumber } from "#shared/models/comment.ts";
import { IconName, Tag, TagGroup, TagGroupName, TagName } from "#shared/models/tag.ts";
import { ChecklistItemText, RepeatDays, RepeatDone, Task, TaskBody, TaskMember, TaskTitle } from "#shared/models/task.ts";
import { Username } from "#shared/models/user.ts";

/** The value before and after, in full, null included: the events are the edit history. */
const Change = <T extends z.ZodType>(value: T) => z.object({ from: value, to: value });

/** `AccessGate.createTask`: the task as written, the author among the members, the checklist's items in order, all unchecked. */
export const TaskCreatedData = z.object({
	title: stored(TaskTitle),
	body: stored(TaskBody),
	assignee: stored(Username).nullable(),
	members: z.array(TaskMember),
	tags: z.array(stored(TagName)),
	dueDate: Day.nullable(),
	repeatDays: stored(RepeatDays).nullable(),
	checklist: z.array(stored(ChecklistItemText)),
});

/** A list of a change that the event holds only when the write changed something there: absent, never empty. */
const Some = <T extends z.ZodType>(item: T) => z.array(item).min(1).optional();

/**
 * `AccessGate.updateTask`: the keys of the parts of the patch that differ from the task, in the order they apply. At least
 * one key: a patch that changes nothing is rejected before the write. A done writes `dueDate` only when the day
 * differs; the event's id is the done's `eventId` in `repeatDones`. A member list that clears the assignee writes
 * `assignee` too.
 */
export const TaskUpdatedData = z
	.object({
		closedAt: Change(Timestamp.nullable()).optional(), // `to` set: closed; null: reopened, `from` says when it was closed
		title: Change(stored(TaskTitle)).optional(),
		body: Change(stored(TaskBody)).optional(),
		assignee: Change(stored(Username).nullable()).optional(),
		members: Change(z.array(TaskMember)).optional(), // the whole lists, sorted by username
		dueDate: Change(Day.nullable()).optional(),
		tags: z
			.object({ added: Some(stored(TagName)), removed: Some(stored(TagName)) })
			.refine(({ added, removed }) => added !== undefined || removed !== undefined, "A tag change names a tag")
			.optional(),
		repeatDays: Change(stored(RepeatDays).nullable()).optional(), // null drops the dones too; their events stay
		// The items as the write changed them: ticked and unticked, then removed, then renamed in place, then added at
		// the end, then put in `order` when the write moved any. The ticks and the renames name each item by its text
		// before the write, so two items may swap names and a renamed item keeps its tick.
		checklist: z
			.object({
				checked: Some(stored(ChecklistItemText)),
				unchecked: Some(stored(ChecklistItemText)),
				removed: Some(stored(ChecklistItemText)),
				renamed: Some(Change(stored(ChecklistItemText))),
				added: Some(stored(ChecklistItemText)),
				order: z.array(stored(ChecklistItemText)).optional(), // every item's text after the write, in the new order
			})
			.refine((checklist) => Object.values(checklist).some((value) => value !== undefined), "A checklist change names an item")
			.optional(),
		repeatDonesRemoved: Some(RepeatDone), // the dones taken off, as they were, latest first
		repeatDoneRecorded: z.literal(true).optional(), // the done is the event: its id, its actor, and its time unless `repeatDoneAt`
		repeatDoneAt: Timestamp.optional(), // the done's `doneAt` when the user gave one; absent, the event's time
		commentAdded: z.object({ number: stored(CommentNumber), body: stored(CommentBody) }).optional(), // the comment's number and the text as written
		commentEdited: z.object({ number: stored(CommentNumber), body: Change(stored(CommentBody)) }).optional(),
	})
	.refine((data) => Object.values(data).some((value) => value !== undefined), "An update changes something")
	.refine((data) => data.commentAdded === undefined || data.commentEdited === undefined, "A write adds a comment or edits one");

/** The fields every event has, whatever its kind. */
const EventFields = {
	id: Id, // one order over every event, and the key of the done it recorded
	actor: stored(Username), // as written: a username rename later rewrites the rows, never the events
	createdAt: Timestamp, // the write's time; the clock may step back, so the order is the id
};

/** An event of a task: it names the task, which a member reads it with. */
const taskEvent = <K extends string, D extends z.ZodType>(kind: K, data: D) =>
	z.object({ ...EventFields, kind: z.literal(kind), taskId: Id, data });

/** An event of no task: a tag, a group of tags, a user, or a restore. */
const adminEvent = <K extends string, D extends z.ZodType>(kind: K, data: D) =>
	z.object({ ...EventFields, kind: z.literal(kind), taskId: z.null(), data });

/**
 * A write of a task, the one way a task changes: a user changes a task only through the new task form,
 * `task.created`, and the update form, `task.updated`, each one write with one event and one notify list. A tick, a
 * removed done, and a comment edit are parts of `task.updated`. Read by a member of the task, oldest first by id, no
 * paging. The record of a task is its row plus its events. A comment is shown only through its events: its text as
 * written in `commentAdded`, the current one in the last `commentEdited` with its number.
 */
export const TaskEvent = z.discriminatedUnion("kind", [
	taskEvent("task.created", TaskCreatedData),
	taskEvent("task.updated", TaskUpdatedData),
]);
export type TaskEvent = z.infer<typeof TaskEvent>;

/**
 * A write of the tags and their groups, the users, or the whole database: by an admin, apart from the first admin made at setup and
 * a user who changes their own password. Read by an admin only, on the events page, newest first, so an admin sees
 * when each user changed their password; such an event notifies nobody.
 */
export const AdminEvent = z.discriminatedUnion("kind", [
	// `position` in an event of a tag or a group: only in one written while an admin typed the positions. The order
	// writes no event now.
	// `AccessGate.createTag`.
	// The group is null in an event written before there were groups.
	adminEvent(
		"tag.created",
		Tag.pick({ name: true, color: true }).extend({
			groupName: Tag.shape.groupName.default(null),
			position: Tag.shape.position.optional(),
		}),
	),
	// `AccessGate.updateTag`, and `AccessGate.orderTags` for a tag it moves into another group: `name` is the name before the write,
	// then the fields that differ, at least one. A rename also renames the tag on every task and draft that carries it,
	// under this event alone: the tasks get no event and keep their `updatedAt`.
	adminEvent(
		"tag.updated",
		z.object({
			name: stored(TagName),
			renamedTo: stored(TagName).optional(),
			groupName: Change(Tag.shape.groupName).optional(),
			color: Change(Tag.shape.color).optional(),
			position: Change(Tag.shape.position).optional(),
		}),
	),
	// `AccessGate.deleteTag`: the tasks keep the name.
	adminEvent("tag.deleted", z.object({ name: stored(TagName) })),
	// The icon in the events of a group is its name alone, which the library may have dropped since.
	// `AccessGate.createTagGroup`. The rules are off in an event written before there were rules.
	adminEvent(
		"tagGroup.created",
		TagGroup.pick({ name: true, icon: true }).extend({
			position: TagGroup.shape.position.optional(),
			onePerTask: TagGroup.shape.onePerTask.default(false),
			clearOnClose: TagGroup.shape.clearOnClose.default(false),
		}),
	),
	// `AccessGate.updateTagGroup`: `name` is the name before the write, then the fields that differ, at least one. A rename also
	// renames the group in its tags, under this event alone. A changed rule changes no task.
	adminEvent(
		"tagGroup.updated",
		z.object({
			name: stored(TagGroupName),
			renamedTo: stored(TagGroupName).optional(),
			icon: Change(stored(IconName)).optional(),
			position: Change(TagGroup.shape.position).optional(),
			onePerTask: Change(TagGroup.shape.onePerTask).optional(),
			clearOnClose: Change(TagGroup.shape.clearOnClose).optional(),
		}),
	),
	// `AccessGate.deleteTagGroup`: its tags are left with no group, under this event alone.
	adminEvent("tagGroup.deleted", z.object({ name: stored(TagGroupName) })),
	// `AccessGate.createUser`, and the first admin at `AccessGate.setup`, who is the actor of their own creation.
	adminEvent("user.created", z.object({ username: stored(Username), isAdmin: z.boolean() })),
	// `AccessGate.setAdmin`.
	adminEvent("user.updated", z.object({ username: stored(Username), isAdmin: Change(z.boolean()) })),
	// `AccessGate.changePassword` when the actor is the user, `AccessGate.setPassword` otherwise. A fact: no password and no hash.
	adminEvent("user.passwordChanged", z.object({ username: stored(Username) })),
	// `AccessGate.restoreBackup`: the name of the file restored. Written into the restored database right after the swap.
	adminEvent("backup.restored", z.object({ name: stored(BackupName) })),
]);
export type AdminEvent = z.infer<typeof AdminEvent>;

/**
 * One write of the data, immutable, written in the same transaction as the change with the write's time; a write that
 * changes nothing writes no event. `kind` names the subject and the verb in the past, and the shape of `data`;
 * `taskId` is set exactly on the events of a task.
 * - Every change of data writes an event, except these, which write none: the sessions (a login, a logout, an expired
 *   session, the sessions a password change ends); the passwords, of which an event records only the fact of a
 *   change; the unread notifications and their clearing; Web Push, the devices' subscriptions and the server's key
 *   pair; the backup files, made, uploaded, renamed, deleted, or downloaded, a restore apart; the search indexes,
 *   which the database derives from the rows; and the chat messages and the drafts, chat.ts and draft.ts, with the last
 *   draft number given to a user; and the order of the tags in a group and of the groups, which an admin sets by
 *   dragging, many moves for one sorting. A new kind of data is in the events unless added to this list.
 * - So every other row can be rebuilt from the events alone: start from an empty database and apply each event in id
 *   order as its kind's shape says, the users without their passwords and their last draft number, the tags and their groups
 *   without their order. A username rename, which only a script does,
 *   rewrites the rows and not the events, so a rebuild gives the usernames as they were before it. The author and the creation time of a task, a
 *   comment, a tag, a group of tags, or a user are the actor and the time of the event that made it; a tag rename renames the name on
 *   the tasks too. The rows stay the truth for every read; nothing replays the events.
 * - Every task event moves the task's `updatedAt` to its time, so `updatedAt` is the time of the newest one.
 */
export type Event = TaskEvent | AdminEvent;

/**
 * One entry of the activity, the Activity page: a task event with its task as the task is now, the fields a heading
 * needs. The activity is the newest 300 events over the tasks the caller reads, newest first, no paging; a page groups
 * them by task.
 */
export const ActivityEntry = z.object({
	event: TaskEvent,
	task: Task.pick({ id: true, title: true, closedAt: true, tags: true }),
});
export type ActivityEntry = z.infer<typeof ActivityEntry>;
