import { ops } from "#shared/api/index.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { serve } from "../http.ts";

/** The routes of the unread notifications. */
export function createNotificationRoutes(gate: AccessGate) {
	return serve(ops.notification, {
		listUnreadNotifications: (token) => gate.listUnreadNotifications(token),
		countUnreadTasks: (token) => gate.countUnreadTasks(token),
		markAllNotificationsRead: (token) => gate.markAllNotificationsRead(token),
	});
}
