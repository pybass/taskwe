// Reference file: the events of a task, one per write, each carrying the changes of that write as one object.

import { z } from "zod";
import { Day, Id, ItemNumber, Timestamp, Username } from "#shared/base.ts";
import { CommentBody } from "#shared/comment.ts";
import { TagName } from "#shared/tag.ts";
import { ChecklistItemText, RepeatDays, RepeatDone, Task, TaskBody, TaskMember, TaskTitle } from "#shared/task.ts";

/** The value before and after, in full, null included: the events are the edit history. */
const Change = <T extends z.ZodType>(value: T) => z.object({ from: value, to: value });

/**
 * What one write changed on a task, named by the `Api` method that wrote it, `action`, with one shape per action, so
 * an event reads like a diff of the task. A key named like a task field holds that field's change, from and to; a
 * past-participle key holds something that happened. Tags are names, a snapshot: a page looks the name up in the tag
 * list of the moment for a color, and a renamed or deleted tag shows as plain text.
 * - Every change of a task, its members, its tags, its dones, its checklist, or its comments writes an event, so the
 *   rows of `tasks`, `task_members`, `task_tags`, `task_dones`, `task_checklist_items`, and `task_comments` can be
 *   rebuilt from the events alone: start from `created`, then apply each event's keys in id order as its action's shape
 *   says. The author and the creation time of a task or a comment are the actor and the time of the event that made
 *   it.
 * - Every event moves the task's `updatedAt` to its time, so `updatedAt` is the time of the newest event.
 * - A tag rename or delete is a change of the tag, not of the task: it writes no event and keeps `updatedAt`. So the
 *   rebuild gives the tag names as they were written, and `task_tags` alone knows the names of today.
 * The rows stay the truth for every read; nothing replays the events.
 */
export const TaskChanges = z.discriminatedUnion("action", [
	// `Api.createTask`: the task as written, the author among the members.
	z.object({
		action: z.literal("created"),
		title: TaskTitle,
		body: TaskBody,
		assignee: Username.nullable(),
		members: z.array(TaskMember),
		tags: z.array(TagName),
		dueDate: Day.nullable(),
		repeatDays: RepeatDays.nullable(),
		// The items' texts in order, all unchecked; absent on a task created before checklists.
		checklist: z.array(ChecklistItemText).optional(),
	}),
	// `Api.updateTask`: the keys of the parts of the patch that differ from the task, then the done and the comment
	// when the patch has them. At least one key besides `action`: a patch that changes nothing is rejected before the
	// write. A done writes `dueDate` only when the day differs; the event's id is the done's `eventId` in `repeatDones`.
	// A member list that clears the assignee writes `assignee` too.
	z.object({
		action: z.literal("updated"),
		closedAt: Change(Timestamp.nullable()).optional(), // `to` set: closed; null: reopened, `from` says when it was closed
		title: Change(TaskTitle).optional(),
		body: Change(TaskBody).optional(),
		assignee: Change(Username.nullable()).optional(),
		members: Change(z.array(TaskMember)).optional(), // the whole lists, sorted by username
		dueDate: Change(Day.nullable()).optional(),
		tags: z.object({ added: z.array(TagName), removed: z.array(TagName) }).optional(), // not both empty
		repeatDays: Change(RepeatDays.nullable()).optional(), // null drops the dones too; their events stay
		// The items as the write changed them, not all empty: ticked and unticked, then removed, then renamed in place,
		// then added at the end, then put in `order` when the write moved any. The ticks and the renames name each item
		// by its text before the write, so two items may swap names and a renamed item keeps its tick.
		checklist: z
			.object({
				added: z.array(ChecklistItemText),
				edited: z.array(Change(ChecklistItemText)),
				removed: z.array(ChecklistItemText),
				order: z.array(ChecklistItemText).optional(), // every item's text after the write, in the new order
				checked: z.array(ChecklistItemText).optional(), // absent when the write ticked none
				unchecked: z.array(ChecklistItemText).optional(), // absent when the write unticked none
			})
			.optional(),
		repeatDoneRecorded: z.literal(true).optional(), // the done is the event: its id, actor, and time
		commentAdded: z.object({ number: ItemNumber, body: CommentBody }).optional(), // the comment's number and the text as written
	}),
	// `Api.removeRepeatDone`: the done as it was.
	z.object({ action: z.literal("repeatDoneRemoved"), done: RepeatDone }),
	// `Api.updateComment`: the comment's number within the task.
	z.object({ action: z.literal("commentUpdated"), number: ItemNumber, body: Change(CommentBody) }),
]);
export type TaskChanges = z.infer<typeof TaskChanges>;

/**
 * One write of a task, immutable, written in the same transaction as the change with the write's time; a write that
 * changes nothing writes no event. Read by a member of the task, oldest first by id, no paging. The record of a task
 * is its row plus its events. A comment is shown only through its events: its text as written in `commentAdded`,
 * the current one in the last `commentUpdated` with its number.
 */
export const TaskEvent = z.object({
	id: Id, // one order over every task, and the key of the done it recorded
	taskId: Id,
	actor: Username,
	changes: TaskChanges,
	createdAt: Timestamp, // the write's time; the clock may step back, so the order is the id
});
export type TaskEvent = z.infer<typeof TaskEvent>;

/**
 * One entry of the activity, the Activity page: an event with its task as the task is now, the fields a
 * heading needs. The activity is the newest 300 events over the tasks the caller reads, newest first, no paging; a
 * page groups them by task.
 */
export const ActivityEntry = z.object({
	event: TaskEvent,
	task: Task.pick({ id: true, title: true, closedAt: true, tags: true }),
});
export type ActivityEntry = z.infer<typeof ActivityEntry>;
