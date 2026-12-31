import { Text } from "@mantine/core";
import type { TaskEvent } from "#shared/models/event.ts";
import type { Task } from "#shared/models/task.ts";
import { ChangeSentence } from "@/components/event/ChangeSentence.tsx";
import { Username } from "@/components/user/Username.tsx";
import { formatShortDate } from "@/utils/format.ts";
import { DoneRemoval, type DoneRemovals, isRemovalPending } from "./DoneRemoval.tsx";
import { bodyVersions, commentVersions, TextHistoryLink } from "./TextHistory.tsx";

type Props = {
	/** An event without a comment, a change; the activity picks these. */
	event: TaskEvent;
	task: Task;
	/** The whole activity: an edit's words open the versions of the text it changed. */
	events: TaskEvent[];
	/** With it, a done that the task still holds gets a trash icon; without, the dones are read-only. */
	removals?: DoneRemovals;
};

/** A change as a log line: dim, the actor, what changed, and the date, at the size of the line around it; orange while its done is marked for removal. */
export function ChangeEntry({ event, task, events, removals }: Props) {
	const editedComment = event.kind === "task.updated" ? event.data.commentEdited : undefined;
	return (
		<Text inherit c={isRemovalPending(task, event, removals) ? "orange.8" : "dimmed"}>
			<Username username={event.actor} />{" "}
			<ChangeSentence
				event={event}
				link={(key, text) =>
					key === "body" ? (
						<TextHistoryLink versions={bodyVersions(events)} title="Description history" text={text} />
					) : (
						<TextHistoryLink
							versions={editedComment === undefined ? [] : commentVersions(events, editedComment.number)}
							title="Comment history"
							text={text}
						/>
					)
				}
			/>{" "}
			· {formatShortDate(event.createdAt)}
			<DoneRemoval event={event} task={task} removals={removals} />
		</Text>
	);
}
