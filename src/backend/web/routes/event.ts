import { ops } from "#shared/api/index.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { serve } from "../http.ts";

/** The routes that read the events. */
export function createEventRoutes(gate: AccessGate) {
	return serve(ops.event, {
		listActivity: (token) => gate.listActivity(token),
		listTaskEvents: (token, { params }) => gate.listTaskEvents(token, params.taskId),
		listAdminEvents: (token) => gate.listAdminEvents(token),
	});
}
