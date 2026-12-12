import { DndContext, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ActionIcon, CloseButton, Group, Stack, TextInput } from "@mantine/core";
import { IconGripVertical } from "@tabler/icons-react";
import { type ReactNode, useRef, useState } from "react";
import type { TaskPatch } from "#shared/task.ts";

/**
 * One row of a checklist being edited: `id` keeps the row's identity through a drag and while its text is typed; `from`
 * is the item's text on the task, null for a row added in the form.
 */
export type ChecklistDraftItem = { id: number; from: string | null; text: string };

// The id of every row made in this page, so no two rows share one.
let lastRowId = 0;

/** The rows that edit `texts`, the task's items, in their order. */
export function checklistDraft(texts: string[]): ChecklistDraftItem[] {
	return texts.map((text) => ({ id: ++lastRowId, from: text, text }));
}

/** The texts of the rows a new task gets: trimmed, the blank ones dropped. */
export function checklistTexts(draft: ChecklistDraftItem[]): string[] {
	return draft.map((item) => item.text.trim()).filter((text) => text !== "");
}

/**
 * The patch's `checklist` without the ticks, which the editor does not make, that turns `texts`, the task's items, into
 * `draft`, or undefined when nothing differs. An item whose row was removed or emptied is removed; a new row left blank
 * adds nothing. `order` is sent only when the rows stand otherwise than the other changes alone would put them: the
 * kept items in their place, the new ones at the end.
 */
export function checklistChange(
	texts: string[],
	draft: ChecklistDraftItem[],
): Omit<NonNullable<TaskPatch["checklist"]>, "checked" | "unchecked"> | undefined {
	const kept = draft.filter((item) => item.from !== null && item.text.trim() !== "");
	const added = checklistTexts(draft.filter((item) => item.from === null));
	const change = {
		added,
		renamed: kept.flatMap(({ from, text }) => (from === null || from === text.trim() ? [] : [{ from, to: text.trim() }])),
		removed: texts.filter((text) => !kept.some((item) => item.from === text)),
	};
	const inPlace = [
		...texts.flatMap((text) => kept.filter((item) => item.from === text).map((item) => item.text.trim())),
		...added,
	];
	const order = checklistTexts(draft);
	const moved = order.some((text, index) => text !== inPlace[index]);
	return change.added.length > 0 || change.renamed.length > 0 || change.removed.length > 0 || moved
		? { ...change, ...(moved ? { order } : {}) }
		: undefined;
}

/** A row that moves by its grip: only the grip starts a drag, so the text box keeps its clicks and its selection. */
function SortableRow({ id, draggable, children }: { id: number; draggable: boolean; children: (grip: ReactNode) => ReactNode }) {
	const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } = useSortable({
		id,
		disabled: !draggable,
	});
	return (
		<Group
			ref={setNodeRef}
			gap="xs"
			wrap="nowrap"
			// Up and down only: the list is one column.
			style={{
				transform: transform === null ? undefined : `translate3d(0, ${transform.y}px, 0)`,
				transition,
				position: "relative",
				zIndex: isDragging ? 1 : undefined,
			}}
		>
			{children(
				<ActionIcon
					ref={setActivatorNodeRef}
					{...listeners}
					variant="subtle"
					color="gray"
					// No touch scrolling from the grip, so a finger drags the row instead of the page.
					style={{ cursor: "grab", touchAction: "none", visibility: draggable ? undefined : "hidden" }}
				>
					<IconGripVertical size={16} />
				</ActionIcon>,
			)}
		</Group>
	);
}

/**
 * A checklist being edited: one text box per item with a grip to drag it and a remove button, then an empty box that
 * adds an item as soon as something is typed in it. Enter moves to the next box instead of sending the form. A
 * controlled list: nothing is sent until the form is. A removed row leaves `value`: `checklistChange` finds it by
 * comparing with the task.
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
	// The empty box's row keeps its id when typing turns it into an item, so the box keeps the cursor.
	const [blankId, setBlankId] = useState(() => ++lastRowId);
	const sensors = useSensors(useSensor(PointerSensor));
	const rows = [...value, { id: blankId, from: null, text: "" }];
	return (
		<DndContext
			sensors={sensors}
			onDragEnd={({ active, over }) => {
				const from = value.findIndex((row) => row.id === active.id);
				const to = value.findIndex((row) => row.id === over?.id);
				if (from !== -1 && to !== -1 && from !== to) onChange(arrayMove(value, from, to));
			}}
		>
			<SortableContext items={value.map((row) => row.id)} strategy={verticalListSortingStrategy}>
				<Stack gap={6}>
					{rows.map((item, index) => (
						<SortableRow key={item.id} id={item.id} draggable={index < value.length && value.length > 1}>
							{(grip) => (
								<>
									{grip}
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
											if (index === value.length) {
												onChange([...value, { id: blankId, from: null, text }]);
												setBlankId(++lastRowId);
											} else onChange(value.map((row, other) => (other === index ? { ...row, text } : row)));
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
								</>
							)}
						</SortableRow>
					))}
				</Stack>
			</SortableContext>
		</DndContext>
	);
}
