import { ops } from "#shared/api/index.ts";
import type { Api } from "../../core/api.ts";
import { serve } from "../http.ts";

/** The routes of the tasks. */
export function createTaskRoutes(api: Api) {
	return serve(ops.task, {
		listTasks: (token, { query }) => api.listTasks(token, query),
		createTask: (token, { body }) => api.createTask(token, body),
		countOpenTasks: (token) => api.countOpenTasks(token),
		listMyTasks: (token) => api.listMyTasks(token),
		getTask: (token, { params }) => api.getTask(token, params.taskId),
		updateTask: (token, { params, body }) => api.updateTask(token, params.taskId, body),
		getTaskMention: (token, { params }) => api.getTaskMention(token, params.taskId),
		markTaskRead: (token, { params, body }) => api.markTaskRead(token, params.taskId, body.upToEventId),
	});
}
