// The tasks: the lists, the counts, one task, and the writes of a task.
import { queryOptions, useIsMutating, useMutation } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import type { MarkTaskRead } from "#shared/models/notification.ts";
import type { NewTask, Task, TaskListQuery, TaskMention, TaskPatch } from "#shared/models/task.ts";
import { ApiError, call } from "@/lib/httpClient.ts";
import { queryClient } from "@/lib/queryClient.ts";
import { listDrafts } from "./draft.ts";
import { listUnreadNotifications } from "./notification.ts";

/** One page of the task list over every task the user reads; under the tasks key, so every task write invalidates it. */
export function listTasks(query: TaskListQuery) {
	return queryOptions({
		queryKey: ["tasks", "list", query],
		queryFn: () => call(ops.task.listTasks, { query }),
	});
}

/** The open counts, in all and per tag, for the home pages' menu; every task write invalidates it. */
export function countOpenTasks() {
	return queryOptions({
		queryKey: ["tasks", "counts"],
		queryFn: () => call(ops.task.countOpenTasks),
	});
}

/** The user's open tasks, for the Mine tab; under the tasks key like the counts, so every task write invalidates it. */
export function listMyTasks() {
	return queryOptions({
		queryKey: ["tasks", "mine"],
		queryFn: () => call(ops.task.listMyTasks),
	});
}

/** Under the tasks key like the events, so every task write invalidates it. */
export function getTask(taskId: number) {
	return queryOptions({
		queryKey: ["tasks", taskId],
		queryFn: () => call(ops.task.getTask, { params: { taskId } }),
	});
}

/**
 * The task behind a mention, or null when the user may not read it or no task has the id: one answer for the two.
 * Under the task's key, so a write to it invalidates it.
 */
export function getTaskMention(taskId: number) {
	return queryOptions({
		queryKey: ["tasks", taskId, "mention"],
		queryFn: async (): Promise<TaskMention | null> => {
			try {
				return await call(ops.task.getTaskMention, { params: { taskId } });
			} catch (e) {
				if (e instanceof ApiError && e.code === "not_found") return null;
				throw e;
			}
		},
	});
}

/**
 * After a task write, the user's own or one a push tells of: everything keyed by task goes stale, the lists and the
 * counts included, and the notifications, whose entries show the task as it is now.
 */
export function invalidateTaskQueries(): Promise<unknown> {
	return Promise.all([
		queryClient.invalidateQueries({ queryKey: ["tasks"] }),
		queryClient.invalidateQueries({ queryKey: listUnreadNotifications().queryKey }),
	]);
}

/** Forgets every record of the task `taskId`, so a task the user no longer reads leaves no copy on the device. */
export function forgetTask(taskId: number): void {
	queryClient.removeQueries({ queryKey: ["tasks", taskId] });
}

/**
 * A task made from a draft deletes the draft, so the list of drafts goes stale too: only the list itself, since the
 * draft's own query is still observed by the form, and its refetch would fail.
 */
export function useCreateTask() {
	return useMutation({
		mutationFn: (input: NewTask) => call(ops.task.createTask, { body: input }),
		onSuccess: (_task, input) =>
			Promise.all([
				invalidateTaskQueries(),
				input.draft === undefined ? undefined : queryClient.invalidateQueries({ queryKey: listDrafts().queryKey, exact: true }),
			]),
	});
}

/** The start of the key of `useUpdateTask`; the task's id follows. */
export const UPDATE_TASK = ["updateTask"];

/** Whether an update of the task is on its way, the refetch after it included: the task page takes no input until it ends. */
export function useIsUpdatingTask(taskId: number): boolean {
	return useIsMutating({ mutationKey: [...UPDATE_TASK, taskId] }) > 0;
}

/**
 * The answer is the task after the write; a patch that takes the caller off the member list still gets it. Then the
 * task's own queries are only marked stale: their refetch would fail, and the failed task query unmounts the page
 * before the per-call `onSuccess` runs.
 */
export function useUpdateTask(task: Task, caller: string) {
	return useMutation({
		mutationKey: [...UPDATE_TASK, task.id],
		mutationFn: (patch: TaskPatch) => call(ops.task.updateTask, { params: { taskId: task.id }, body: patch }),
		onSuccess: (updated) => {
			if (updated.members.some((member) => member.username === caller)) return invalidateTaskQueries();
			return Promise.all([
				queryClient.invalidateQueries({ queryKey: ["tasks", task.id], refetchType: "none" }),
				queryClient.invalidateQueries({ queryKey: ["tasks"], predicate: (query) => query.queryKey[1] !== task.id }),
				queryClient.invalidateQueries({ queryKey: listUnreadNotifications().queryKey }),
			]);
		},
	});
}

/**
 * Clears the user's unread notifications on the task up to the given event. Only the notifications go stale: no task
 * changed. A task page sends it on its own as it opens, so it is a background write.
 */
export function useMarkTaskRead(taskId: number) {
	return useMutation({
		meta: { background: true },
		mutationFn: (input: MarkTaskRead) => call(ops.task.markTaskRead, { params: { taskId }, body: input }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: listUnreadNotifications().queryKey }),
	});
}
