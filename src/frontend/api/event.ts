// The events: of the tasks the user reads, of one task, and those only an admin sees.
import { queryOptions } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import { call } from "@/lib/httpClient.ts";

/** The Activity page: the newest events over the tasks the user reads; under the tasks key, so every task write invalidates it. */
export function listActivity() {
	return queryOptions({
		queryKey: ["tasks", "activity"],
		queryFn: () => call(ops.event.listActivity),
	});
}

/** The task's events, oldest first; under the tasks key, so every task write invalidates it. */
export function listTaskEvents(taskId: number) {
	return queryOptions({
		queryKey: ["tasks", taskId, "events"],
		queryFn: () => call(ops.event.listTaskEvents, { params: { taskId } }),
	});
}

/** The events of the tags and their groups, the users, and the restores, newest first; admin only. */
export function listAdminEvents() {
	return queryOptions({
		queryKey: ["admin", "events"],
		queryFn: () => call(ops.event.listAdminEvents),
	});
}
