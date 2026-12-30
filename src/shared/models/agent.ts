// Reference file: what the agent of the chat reads of the tasks of its user, and what it writes of a draft.

import { z } from "zod";
import { Day, Id, stored } from "#shared/base.ts";
import { CommentNumber } from "#shared/models/comment.ts";
import { DraftFields } from "#shared/models/draft.ts";
import type { TaskCreatedData, TaskUpdatedData } from "#shared/models/event.ts";
import { SEARCH_TEXT_MAX } from "#shared/models/search.ts";
import { TagName } from "#shared/models/tag.ts";
import { type Task, TaskSort } from "#shared/models/task.ts";
import { Username } from "#shared/models/user.ts";

// What the agent reads of the tasks, only those its user is a member of. A time is a `LocalTime`. An answer to the
// agent should be small, since the CLI that runs the agent may cut a long one: a list has short rows and short pages, and
// the comments and the history come in parts, the newest first.

/** Tasks per page of a list or a search of the agent. */
export const AGENT_PAGE_SIZE = 20;

/** A time in the time zone of the user, "2026-12-10 23:15". */
export type LocalTime = string;

/** The tasks the agent lists: every filter given must match. */
export const AgentTaskListQuery = z.object({
	status: z.enum(["open", "closed"]).default("open"),
	assignee: z.string().optional(), // a username, or `none` for unassigned
	author: z.string().optional(), // a username
	tags: z.array(stored(TagName)).default([]), // only the tasks that carry every one of these
	dueFrom: Day.optional(), // only the tasks due on this day or later
	dueTo: Day.optional(), // only the tasks due on this day or earlier, the late ones included
	sort: TaskSort.default("updated"),
	order: z.enum(["asc", "desc"]).optional(), // absent means `defaultTaskOrder(sort)`
	page: z.int().min(1).default(1), // AGENT_PAGE_SIZE tasks each
});
export type AgentTaskListQuery = z.infer<typeof AgentTaskListQuery>;

/** The text search of the agent; `words` is the `q` of `SearchQuery` in search.ts, which has the rules of a match. */
export const AgentTaskSearch = z.object({
	words: z.string().trim().min(1).max(SEARCH_TEXT_MAX),
	status: z.enum(["all", "open", "closed"]).default("all"),
	tags: z.array(stored(TagName)).default([]), // only the tasks that carry every one of these
	page: z.int().min(1).default(1), // AGENT_PAGE_SIZE results each
});
export type AgentTaskSearch = z.infer<typeof AgentTaskSearch>;

/** One task to read; `commentsBefore` asks for the comments older than that number. */
export const AgentTaskQuery = z.object({ taskId: Id, commentsBefore: CommentNumber.optional() });
export type AgentTaskQuery = z.infer<typeof AgentTaskQuery>;

/** The history of one task; `eventsBefore` asks for the entries older than that event. */
export const AgentHistoryQuery = z.object({ taskId: Id, eventsBefore: Id.optional() });
export type AgentHistoryQuery = z.infer<typeof AgentHistoryQuery>;

/** One done of a repeating task: when the work was done, and who pressed Done. */
export type AgentDone = { eventId: number; doneAt: LocalTime; actor: string };

/** A task in a list: enough to choose the tasks to read in full. */
export type AgentTaskRow = Pick<Task, "title" | "dueDate" | "assignee" | "tags" | "repeatDays" | "commentCount"> & {
	taskId: number;
	closedAt: LocalTime | null; // null means open
	updatedAt: LocalTime;
	lastDone: AgentDone | null; // null: never done, or the task does not repeat
	checklist: string | null; // "2 of 3 checked"; null without a checklist
};

/** One page of a list or a search, and how many open and closed tasks match on all pages. */
export type AgentTaskPage<Row = AgentTaskRow> = { tasks: Row[]; open: number; closed: number };

/** A result of a search: where the words were found, with an excerpt of that text, see `SearchFound` in search.ts. */
export type AgentSearchResult = AgentTaskRow & {
	found: { in: "title" } | { in: "body"; excerpt: string } | { in: "comment"; number: number; author: string; excerpt: string };
};

/** A comment with its current text; `editedAt` is the last edit, null without one. */
export type AgentComment = { number: number; author: string; createdAt: LocalTime; editedAt: LocalTime | null; body: string };

/** One task as it is now, with its comments. */
export type AgentTask = Pick<
	Task,
	"title" | "body" | "dueDate" | "assignee" | "author" | "members" | "tags" | "repeatDays" | "checklist"
> & {
	taskId: number;
	closedAt: LocalTime | null; // null means open
	createdAt: LocalTime;
	updatedAt: LocalTime;
	repeatDones: AgentDone[]; // the latest 20, latest first; the history has all
	doneCount: number; // all of them
	comments: AgentComment[]; // oldest first; the newest of those asked for
	olderComments: number; // how many older ones were left out, read with `commentsBefore`
};

/**
 * One event of a task, `TaskEvent` in event.ts, without a text the agent has elsewhere: a text shows as it was before
 * each change, and the text after it is the one before the next change, or the current one. A comment added shows as
 * its number.
 */
export type AgentHistoryEntry = {
	eventId: number;
	actor: string;
	createdAt: LocalTime;
	created?: Omit<z.infer<typeof TaskCreatedData>, "body">; // the event that made the task
	changed?: Omit<
		z.infer<typeof TaskUpdatedData>,
		"closedAt" | "body" | "repeatDonesRemoved" | "repeatDoneRecorded" | "repeatDoneAt" | "commentAdded" | "commentEdited"
	> & {
		closed?: boolean; // true: closed, false: reopened
		bodyBefore?: string;
		doneAt?: LocalTime; // a Done was pressed, for the work done then
		donesRemoved?: AgentDone[];
		commentAdded?: number;
		commentEdited?: { number: number; bodyBefore: string };
	};
};

/** A part of the history of a task, oldest first; `olderEntries` were left out, read with `eventsBefore`. */
export type AgentHistory = { entries: AgentHistoryEntry[]; olderEntries: number };

/**
 * What the agent of the chat gives for a new draft: `DraftFields`, but a missing `assignee` is the draft's author, as
 * the new task form starts, and null is nobody.
 */
export const AgentNewDraft = DraftFields.extend({ assignee: stored(Username).nullable().optional() });
export type AgentNewDraft = z.infer<typeof AgentNewDraft>;

/**
 * What the agent of the chat changes in a draft: a field left out stays as the draft has it, and null, or an empty
 * text or list, clears it. A list replaces the whole list. Each given field is checked as in `DraftFields`.
 */
export const AgentDraftPatch = z.object({
	// Not `DraftFields.partial()`: that keeps the defaults, so a missing field would reset.
	title: DraftFields.shape.title.optional(),
	body: DraftFields.shape.body.unwrap().optional(),
	dueDate: DraftFields.shape.dueDate.unwrap().optional(),
	assignee: DraftFields.shape.assignee.unwrap().optional(),
	members: DraftFields.shape.members.unwrap().optional(),
	tags: DraftFields.shape.tags.unwrap().optional(),
	repeatDays: DraftFields.shape.repeatDays.unwrap().optional(),
	checklist: DraftFields.shape.checklist.unwrap().optional(),
});
export type AgentDraftPatch = z.infer<typeof AgentDraftPatch>;
