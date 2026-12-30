import { ops } from "#shared/api/index.ts";
import type { Api } from "../../core/api.ts";
import { serve } from "../http.ts";

/** The routes that read the events. */
export function createEventRoutes(api: Api) {
	return serve(ops.event, {
		listActivity: (token) => api.listActivity(token),
		listTaskEvents: (token, { params }) => api.listTaskEvents(token, params.taskId),
		listAdminEvents: (token) => api.listAdminEvents(token),
	});
}
