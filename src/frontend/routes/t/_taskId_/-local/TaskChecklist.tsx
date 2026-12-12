import { Checkbox, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import type { ChecklistItem, Task } from "#shared/task.ts";
import { api } from "@/api/index.ts";

/**
 * One item with its tick. A click by an editor saves at once, and the box shows the new state while the write and the
 * refetch run; an error puts it back and shows a toast. For a viewer the box does not change.
 */
function ChecklistRow({ taskId, item, edits }: { taskId: number; item: ChecklistItem; edits: boolean }) {
	const mutation = api.mutations.useSetChecklistItemChecked(taskId);
	const checked = mutation.isPending ? mutation.variables.checked : item.checked;
	return (
		<Checkbox
			size="sm"
			radius="xl"
			label={item.text}
			checked={checked}
			readOnly={!edits}
			onChange={(event) => {
				if (!edits || mutation.isPending) return;
				mutation.mutate(
					{ text: item.text, checked: event.currentTarget.checked },
					{ onError: (error) => notifications.show({ message: error.message, color: "red" }) },
				);
			}}
			c={checked ? "dimmed" : undefined}
			td={checked ? "line-through" : undefined}
		/>
	);
}

/** The task's checklist under its body: the progress, "2 of 3 checked", then the items in order; nothing when empty. */
export function TaskChecklist({ task, edits }: { task: Task; edits: boolean }) {
	if (task.checklist.length === 0) return null;
	const checked = task.checklist.filter((item) => item.checked).length;
	return (
		<Stack gap="xs">
			<Text size="xs" c="dimmed">
				Checklist · {checked} of {task.checklist.length} checked
			</Text>
			{task.checklist.map((item) => (
				<ChecklistRow key={item.text} taskId={task.id} item={item} edits={edits} />
			))}
		</Stack>
	);
}
