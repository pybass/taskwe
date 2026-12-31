import { Alert, Box, Center, Container, Divider, Flex, Loader } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconWifiOff } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Outlet, redirect, useLocation, useMatch, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { api } from "@/api/index.ts";
import { AppVersion } from "@/components/ui/AppVersion.tsx";
import { useOffline } from "@/lib/connection.ts";
import { CURRENT_USER_KEY, forgetSession, queryClient } from "@/lib/queryClient.ts";
import { canPush, syncPushSubscription } from "@/utils/push.ts";
import { Header, hasFloatingButtons } from "./-local/Header.tsx";

/** Parent of every page that needs a user. A visitor without a session goes to /login and comes back after. */
export const Route = createFileRoute("/_auth")({
	beforeLoad: async ({ context, location }) => {
		// `load`, since a failed refetch makes the cached user stale: a plain read would then ask the server on every
		// navigation, and offline each would end on the error page.
		const currentUser = await context.load(api.auth.getCurrentUser());
		if (currentUser === null) throw redirect({ to: "/login", search: { redirect: location.href } });
		return { currentUser };
	},
	// Every page shows users in pickers or tag badges, a tag shows its group's icon, and the home pages' menu shows the tags
	// with the task counts, so all four load here, once for every page.
	loader: async ({ context }) => {
		await Promise.all([
			context.load(api.user.listUsers()),
			context.load(api.tag.listTags()),
			context.load(api.tag.listTagGroups()),
			context.load(api.task.countOpenTasks()),
		]);
	},
	pendingComponent: () => (
		<Center h="100vh">
			<Loader />
		</Center>
	),
	component: AuthLayout,
});

function AuthLayout() {
	const currentUser = api.auth.useOptionalCurrentUser();
	const offline = useOffline();
	const navigate = useNavigate();
	const router = useRouter();
	const inHome = useMatch({ from: "/_auth/_home", shouldThrow: false }) !== undefined;
	// The user query never goes stale, so this is the one call of /api/me per open of the app: it renews the cookie and
	// shows an admin flag change. Offline it fails and the cached user stays. A user restored from the
	// persisted copy is older than this page load; one beforeLoad just fetched is not, and is not fetched again.
	useEffect(() => {
		const state = queryClient.getQueryState(CURRENT_USER_KEY);
		if (state !== undefined && state.dataUpdatedAt < performance.timeOrigin) {
			queryClient.refetchQueries({ queryKey: CURRENT_USER_KEY });
		}
	}, []);
	// Null after a logout or a restore, or once any request found the session ended: the user's data goes, the persisted
	// copy with it, and the login page brings the user back here. The pages are gone by now, so none refetches. The
	// address is read once, here: a location hook would change to the login URL while the navigation runs, rerun this,
	// and nest the login URL in its own redirect.
	useEffect(() => {
		if (currentUser !== null) return;
		forgetSession();
		navigate({ to: "/login", search: { redirect: router.state.location.href } });
	}, [currentUser, navigate, router]);
	// The installed app's icon shows the Notifications menu entry's number. The query is stale at once and refetches when the
	// app comes to the foreground, and every task write and read invalidates it, so the badge follows the menu.
	// `setAppBadge` is typed as always present, but Firefox lacks it, and Android Chrome accepts the call and ignores it:
	// there the launcher counts the notifications in the tray instead.
	const unread = useQuery({ ...api.notification.countUnreadTasks(), enabled: currentUser !== null }).data?.tasks;
	// Observed on every page, so a task write refetches the counts at once: the task list decides on the cached copy
	// whether to show Mine, and an inactive query would keep a stale zero that hides the user's tasks.
	useQuery({ ...api.task.countOpenTasks(), enabled: currentUser !== null });
	useEffect(() => {
		if (unread !== undefined) navigator.setAppBadge?.(unread);
	}, [unread]);
	// The layout goes on logout and on an ended session; a badge left behind would name the last user's count.
	useEffect(
		() => () => {
			navigator.clearAppBadge?.();
		},
		[],
	);
	// Asked here, not in the loader: every page opens without waiting for voxo.
	const canDictate = (useQuery({ ...api.dictation.listSpeechModels(), enabled: currentUser !== null }).data ?? []).length > 0;
	const pathname = useLocation({ select: (location) => location.pathname });
	// A login makes a new session with no subscription, so the browser's, when it has one, is sent again on every load,
	// remade first when the server's key changed.
	const pushConfig = useQuery({ ...api.push.getPushConfig(), enabled: currentUser !== null && canPush() }).data;
	const { mutate: sendPushSubscription } = api.push.useSetPushSubscription();
	useEffect(() => {
		if (pushConfig === undefined) return;
		syncPushSubscription(pushConfig.vapidPublicKey).then(
			(device) => {
				if (device !== null) sendPushSubscription(device);
			},
			// The remake failed after the old subscription was dropped: the device gets no push until the user turns it
			// on again, so say so instead of leaving the switch off in silence.
			(error: unknown) => {
				console.error("Push subscription lost", error);
				notifications.show({
					message: "Push to this device stopped working. Turn it on again on the Notifications page.",
					color: "red",
				});
			},
		);
	}, [pushConfig, sendPushSubscription]);
	// Null only for the moment before the navigation above; pages never see it.
	if (currentUser === null) return null;
	// The header and the home pages span the window; every other page is a centered column with the footer under it.
	return (
		// Below `sm` room under the page for the floating buttons, 56px for New task alone and 120px with the microphone:
		// at the end of the page they cover none of the content, and only the empty right end of the footer's short
		// line. A page with no floating buttons needs no room for the microphone.
		<Flex direction="column" mih="100vh" pb={{ base: canDictate && hasFloatingButtons(pathname) ? "7.5rem" : "3.5rem", sm: 0 }}>
			<Header user={currentUser} unread={unread ?? 0} canDictate={canDictate} />
			{offline && (
				<Alert color="yellow" icon={<IconWifiOff size={18} />} py="xs" radius={0}>
					No connection. The pages show what they loaded last; a change cannot be saved.
				</Alert>
			)}
			{inHome ? (
				<Outlet />
			) : (
				<Container size="md" w="100%" flex={1} display="flex" style={{ flexDirection: "column" }}>
					<Box component="main" flex={1} py="md">
						<Outlet />
					</Box>
					<Box component="footer" pb="md">
						<Divider my="md" />
						<AppVersion size="sm" />
					</Box>
				</Container>
			)}
		</Flex>
	);
}
