import { Anchor, CloseButton, Group, type MantineSize, NumberInput, Stack, Text } from "@mantine/core";
import { useState } from "react";
import { RepeatDays } from "#shared/models/task.ts";
import { DayInput } from "@/components/ui/DayInput.tsx";
import { addDays, today } from "@/utils/format.ts";

/**
 * A due date being edited: the day, `invalidDay` when the field holds text that is not a day, so the null must not be
 * sent, and the repeat days as the input holds them, or null when the task does not repeat.
 */
export type DueDateValue = { dueDate: string | null; invalidDay: boolean; repeatDays: number | string | null };

type FieldsProps = {
	value: DueDateValue;
	onChange: (value: DueDateValue) => void;
	size?: MantineSize;
	autoFocus?: boolean;
};

/** The day with its repeat, folded away behind "Repeat…" since most tasks never repeat. */
export function DueDateFields({ value, onChange, size, autoFocus }: FieldsProps) {
	// The day the repeat days filled in, so a change of the days moves it; a day the user typed stays.
	const [suggestedDay, setSuggestedDay] = useState<string | null>(null);
	const changeDays = (repeatDays: number | string) => {
		const days = RepeatDays.safeParse(repeatDays);
		if (days.success && (value.dueDate === null || value.dueDate === suggestedDay)) {
			const day = addDays(today(), days.data);
			setSuggestedDay(day);
			onChange({ dueDate: day, invalidDay: false, repeatDays });
		} else onChange({ ...value, repeatDays });
	};
	return (
		<Stack gap="xs">
			<DayInput
				size={size}
				value={value.dueDate}
				onChange={(dueDate, invalidDay) => onChange({ ...value, dueDate, invalidDay })}
				autoFocus={autoFocus}
			/>
			{value.repeatDays === null ? (
				<Anchor
					component="button"
					type="button"
					size={size}
					c="dimmed"
					style={{ alignSelf: "flex-start" }}
					onClick={() => changeDays(30)}
				>
					Repeat…
				</Anchor>
			) : (
				<Group gap="xs" wrap="nowrap">
					<Text size={size}>Every</Text>
					<NumberInput size={size} min={1} w={80} value={value.repeatDays} onChange={changeDays} autoFocus />
					<Text size={size}>days</Text>
					<CloseButton size={size} onClick={() => onChange({ ...value, repeatDays: null })} />
				</Group>
			)}
		</Stack>
	);
}
