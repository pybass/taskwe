import { Title } from "@mantine/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { ActivityList } from "../-shared/ActivityList.tsx";

export const Route = createFileRoute("/_auth/_home/activity")({
	loader: ({ context }) => context.load(api.queries.listActivity()),
	component: ActivityPage,
});

/** What changed lately in the tasks the user reads. */
function ActivityPage() {
	return (
		<>
			<Title order={2} mb="md">
				Activity
			</Title>
			<ActivityList entries={useSuspenseQuery(api.queries.listActivity()).data} empty="Nothing yet." />
		</>
	);
}
