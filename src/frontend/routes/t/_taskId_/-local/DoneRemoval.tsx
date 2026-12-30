import { ActionIcon, Text } from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";
import type { TaskEvent } from "#shared/models/event.ts";
import type { Task } from "#shared/models/task.ts";

/**
 * The dones the user marked for removal on the task page and has not sent yet, by the id of the event that recorded
 * each: a draft of the update form, which sends it with its other rows as one patch.
 */
export type DoneRemovals = { removed: number[]; onRemoved: (eventIds: number[]) => void };

/** The marked dones the task still holds, in its order, newest first: what an update sends. One another user removed meanwhile drops out. */
export function pendingRemovals(task: Task, removed: number[]): Task["repeatDones"] {
	return task.repeatDones.filter((done) => removed.includes(done.eventId));
}

/** Whether the event's done is marked for removal and still held by the task: its line shows in orange. */
export function isRemovalPending(task: Task, event: TaskEvent, removals: DoneRemovals | undefined): boolean {
	return removals !== undefined && pendingRemovals(task, removals.removed).some((done) => done.eventId === event.id);
}

/**
 * On the line of a done the task still holds: a trash icon that marks it for removal in the update form's draft, and
 * "not saved" once marked; the form's row takes it back. Nothing on any other line, or without `removals`, which only
 * an editor of an open task gets.
 */
export function DoneRemoval({ event, task, removals }: { event: TaskEvent; task: Task; removals?: DoneRemovals }) {
	if (removals === undefined || !task.repeatDones.some((done) => done.eventId === event.id)) return null;
	if (isRemovalPending(task, event, removals)) {
		return (
			<Text span size="xs" c="orange.8">
				{" "}
				· not saved
			</Text>
		);
	}
	return (
		<ActionIcon
			variant="subtle"
			color="red"
			size="xs"
			ml={4}
			title="Remove this done"
			onClick={() => removals.onRemoved([...removals.removed, event.id])}
		>
			<IconTrash size={14} />
		</ActionIcon>
	);
}
