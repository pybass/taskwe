import { Checkbox, Group, Stack, Text } from "@mantine/core";
import type { ChecklistItem, Task } from "#shared/models/task.ts";

/**
 * The ticks the user clicked on the task page and has not sent yet: an item's text and the state the user wants. A
 * draft of the update form, which sends it with its other rows as one patch. A map, not an object: an item may be named
 * `constructor`, which every object already has.
 */
export type ChecklistTicks = ReadonlyMap<string, boolean>;

/**
 * The items whose wanted state in `ticks` differs from the task's, in the list's order, each with that state: what an
 * update sends. A tick another user already made, or one on an item the task no longer has, drops out.
 */
export function pendingTicks(task: Task, ticks: ChecklistTicks): ChecklistItem[] {
	return task.checklist.flatMap((item) => {
		const wanted = ticks.get(item.text);
		return wanted === undefined || wanted === item.checked ? [] : [{ text: item.text, checked: wanted }];
	});
}

/**
 * One item with its tick. A click by an editor changes the draft only, and the item shows in orange, "not saved", until
 * the update form sends it; a click back to the saved state drops it from the draft. For a viewer the box does not
 * change.
 */
function ChecklistRow({ item, wanted, onTick }: { item: ChecklistItem; wanted?: boolean; onTick?: (checked: boolean) => void }) {
	const checked = wanted ?? item.checked;
	const pending = checked !== item.checked;
	return (
		<Group gap="xs" wrap="nowrap">
			<Checkbox
				size="sm"
				radius="xl"
				label={item.text}
				checked={checked}
				readOnly={onTick === undefined}
				onChange={(event) => onTick?.(event.currentTarget.checked)}
				color={pending ? "orange" : undefined}
				variant={pending ? "light" : undefined}
				styles={pending ? { input: { borderColor: "var(--mantine-color-orange-6)" } } : undefined}
				c={checked && !pending ? "dimmed" : undefined}
				td={checked ? "line-through" : undefined}
			/>
			{pending && (
				<Text size="xs" c="orange.8" style={{ flexShrink: 0 }}>
					not saved
				</Text>
			)}
		</Group>
	);
}

/**
 * The task's checklist under its body: the progress, "2 of 3 checked" with the draft's ticks counted, then the items in
 * order; nothing when empty. `onTicks` is for an editor: without it the boxes do not change.
 */
export function TaskChecklist({
	task,
	ticks,
	onTicks,
}: {
	task: Task;
	ticks: ChecklistTicks;
	onTicks?: (ticks: ChecklistTicks) => void;
}) {
	if (task.checklist.length === 0) return null;
	const checked = task.checklist.filter((item) => ticks.get(item.text) ?? item.checked).length;
	const unsaved = pendingTicks(task, ticks).length;
	return (
		<Stack gap="xs">
			<Text size="xs" c="dimmed">
				Checklist · {checked} of {task.checklist.length} checked
				{unsaved > 0 && (
					<Text span inherit c="orange.8">
						{" "}
						· {unsaved} not saved
					</Text>
				)}
			</Text>
			{task.checklist.map((item) => (
				<ChecklistRow
					key={item.text}
					item={item}
					wanted={ticks.get(item.text)}
					onTick={
						onTicks === undefined
							? undefined
							: (value) => {
									const next = new Map(ticks);
									if (value === item.checked) next.delete(item.text);
									else next.set(item.text, value);
									onTicks(next);
								}
					}
				/>
			))}
		</Stack>
	);
}
