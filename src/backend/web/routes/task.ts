import { ops } from "#shared/api/index.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { serve } from "../http.ts";

/** The routes of the tasks. */
export function createTaskRoutes(gate: AccessGate) {
	return serve(ops.task, {
		listTasks: (token, { query }) => gate.listTasks(token, query),
		createTask: (token, { body }) => gate.createTask(token, body),
		countOpenTasks: (token) => gate.countOpenTasks(token),
		listMyTasks: (token) => gate.listMyTasks(token),
		getTask: (token, { params }) => gate.getTask(token, params.taskId),
		updateTask: (token, { params, body }) => gate.updateTask(token, params.taskId, body),
		getTaskMention: (token, { params }) => gate.getTaskMention(token, params.taskId),
		markTaskRead: (token, { params, body }) => gate.markTaskRead(token, params.taskId, body.upToEventId),
	});
}
