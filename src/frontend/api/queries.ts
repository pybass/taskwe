import { queryOptions } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import type { SearchQuery } from "#shared/models/search.ts";
import type { TaskListQuery, TaskMention } from "#shared/models/task.ts";
import type { User } from "#shared/models/user.ts";
import { ApiError, call } from "./httpClient.ts";

// A query key follows the API path below /api where it can, so invalidating a prefix hits every query under it.

/** The logged-in user, or null. Never goes stale: login and logout write it directly, and AuthLayout refetches it once per open of the app. */
export function currentUser() {
	return queryOptions({
		queryKey: ["currentUser"],
		queryFn: async (): Promise<User | null> => {
			try {
				return await call(ops.auth.getCurrentUser);
			} catch (e) {
				if (e instanceof ApiError && e.code === "unauthorized") return null;
				throw e;
			}
		},
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: Number.POSITIVE_INFINITY,
	});
}

/**
 * Whether the database has no user yet, so the login page leads to `/setup`. Read fresh on each open of the login or
 * the setup page, never kept: a second browser may have made the admin meanwhile.
 */
export function getSetupState() {
	return queryOptions({
		queryKey: ["setup"],
		queryFn: () => call(ops.auth.getSetupState),
		gcTime: 0,
	});
}

export function listUsers() {
	return queryOptions({
		queryKey: ["users"],
		queryFn: () => call(ops.user.listUsers),
	});
}

/** One page of the task list over every task the user reads; under the tasks key, so every task write invalidates it. */
export function listTasks(query: TaskListQuery) {
	return queryOptions({
		queryKey: ["tasks", "list", query],
		queryFn: () => call(ops.task.listTasks, { query }),
	});
}

/** The tag list in its order; every page shows badges, so the auth loader caches it. */
export function listTags() {
	return queryOptions({
		queryKey: ["tags"],
		queryFn: () => call(ops.tag.listTags),
	});
}

/** The groups of tags in their order; a tag shows its group's icon on every page, so the auth loader caches them. */
export function listTagGroups() {
	return queryOptions({
		queryKey: ["tag-groups"],
		queryFn: () => call(ops.tag.listTagGroups),
	});
}

/**
 * The icons for a group of tags that match the words `q`, or the common ones when it is empty; admin only. Dropped once
 * unused, so the persisted copy does not fill with drawings.
 */
export function searchIcons(q: string) {
	return queryOptions({
		queryKey: ["icons", q],
		queryFn: () => call(ops.tag.searchIcons, { query: { q } }),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 0,
	});
}

/** The open counts, in all and per tag, for the home pages' menu; every task write invalidates it. */
export function getTaskCounts() {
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

/** One page of search results; under the tasks key, so every task write invalidates it. */
export function searchTasks(query: SearchQuery) {
	return queryOptions({
		queryKey: ["tasks", "search", query],
		queryFn: () => call(ops.search.searchTasks, { query }),
	});
}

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

/** The user's unread notifications, newest first, the activity's shape. Its own key: every task write invalidates it too, since an entry shows the task as it is now. */
export function listUnreadNotifications() {
	return queryOptions({
		queryKey: ["notifications"],
		queryFn: () => call(ops.notification.listUnreadNotifications),
	});
}

/** How many tasks have unread notifications; the count on the Notifications menu entry. */
export function countUnreadTasks() {
	return queryOptions({
		queryKey: ["notifications", "count"],
		queryFn: () => call(ops.notification.countUnreadTasks),
	});
}

/** The server's push key. It never changes, so it never goes stale. */
export function getPushConfig() {
	return queryOptions({
		queryKey: ["push", "config"],
		queryFn: () => call(ops.push.getPushConfig),
		staleTime: Number.POSITIVE_INFINITY,
	});
}

/**
 * The user's chat. While an answer is awaited, each read has the server ask aiwe for it, so the chat page polls this
 * query until the answer ends.
 */
export function getChat() {
	return queryOptions({
		queryKey: ["chat"],
		queryFn: () => call(ops.chat.getChat),
	});
}

/** The speech models a dictation in the chat can use now; empty while the server has no dictation. */
export function listSpeechModels() {
	return queryOptions({
		queryKey: ["dictations", "models"],
		queryFn: () => call(ops.dictation.listSpeechModels),
	});
}

/**
 * The user's drafts of new tasks, last written first, for the Drafts page and the number on its menu entry. The agent
 * writes drafts too, behind the browser's back: the chat page marks this stale when an answer ends.
 */
export function listDrafts() {
	return queryOptions({
		queryKey: ["drafts"],
		queryFn: () => call(ops.draft.listDrafts),
	});
}

/** A draft of the user, for the new task form; under the drafts key. */
export function getDraft(draftNumber: number) {
	return queryOptions({
		queryKey: ["drafts", draftNumber],
		queryFn: () => call(ops.draft.getDraft, { params: { draftNumber } }),
	});
}

/** The backup files, newest last event first; admin only. */
export function listBackups() {
	return queryOptions({
		queryKey: ["admin", "backups"],
		queryFn: () => call(ops.backup.listBackups),
	});
}

/** The events of the tags and their groups, the users, and the restores, newest first; admin only. */
export function listAdminEvents() {
	return queryOptions({
		queryKey: ["admin", "events"],
		queryFn: () => call(ops.event.listAdminEvents),
	});
}

/** How the live database differs from the build's schema, empty when it matches; admin only. */
export function checkSchema() {
	return queryOptions({
		queryKey: ["admin", "schema"],
		queryFn: () => call(ops.backup.checkSchema),
	});
}
