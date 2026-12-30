import { ops } from "#shared/api/index.ts";
import type { Api } from "../../core/api.ts";
import { serve } from "../http.ts";

/** The routes of the unread notifications. */
export function createNotificationRoutes(api: Api) {
	return serve(ops.notification, {
		listUnreadNotifications: (token) => api.listUnreadNotifications(token),
		countUnreadTasks: (token) => api.countUnreadTasks(token),
		markAllNotificationsRead: (token) => api.markAllNotificationsRead(token),
	});
}
