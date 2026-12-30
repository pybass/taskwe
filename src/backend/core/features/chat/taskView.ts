// The tasks as the agent of the chat reads them, made from the answers of the other services: the types and their rules
// are in models/agent.ts.

import type {
	AgentComment,
	AgentDone,
	AgentHistory,
	AgentHistoryEntry,
	AgentHistoryQuery,
	AgentSearchResult,
	AgentTask,
	AgentTaskQuery,
	AgentTaskRow,
	LocalTime,
} from "#shared/models/agent.ts";
import type { TaskEvent } from "#shared/models/event.ts";
import type { SearchResult } from "#shared/models/search.ts";
import type { RepeatDone, Task } from "#shared/models/task.ts";

/** How much JSON one answer should take, in characters: the CLI that runs the agent may cut a longer one. */
const ANSWER_CHARS = 20_000;

/** The newest of `items`, given and returned oldest first, that fit in `maxChars` of JSON, at least one; and how many did not. */
function newestPart<T>(items: T[], maxChars: number): { part: T[]; older: number } {
	let start = items.length;
	let chars = 0;
	while (start > 0) {
		chars += JSON.stringify(items[start - 1]).length;
		if (chars > maxChars && start < items.length) break;
		start--;
	}
	return { part: items.slice(start), older: start };
}

/** Shapes the tasks for the agent of one user, with every time in the time zone of that user. */
export class TaskView {
	private readonly format: Intl.DateTimeFormat;

	constructor(timeZone: string) {
		// Swedish writes a time as "2026-12-10 23:15".
		this.format = new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" });
	}

	/** A UTC timestamp as the user's clock showed it, to the minute. */
	private localTime(timestamp: string): LocalTime {
		return this.format.format(new Date(timestamp));
	}

	/** A done with its local time; the event id tells apart two dones of one person at one time. */
	private done({ eventId, doneAt, actor }: RepeatDone): AgentDone {
		return { eventId, doneAt: this.localTime(doneAt), actor };
	}

	/** A task as a row of a list. */
	row(task: Task): AgentTaskRow {
		const [lastDone] = task.repeatDones;
		return {
			taskId: task.id,
			title: task.title,
			closedAt: task.closedAt === null ? null : this.localTime(task.closedAt),
			dueDate: task.dueDate,
			assignee: task.assignee,
			tags: task.tags,
			updatedAt: this.localTime(task.updatedAt),
			repeatDays: task.repeatDays,
			lastDone: lastDone === undefined ? null : this.done(lastDone),
			checklist:
				task.checklist.length === 0
					? null
					: `${task.checklist.filter((item) => item.checked).length} of ${task.checklist.length} checked`,
			commentCount: task.commentCount,
		};
	}

	/** A result of a search as a row, with the excerpt as plain text. */
	searchResult({ task, found }: SearchResult): AgentSearchResult {
		if (found.in === "title") return { ...this.row(task), found };
		const { snippet, ...place } = found;
		return { ...this.row(task), found: { ...place, excerpt: snippet.map((part) => part.text).join("") } };
	}

	/** One task with the comments `query` asks for, which are read from `events`, all events of the task, oldest first. */
	task(task: Task, events: TaskEvent[], query: AgentTaskQuery): AgentTask {
		const comments = new Map<number, AgentComment>();
		for (const { kind, data, actor, createdAt } of events) {
			if (kind !== "task.updated") continue;
			const { commentAdded, commentEdited } = data;
			if (commentAdded !== undefined) {
				comments.set(commentAdded.number, {
					number: commentAdded.number,
					author: actor,
					createdAt: this.localTime(createdAt),
					editedAt: null,
					body: commentAdded.body,
				});
			}
			const edited = commentEdited === undefined ? undefined : comments.get(commentEdited.number);
			if (commentEdited !== undefined && edited !== undefined) {
				edited.body = commentEdited.body.to;
				edited.editedAt = this.localTime(createdAt);
			}
		}
		const { commentsBefore = Number.POSITIVE_INFINITY } = query;
		const fields = {
			taskId: task.id,
			title: task.title,
			body: task.body,
			closedAt: task.closedAt === null ? null : this.localTime(task.closedAt),
			dueDate: task.dueDate,
			assignee: task.assignee,
			author: task.author,
			createdAt: this.localTime(task.createdAt),
			updatedAt: this.localTime(task.updatedAt),
			members: task.members,
			tags: task.tags,
			repeatDays: task.repeatDays,
			repeatDones: task.repeatDones.slice(0, 20).map((done) => this.done(done)),
			doneCount: task.repeatDones.length,
			checklist: task.checklist,
		};
		const { part, older } = newestPart(
			[...comments.values()].filter((comment) => comment.number < commentsBefore),
			ANSWER_CHARS - JSON.stringify(fields).length,
		);
		return { ...fields, comments: part, olderComments: older };
	}

	/** The part of the history that `query` asks for, from `events`, all events of the task, oldest first. */
	history(events: TaskEvent[], query: AgentHistoryQuery): AgentHistory {
		const { eventsBefore = Number.POSITIVE_INFINITY } = query;
		const { part, older } = newestPart(
			events.filter((event) => event.id < eventsBefore).map((event) => this.historyEntry(event)),
			ANSWER_CHARS,
		);
		return { entries: part, olderEntries: older };
	}

	/**
	 * An event without the texts the agent has elsewhere, by the rule of `AgentHistoryEntry`. A done with no time of its own
	 * was done at the time of the event.
	 */
	private historyEntry(event: TaskEvent): AgentHistoryEntry {
		const entry = { eventId: event.id, actor: event.actor, createdAt: this.localTime(event.createdAt) };
		if (event.kind === "task.created") {
			const { body: _, ...created } = event.data;
			return { ...entry, created };
		}
		const { closedAt, body, repeatDonesRemoved, repeatDoneRecorded, repeatDoneAt, commentAdded, commentEdited, ...rest } =
			event.data;
		return {
			...entry,
			changed: {
				...rest,
				...(closedAt === undefined ? {} : { closed: closedAt.to !== null }),
				...(body === undefined ? {} : { bodyBefore: body.from }),
				...(repeatDoneRecorded === undefined ? {} : { doneAt: this.localTime(repeatDoneAt ?? event.createdAt) }),
				...(repeatDonesRemoved === undefined ? {} : { donesRemoved: repeatDonesRemoved.map((done) => this.done(done)) }),
				...(commentAdded === undefined ? {} : { commentAdded: commentAdded.number }),
				...(commentEdited === undefined
					? {}
					: { commentEdited: { number: commentEdited.number, bodyBefore: commentEdited.body.from } }),
			},
		};
	}
}
