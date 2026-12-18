import { Group, Paper, Stack, Text } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import type { Draft } from "#shared/draft.ts";
import { TagMarks } from "@/components/TagMarks.tsx";
import { Username } from "@/components/Username.tsx";
import { formatDueDay, formatRepeat } from "@/utils/format.ts";

/**
 * The user's drafts, newest first, each a link to the new task form filled from it: the title, then a line of the due
 * date with its repeat, the number of checklist items, the assignee, and the tags.
 */
export function DraftList({ drafts }: { drafts: Draft[] }) {
	return (
		<Stack gap="xs" mb="lg">
			<Text size="sm" fw={600} c="dimmed">
				Drafts
			</Text>
			{drafts.map((draft) => (
				<Paper
					key={draft.id}
					withBorder
					radius="md"
					p="sm"
					renderRoot={(props) => <Link to="/t/new" search={{ draft: draft.id }} {...props} />}
				>
					<Text fw={500}>{draft.title}</Text>
					<Group gap="xs" mt={2}>
						<Text size="sm" c="dimmed">
							{[
								draft.dueDate === null ? null : `Due ${formatDueDay(draft.dueDate)}`,
								draft.repeatDays === null ? null : formatRepeat(draft.repeatDays),
								draft.checklist.length === 0 ? null : `${draft.checklist.length} items`,
							]
								.filter((part) => part !== null)
								.join(" · ")}
						</Text>
						{draft.assignee !== null && (
							<Text size="sm">
								<Username username={draft.assignee} />
							</Text>
						)}
						{draft.tags.length > 0 && <TagMarks tags={draft.tags} />}
					</Group>
				</Paper>
			))}
		</Stack>
	);
}
