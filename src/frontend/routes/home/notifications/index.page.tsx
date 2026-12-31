import { Button, Group } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { ActivityList } from "../-shared/ActivityList.tsx";
import { HomeTitle } from "../-shared/HomeTitle.tsx";
import { PushSwitch } from "./-local/PushSwitch.tsx";

export const Route = createFileRoute("/_auth/_home/notifications")({
	loader: async ({ context }) => {
		await Promise.all([context.load(api.notification.listUnreadNotifications()), context.load(api.push.getPushConfig())]);
	},
	component: NotificationsPage,
});

/** What others chose to tell the user, unread, in the activity list's shape, under a toolbar of the push switch and "Mark all read". */
function NotificationsPage() {
	const entries = useSuspenseQuery(api.notification.listUnreadNotifications()).data;
	const markAllMutation = api.notification.useMarkAllNotificationsRead();
	return (
		<>
			<HomeTitle mb="md">Notifications</HomeTitle>
			<Group mb="md">
				<PushSwitch />
				{entries.length > 0 && (
					<Button
						variant="default"
						size="xs"
						ml="auto"
						loading={markAllMutation.isPending}
						onClick={() =>
							modals.openConfirmModal({
								title: "Mark all read",
								children: "Clear all unread notifications? They do not come back.",
								labels: { confirm: "Mark all read", cancel: "Cancel" },
								onConfirm: () => markAllMutation.mutate(),
							})
						}
					>
						Mark all read
					</Button>
				)}
			</Group>
			<ActivityList entries={entries} empty="Nothing unread." />
		</>
	);
}
