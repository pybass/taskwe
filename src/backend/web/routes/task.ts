import { MarkTaskRead } from "#shared/notification.ts";
import { ChecklistItemCheck, NewTask, TaskListQuery, TaskPatch } from "#shared/task.ts";
import type { Api } from "../../core/api.ts";
import { parseId, readJson, readQuery, routes, withToken } from "../http.ts";

export function createTaskRoutes(api: Api) {
	return routes({
		"/api/tasks": {
			GET: withToken((token, req) => Response.json(api.listTasks(token, readQuery(req, TaskListQuery, ["tag"])))),
			POST: withToken(async (token, req) => Response.json(api.createTask(token, await readJson(req, NewTask)), { status: 201 })),
		},
		"/api/tasks/counts": {
			GET: withToken((token) => Response.json(api.countOpenTasks(token))),
		},
		"/api/tasks/mine": {
			GET: withToken((token) => Response.json(api.listMyTasks(token))),
		},
		"/api/tasks/:taskId": {
			GET: withToken((token, req) => Response.json(api.getTask(token, parseId(req.params.taskId)))),
			PATCH: withToken(async (token, req) =>
				Response.json(api.updateTask(token, parseId(req.params.taskId), await readJson(req, TaskPatch))),
			),
		},
		"/api/tasks/:taskId/checklist": {
			PATCH: withToken(async (token, req) => {
				const { text, checked } = await readJson(req, ChecklistItemCheck);
				return Response.json(api.setChecklistItemChecked(token, parseId(req.params.taskId), text, checked));
			}),
		},
		"/api/tasks/:taskId/mention": {
			GET: withToken((token, req) => Response.json(api.getTaskMention(token, parseId(req.params.taskId)))),
		},
		"/api/tasks/:taskId/repeat/dones/:eventId": {
			DELETE: withToken((token, req) =>
				Response.json(api.removeRepeatDone(token, parseId(req.params.taskId), parseId(req.params.eventId, "done id"))),
			),
		},
		"/api/tasks/:taskId/read": {
			POST: withToken(async (token, req) => {
				const { upToEventId } = await readJson(req, MarkTaskRead);
				api.markTaskRead(token, parseId(req.params.taskId), upToEventId);
				return new Response(null, { status: 204 });
			}),
		},
	});
}
