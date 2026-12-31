import { Paper, Stack, Text } from "@mantine/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { ChangeSentence } from "@/components/event/ChangeSentence.tsx";
import { PageHeader } from "@/components/ui/PageHeader.tsx";
import { Username } from "@/components/user/Username.tsx";
import { formatShortDate } from "@/utils/format.ts";

export const Route = createFileRoute("/_auth/_admin/admin/events")({
	loader: ({ context }) => context.load(api.event.listAdminEvents()),
	component: EventsPage,
});

/** The events of the tags and their groups, the users, and the restores, newest first, each a line like a change in a task's history. */
function EventsPage() {
	const events = useSuspenseQuery(api.event.listAdminEvents()).data;
	return (
		<>
			<PageHeader title="Events" />
			{events.length === 0 ? (
				<Text c="dimmed">No events yet</Text>
			) : (
				<Paper withBorder p="md">
					<Stack gap={6}>
						{events.map((event) => (
							<Text key={event.id} size="sm">
								<Username username={event.actor} /> <ChangeSentence event={event} />{" "}
								<Text span size="xs" c="dimmed">
									· {formatShortDate(event.createdAt)}
								</Text>
							</Text>
						))}
					</Stack>
				</Paper>
			)}
		</>
	);
}
