import { Text } from "@mantine/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { DraftRow } from "@/components/TaskRow.tsx";
import { today } from "@/utils/format.ts";
import { HomeTitle } from "../-shared/HomeTitle.tsx";

export const Route = createFileRoute("/_auth/_home/drafts")({
	loader: ({ context }) => context.load(api.queries.listDrafts()),
	component: DraftsPage,
});

/**
 * The user's drafts of new tasks, saved by hand or made by the agent of the chat, last written first, in rows like the
 * task list's.
 */
function DraftsPage() {
	const drafts = useSuspenseQuery(api.queries.listDrafts()).data;
	const day = today();
	return (
		<>
			<HomeTitle mb="md">Drafts</HomeTitle>
			{drafts.length === 0 ? (
				<Text c="dimmed">No drafts. Save draft in the new task form makes one.</Text>
			) : (
				<div className="task-list">
					{drafts.map((draft) => (
						<DraftRow key={draft.number} draft={draft} day={day} />
					))}
				</div>
			)}
		</>
	);
}
