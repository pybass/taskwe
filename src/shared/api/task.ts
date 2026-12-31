import { z } from "zod";
import { IntParam } from "#shared/base.ts";
import { MarkTaskRead } from "#shared/models/notification.ts";
import { NewTask, Task, TaskCounts, TaskListQuery, TaskMention, TaskPage, TaskPatch } from "#shared/models/task.ts";
import { operations } from "#shared/operation.ts";

/** The tasks the caller reads, and the two writes of a task. */
export const taskApi = operations({
	listTasks: { method: "GET", path: "/api/tasks", query: TaskListQuery, answer: TaskPage },
	createTask: { method: "POST", path: "/api/tasks", body: NewTask, answer: Task },
	countOpenTasks: { method: "GET", path: "/api/tasks/counts", answer: TaskCounts },
	listMyTasks: { method: "GET", path: "/api/tasks/mine", answer: z.array(Task) },
	getTask: { method: "GET", path: "/api/tasks/:taskId", params: { taskId: IntParam }, answer: Task },
	updateTask: { method: "PATCH", path: "/api/tasks/:taskId", params: { taskId: IntParam }, body: TaskPatch, answer: Task },
	getTaskMention: { method: "GET", path: "/api/tasks/:taskId/mention", params: { taskId: IntParam }, answer: TaskMention },
	markTaskRead: { method: "POST", path: "/api/tasks/:taskId/read", params: { taskId: IntParam }, body: MarkTaskRead },
});
