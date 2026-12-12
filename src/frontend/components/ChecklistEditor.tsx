import { CloseButton, Group, Stack, TextInput } from "@mantine/core";
import { useRef } from "react";
import type { TaskPatch } from "#shared/task.ts";

/** One row of a checklist being edited: `from` is the item's text on the task, null for a row added in the form. */
export type ChecklistDraftItem = { from: string | null; text: string };

/** The texts of the rows a new task gets: trimmed, the blank ones dropped. */
export function checklistTexts(draft: ChecklistDraftItem[]): string[] {
	return draft.map((item) => item.text.trim()).filter((text) => text !== "");
}

/**
 * The patch's `checklist` that turns `texts`, the task's items, into `draft`, or undefined when nothing differs. An item
 * whose row was removed or emptied is removed; a new row left blank adds nothing.
 */
export function checklistChange(texts: string[], draft: ChecklistDraftItem[]): TaskPatch["checklist"] {
	const kept = draft.filter((item) => item.from !== null && item.text.trim() !== "");
	const change = {
		added: checklistTexts(draft.filter((item) => item.from === null)),
		edited: kept.flatMap(({ from, text }) => (from === null || from === text.trim() ? [] : [{ from, to: text.trim() }])),
		removed: texts.filter((text) => !kept.some((item) => item.from === text)),
	};
	return change.added.length > 0 || change.edited.length > 0 || change.removed.length > 0 ? change : undefined;
}

/**
 * A checklist being edited: one text box per item with a remove button, then an empty box that adds an item as soon as
 * something is typed in it. Enter moves to the next box instead of sending the form. A controlled list: nothing is sent
 * until the form is. A removed row leaves `value`: `checklistChange` finds it by comparing with the task.
 */
export function ChecklistEditor({
	value,
	onChange,
	size = "sm",
}: {
	value: ChecklistDraftItem[];
	onChange: (items: ChecklistDraftItem[]) => void;
	size?: "xs" | "sm";
}) {
	const boxes = useRef<(HTMLInputElement | null)[]>([]);
	const rows = [...value, { from: null, text: "" }];
	return (
		<Stack gap={6}>
			{rows.map((item, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a row has no other identity while its text is typed, and the boxes are controlled
				<Group key={index} gap="sm" wrap="nowrap">
					<TextInput
						ref={(element) => {
							boxes.current[index] = element;
						}}
						size={size}
						flex={1}
						autoComplete="off"
						placeholder={index === value.length ? "Add an item" : undefined}
						value={item.text}
						onChange={(event) => {
							const text = event.currentTarget.value;
							onChange(
								index === value.length
									? [...value, { from: null, text }]
									: value.map((row, other) => (other === index ? { ...row, text } : row)),
							);
						}}
						onKeyDown={(event) => {
							if (event.key !== "Enter") return;
							event.preventDefault();
							boxes.current[index + 1]?.focus();
						}}
					/>
					<CloseButton
						size={size}
						onClick={() => onChange(value.filter((_, other) => other !== index))}
						style={{ visibility: index === value.length ? "hidden" : undefined }}
					/>
				</Group>
			))}
		</Stack>
	);
}
