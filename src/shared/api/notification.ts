import { z } from "zod";
import { ActivityEntry } from "#shared/models/event.ts";
import { UnreadCount } from "#shared/models/notification.ts";
import { operations } from "#shared/operation.ts";

/** The caller's unread notifications; `taskApi.markTaskRead` clears those of one task. */
export const notificationApi = operations({
	listUnreadNotifications: { method: "GET", path: "/api/notifications", answer: z.array(ActivityEntry) },
	countUnreadTasks: { method: "GET", path: "/api/notifications/count", answer: UnreadCount },
	markAllNotificationsRead: { method: "POST", path: "/api/notifications/read-all" },
});
