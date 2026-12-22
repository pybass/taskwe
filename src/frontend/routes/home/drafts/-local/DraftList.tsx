import { Group, Paper, Stack, Text } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import type { Draft } from "#shared/draft.ts";
import { TagMarks } from "@/components/TagMarks.tsx";
import { Username } from "@/components/Username.tsx";
import { formatDueDay, formatRepeat } from "@/utils/format.ts";

/** The due date with its repeat and the number of checklist items, "Due Sat 12 · 3 items"; empty when the draft has none. */
function draftDetails(draft: Draft): string {
	return [
		draft.dueDate === null ? null : `Due ${formatDueDay(draft.dueDate)}`,
		draft.repeatDays === null ? null : formatRepeat(draft.repeatDays),
		draft.checklist.length === 0 ? null : draft.checklist.length === 1 ? "1 item" : `${draft.checklist.length} items`,
	]
		.filter((part) => part !== null)
		.join(" · ");
}

/**
 * The user's drafts in the order given, each a link to the new task form filled from it: its number in grey and the
 * title, then a line of the due date with its repeat, the number of checklist items, the assignee, and the tags.
 */
export function DraftList({ drafts }: { drafts: Draft[] }) {
	return (
		<Stack gap="xs" maw={760}>
			{drafts.map((draft) => {
				const details = draftDetails(draft);
				return (
					<Paper
						key={draft.number}
						withBorder
						radius="md"
						p="sm"
						c="inherit"
						renderRoot={(props) => <Link to="/t/new" search={{ draft: draft.number }} {...props} />}
					>
						<Text fw={500}>
							<Text span size="sm" fw={400} c="dimmed" mr={6}>
								{draft.number}
							</Text>
							{draft.title}
						</Text>
						<Group gap="xs" mt={2}>
							{details !== "" && (
								<Text size="sm" c="dimmed">
									{details}
								</Text>
							)}
							{draft.assignee !== null && (
								<Text size="sm">
									<Username username={draft.assignee} />
								</Text>
							)}
							{draft.tags.length > 0 && <TagMarks tags={draft.tags} />}
						</Group>
					</Paper>
				);
			})}
		</Stack>
	);
}
