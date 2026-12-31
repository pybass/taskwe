import { Stack, Text } from "@mantine/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { DraftRow } from "@/components/task/TaskRow.tsx";
import { today } from "@/utils/format.ts";
import { HomeTitle } from "../-shared/HomeTitle.tsx";

export const Route = createFileRoute("/_auth/_home/drafts")({
	loader: ({ context }) => context.load(api.draft.listDrafts()),
	component: DraftsPage,
});

/**
 * The user's drafts of new tasks, saved by hand or made by the agent of the chat, last written first, in rows like the
 * task list's.
 */
function DraftsPage() {
	const drafts = useSuspenseQuery(api.draft.listDrafts()).data;
	const day = today();
	return (
		<>
			<HomeTitle mb="md">Drafts</HomeTitle>
			{drafts.length === 0 ? (
				<Text c="dimmed">No drafts. Save draft in the new task form makes one.</Text>
			) : (
				<Stack gap={0}>
					{drafts.map((draft) => (
						<DraftRow key={draft.number} draft={draft} day={day} />
					))}
				</Stack>
			)}
		</>
	);
}
