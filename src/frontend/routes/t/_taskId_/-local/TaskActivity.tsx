import { Group, Stack, Text } from "@mantine/core";
import { IconHistory } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { TaskEvent } from "#shared/models/event.ts";
import type { Task } from "#shared/models/task.ts";
import { api } from "@/api/index.ts";
import { ActivityMenu, type Order } from "./ActivityMenu.tsx";
import { ChangeEntry } from "./ChangeEntry.tsx";
import { CommentEntry } from "./CommentEntry.tsx";
import type { DoneRemovals } from "./DoneRemoval.tsx";
import "./task-activity.css";

/** A comment on its own, or the changes between two comments as one run, so they sit close together. */
type Run = { kind: "comment"; event: TaskEvent } | { kind: "changes"; events: TaskEvent[] };

/** Whether the event is a comment: the events with one make the activity's default view; any other is a change. */
function isComment(event: TaskEvent): boolean {
	return event.kind === "task.updated" && event.data.commentAdded !== undefined;
}

function toRuns(events: TaskEvent[]): Run[] {
	const runs: Run[] = [];
	for (const event of events) {
		const last = runs.at(-1);
		if (isComment(event)) runs.push({ kind: "comment", event });
		else if (last?.kind === "changes") last.events.push(event);
		else runs.push({ kind: "changes", events: [event] });
	}
	return runs;
}

type Props = {
	task: Task;
	/** The update form, folded; it takes the top of the activity whatever the order. */
	composer?: ReactNode;
	/** Whether the current user is an editor or a manager of the task. */
	edits: boolean;
	/** With it, a done that the task still holds gets a trash icon; without, the dones are read-only. */
	removals?: DoneRemovals;
	/** The number of the comment the update form edits now, or null. */
	editingComment: number | null;
	/** A comment's pencil: load its number and current text into the update form. */
	onEditComment: (number: number, body: string) => void;
	/** The order is a reading habit the page keeps in the browser; the filter is a view of this task, kept in the URL. */
	order: Order;
	onOrder: (value: Order) => void;
	showChanges: boolean;
	onShowChanges: (value: boolean) => void;
};

/**
 * The task's activity, its events as comments and changes: a comment is a message at the left edge, a change a small
 * dim line indented under it with the history icon, and consecutive changes sit close together as one run. The folded
 * form comes first, then a line that says what the activity shows, with the menu that sorts and filters at its end:
 * both stay at the top with either order, so with the oldest first a new entry appears at the end while it is written
 * at the top. By default only the comments show, whole with what else their write changed, and the menu says how many
 * changes that hides.
 */
export function TaskActivity({
	task,
	composer,
	edits,
	removals,
	editingComment,
	onEditComment,
	order,
	onOrder,
	showChanges,
	onShowChanges,
}: Props) {
	const events = useSuspenseQuery(api.queries.listTaskEvents(task.id)).data;
	const comments = events.filter(isComment);
	const changes = events.length - comments.length;
	const shown = showChanges ? [...events] : comments;
	if (order === "newest") shown.reverse();
	const entryProps = { task, events, removals };
	// What the activity shows, for the line above it: "3 comments, newest first", the changes counted when shown.
	const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
	const counted = comments.length > 0 ? [count(comments.length, "comment")] : [];
	if (showChanges && changes > 0) counted.push(count(changes, "change"));
	return (
		<Stack gap="lg">
			{composer}
			<Group justify="space-between" gap="xs" wrap="nowrap">
				<Text size="xs" c="dimmed">
					{counted.length === 0 ? "No comments yet" : `${counted.join(" and ")}, ${order} first`}
				</Text>
				<ActivityMenu changes={changes} order={order} onOrder={onOrder} showChanges={showChanges} onShowChanges={onShowChanges} />
			</Group>
			{toRuns(shown).map((run) =>
				run.kind === "comment" ? (
					<CommentEntry
						key={run.event.id}
						event={run.event}
						edits={edits}
						editingComment={editingComment}
						onEditComment={onEditComment}
						{...entryProps}
					/>
				) : (
					<Stack key={run.events[0]?.id} gap={4}>
						{run.events.map((event) => (
							<div key={event.id} className="task-activity-change">
								<span className="task-activity-change-icon">
									<IconHistory size="1.1em" />
								</span>
								<ChangeEntry event={event} {...entryProps} />
							</div>
						))}
					</Stack>
				),
			)}
		</Stack>
	);
}
