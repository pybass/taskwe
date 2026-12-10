import { Text } from "@mantine/core";
import { IconCalendar, IconRepeat } from "@tabler/icons-react";
import { formatDueDay, today } from "@/utils/format.ts";

/** The color of an open task's due day against `now`: red when past, orange when today, none otherwise. */
export function dueColor(day: string, now = today()): string | undefined {
	if (day < now) return "red.8";
	return day === now ? "yellow.9" : undefined;
}

/**
 * A small calendar icon, or the repeat icon with `repeats`, then the day at list size in medium weight: the mark of a
 * due date, built like `Username` so the marks match in a sentence. `current` says the day is the due date of an open
 * task: a past day reads "3 days late" and the mark takes `dueColor`. The caller decides, because a past day in an
 * activity sentence is history, not a warning. The mark is plain inline text that never wraps inside, so a comma after
 * it stays on its line.
 */
export function DueDate({ day, repeats = false, current = false }: { day: string; repeats?: boolean; current?: boolean }) {
	const Icon = repeats ? IconRepeat : IconCalendar;
	const color = current ? dueColor(day) : undefined;
	return (
		<Text span inherit fw={500} c={color} style={{ whiteSpace: "nowrap" }}>
			<Icon
				size="1.1em"
				stroke={2}
				style={{
					verticalAlign: "-0.2em",
					marginRight: "0.05em",
					color: color === undefined ? "var(--mantine-color-dimmed)" : undefined,
				}}
			/>
			{formatDueDay(day, current)}
		</Text>
	);
}
