// Reference file: the chat of a user with their AI agent, which aiwe runs, what the browser sends to it, and what the
// agent reads of the tasks.

import { z } from "zod";
import { Day, Id, Timestamp } from "#shared/base.ts";
import { CommentNumber } from "#shared/comment.ts";
import type { TaskCreatedData, TaskUpdatedData } from "#shared/event.ts";
import { SEARCH_TEXT_MAX } from "#shared/search.ts";
import { TagName } from "#shared/tag.ts";
import { type Task, TaskSort } from "#shared/task.ts";

/**
 * Where the answer to a message is. `writing`: the agent works on it, 5 minutes at most. `done`: `answer` holds it.
 * `failed`: `error` says why, as when aiwe is down, the user has no agent there, the user stopped it, or the 5
 * minutes ran out. Nothing is sent again by itself: the user sends the message again.
 */
export const AnswerStatus = z.enum(["writing", "done", "failed"]);
export type AnswerStatus = z.infer<typeof AnswerStatus>;

/** A message of the user to the agent: trimmed, plain text, 4000 characters at most. */
export const ChatText = z.string().trim().min(1).max(4000);

/** One message of the user and the answer of the agent to it. */
export const ChatMessage = z.object({
	id: Id, // the order of the chat
	text: ChatText,
	createdAt: Timestamp,
	status: AnswerStatus,
	answer: z.string().nullable(), // markdown; set exactly when `done`
	error: z.string().nullable(), // in words for the user; set exactly when `failed`
});
export type ChatMessage = z.infer<typeof ChatMessage>;

/**
 * The chat page of a user, the only one who sees it: the newest messages, oldest first. The server keeps only the
 * newest 50 messages of a user; older ones go without notice. The drafts the agent writes are apart, draft.ts.
 */
export const Chat = z.object({ messages: z.array(ChatMessage) });
export type Chat = z.infer<typeof Chat>;

/**
 * An IANA name of a time zone, such as `Europe/Berlin`. A name the server does not know becomes `UTC`: the chat works, and
 * a day in an answer may then be off by one.
 */
export const TimeZone = z.string().transform((timeZone) => {
	try {
		new Intl.DateTimeFormat("en", { timeZone });
		return timeZone;
	} catch {
		return "UTC"; // the one way to ask Intl whether it knows a name is to try it
	}
});

/**
 * The send body. `today` is the user's day, so the agent understands "tomorrow" and "on Saturday": the server never
 * computes a day. `timeZone` is that of the browser: the agent reads every time of a task in it, so a day in an answer
 * is the day the task page shows.
 */
export const NewChatMessage = z.object({ text: ChatText, today: Day, timeZone: TimeZone });
export type NewChatMessage = z.infer<typeof NewChatMessage>;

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
	tags: z.array(TagName).default([]), // only the tasks that carry every one of these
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
	tags: z.array(TagName).default([]), // only the tasks that carry every one of these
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
