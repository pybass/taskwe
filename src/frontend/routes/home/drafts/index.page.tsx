import { Text } from "@mantine/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { HomeTitle } from "../-shared/HomeTitle.tsx";
import { DraftList } from "./-local/DraftList.tsx";

export const Route = createFileRoute("/_auth/_home/drafts")({
	loader: ({ context }) => context.load(api.queries.listDrafts()),
	component: DraftsPage,
});

/** The user's drafts of new tasks, saved by hand or made by the agent of the chat, last written first. */
function DraftsPage() {
	const drafts = useSuspenseQuery(api.queries.listDrafts()).data;
	return (
		<>
			<HomeTitle mb="md">Drafts</HomeTitle>
			{drafts.length === 0 ? (
				<Text c="dimmed">No drafts. Save draft in the new task form makes one.</Text>
			) : (
				<DraftList drafts={drafts} />
			)}
		</>
	);
}
