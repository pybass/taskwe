import { z } from "zod";
import { IntParam } from "#shared/base.ts";
import { ActivityEntry, AdminEvent, TaskEvent } from "#shared/models/event.ts";
import { operations } from "#shared/operation.ts";

/** The events: of the caller's tasks, of one task, and those only an admin reads. */
export const eventApi = operations({
	listActivity: { method: "GET", path: "/api/activity", answer: z.array(ActivityEntry) },
	listTaskEvents: {
		method: "GET",
		path: "/api/tasks/:taskId/events",
		params: { taskId: IntParam },
		answer: z.array(TaskEvent),
	},
	listAdminEvents: { method: "GET", path: "/api/admin/events", answer: z.array(AdminEvent) },
});
