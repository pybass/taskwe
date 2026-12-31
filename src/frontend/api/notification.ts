// The user's unread notifications.
import { queryOptions, useMutation } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import { call } from "@/lib/httpClient.ts";
import { queryClient } from "@/lib/queryClient.ts";

/** The user's unread notifications, newest first, the activity's shape. Its own key: every task write invalidates it too, since an entry shows the task as it is now. */
export function listUnreadNotifications() {
	return queryOptions({
		queryKey: ["notifications"],
		queryFn: () => call(ops.notification.listUnreadNotifications),
	});
}

/** How many tasks have unread notifications; the count on the Notifications menu entry. */
export function countUnreadTasks() {
	return queryOptions({
		queryKey: ["notifications", "count"],
		queryFn: () => call(ops.notification.countUnreadTasks),
	});
}

/** Clears every unread notification of the user. */
export function useMarkAllNotificationsRead() {
	return useMutation({
		mutationFn: () => call(ops.notification.markAllNotificationsRead),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
	});
}
