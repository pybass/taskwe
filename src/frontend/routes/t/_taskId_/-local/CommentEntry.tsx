import { ActionIcon, Box, Text } from "@mantine/core";
import { IconPencil } from "@tabler/icons-react";
import { useLocation } from "@tanstack/react-router";
import type { TaskEvent } from "#shared/event.ts";
import type { Task } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { ChangeSentence } from "@/components/ChangeSentence.tsx";
import { Markdown } from "@/components/Markdown.tsx";
import { Username } from "@/components/Username.tsx";
import { formatShortDate } from "@/utils/format.ts";
import { DoneRemoval, type DoneRemovals, isRemovalPending } from "./DoneRemoval.tsx";
import { bodyVersions, commentVersions, TextHistoryLink } from "./TextHistory.tsx";
import "./comment-entry.css";

type Props = {
	/** A `task.updated` event with a comment; the activity picks these. */
	event: TaskEvent;
	task: Task;
	/** The whole activity: the comment's current text and its history are the chain of its edits. */
	events: TaskEvent[];
	/** Whether the current user is an editor or a manager of the task; with it, their own comment gets a pencil. */
	edits: boolean;
	/** The number of the comment the update form edits now, or null. */
	editingComment: number | null;
	/** The pencil's action: load the comment's number and current text into the update form. */
	onEditComment: (number: number, body: string) => void;
	/** With it, a done that the task still holds gets a trash icon; without, the dones are read-only. */
	removals?: DoneRemovals;
};

/**
 * A comment as a message: the author, then small and dim the date, what else the same write changed, and "edited"
 * with a link to the versions; under the line the text as it is now. The pencil, faint until hovered, loads the text
 * into the update form, which edits it; the line says "editing" meanwhile. The entry is `#c{number}` on the page,
 * tinted while the URL points at it.
 */
export function CommentEntry({ event, task, events, edits, editingComment, onEditComment, removals }: Props) {
	const currentUser = api.cache.useCurrentUser();
	const hash = useLocation({ select: (location) => location.hash });
	if (event.kind !== "task.updated" || event.changes.commentAdded === undefined) return null;
	const { commentAdded, ...rest } = event.changes;
	const hasNote = Object.values(rest).some((value) => value !== undefined);
	const versions = commentVersions(events, commentAdded.number);
	const current = versions[0];
	const editing = editingComment === commentAdded.number;
	return (
		<Box
			id={`c${commentAdded.number}`}
			className="comment-entry"
			data-editable
			data-target={hash === `c${commentAdded.number}` || undefined}
		>
			<Text size="sm">
				<Username username={event.actor} />
				<Text span size="xs" c={isRemovalPending(task, event, removals) ? "orange.8" : "dimmed"}>
					{" "}
					· {formatShortDate(event.createdAt)}
					{hasNote && (
						<>
							{" · "}
							<ChangeSentence
								event={event}
								comment={false}
								link={(_key, text) => (
									<TextHistoryLink
										versions={bodyVersions(events)}
										title="Description history"
										text={text}
										emptyText="No description."
									/>
								)}
							/>
						</>
					)}
					{versions.length > 1 && (
						<>
							{" · "}
							<TextHistoryLink
								versions={versions}
								title="Comment history"
								text={`edited ${versions.length === 2 ? "once" : `${versions.length - 1} times`}`}
								emptyText=""
							/>
						</>
					)}
				</Text>
				{editing && (
					<Text span size="xs" c="orange.8">
						{" "}
						· editing
					</Text>
				)}
				{edits && event.actor === currentUser.username && !editing && current !== undefined && (
					<ActionIcon
						variant="subtle"
						color="gray"
						size="xs"
						ml={4}
						className="comment-entry-pencil"
						onClick={() => onEditComment(commentAdded.number, current.body)}
					>
						<IconPencil size={14} />
					</ActionIcon>
				)}
				<DoneRemoval event={event} task={task} removals={removals} />
			</Text>
			{current !== undefined && (
				<Box mt={4}>
					<Markdown fz="sm">{current.body}</Markdown>
				</Box>
			)}
		</Box>
	);
}
