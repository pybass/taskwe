import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { Backup, SchemaDifferences } from "#shared/backup.ts";
import { Chat } from "#shared/chat.ts";
import { Draft } from "#shared/draft.ts";
import { ActivityEntry, AdminEvent, TaskEvent } from "#shared/event.ts";
import { UnreadCount } from "#shared/notification.ts";
import { PushConfig } from "#shared/push.ts";
import { SearchPage, type SearchQuery } from "#shared/search.ts";
import { Icon, Tag, TagGroup } from "#shared/tag.ts";
import { Task, TaskCounts, type TaskListQuery, TaskMention, TaskPage } from "#shared/task.ts";
import { SetupState, User } from "#shared/user.ts";
import { ApiError, httpClient } from "./httpClient.ts";

// A query key follows the API path below /api where it can, so invalidating a prefix hits every query under it.

/** The logged-in user, or null. Never goes stale: login and logout write it directly, and AuthLayout refetches it once per open of the app. */
export function currentUser() {
	return queryOptions({
		queryKey: ["currentUser"],
		queryFn: async (): Promise<User | null> => {
			try {
				return User.parse(await httpClient.get("/api/me"));
			} catch (e) {
				if (e instanceof ApiError && e.status === 401) return null;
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
		queryFn: async () => SetupState.parse(await httpClient.get("/api/setup")),
		staleTime: 0,
		gcTime: 0,
	});
}

export function listUsers() {
	return queryOptions({
		queryKey: ["users"],
		queryFn: async () => z.array(User).parse(await httpClient.get("/api/users")),
	});
}

/** One page of the task list over every task the user reads; under the tasks key, so every task write invalidates it. */
export function listTasks(query: TaskListQuery) {
	return queryOptions({
		queryKey: ["tasks", "list", query],
		queryFn: async () => {
			const params = new URLSearchParams({ status: query.status, page: String(query.page), sort: query.sort });
			if (query.order !== undefined) params.set("order", query.order);
			if (query.author !== undefined) params.set("author", query.author);
			if (query.assignee !== undefined) params.set("assignee", query.assignee);
			for (const name of query.tag) params.append("tag", name);
			return TaskPage.parse(await httpClient.get(`/api/tasks?${params}`));
		},
	});
}

/** The tag list in its order; every page shows badges, so the auth loader caches it. */
export function listTags() {
	return queryOptions({
		queryKey: ["tags"],
		queryFn: async () => z.array(Tag).parse(await httpClient.get("/api/tags")),
	});
}

/** The groups of tags in their order; a tag shows its group's icon on every page, so the auth loader caches them. */
export function listTagGroups() {
	return queryOptions({
		queryKey: ["tag-groups"],
		queryFn: async () => z.array(TagGroup).parse(await httpClient.get("/api/tag-groups")),
	});
}

/**
 * The icons for a group of tags that match the words `q`, or the common ones when it is empty; admin only. Dropped once
 * unused, so the persisted copy does not fill with drawings.
 */
export function searchIcons(q: string) {
	return queryOptions({
		queryKey: ["icons", q],
		queryFn: async () => z.array(Icon).parse(await httpClient.get(`/api/icons?${new URLSearchParams({ q })}`)),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 0,
	});
}

/** The open counts, in all and per tag, for the home pages' menu; every task write invalidates it. */
export function getTaskCounts() {
	return queryOptions({
		queryKey: ["tasks", "counts"],
		queryFn: async () => TaskCounts.parse(await httpClient.get("/api/tasks/counts")),
	});
}

/** The user's open tasks, for the Mine tab; under the tasks key like the counts, so every task write invalidates it. */
export function listMyTasks() {
	return queryOptions({
		queryKey: ["tasks", "mine"],
		queryFn: async () => z.array(Task).parse(await httpClient.get("/api/tasks/mine")),
	});
}

/** Under the tasks key like the events, so every task write invalidates it. */
export function getTask(taskId: number) {
	return queryOptions({
		queryKey: ["tasks", taskId],
		queryFn: async () => Task.parse(await httpClient.get(`/api/tasks/${taskId}`)),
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
				return TaskMention.parse(await httpClient.get(`/api/tasks/${taskId}/mention`));
			} catch (e) {
				if (e instanceof ApiError && e.status === 404) return null;
				throw e;
			}
		},
	});
}

/** One page of search results; under the tasks key, so every task write invalidates it. */
export function searchTasks(query: SearchQuery) {
	return queryOptions({
		queryKey: ["tasks", "search", query],
		queryFn: async () => {
			const params = new URLSearchParams({ q: query.q, status: query.status, page: String(query.page) });
			for (const name of query.tag) params.append("tag", name);
			return SearchPage.parse(await httpClient.get(`/api/search?${params}`));
		},
	});
}

/** The Activity page: the newest events over the tasks the user reads; under the tasks key, so every task write invalidates it. */
export function listActivity() {
	return queryOptions({
		queryKey: ["tasks", "activity"],
		queryFn: async () => z.array(ActivityEntry).parse(await httpClient.get("/api/activity")),
	});
}

/** The task's events, oldest first; under the tasks key, so every task write invalidates it. */
export function listTaskEvents(taskId: number) {
	return queryOptions({
		queryKey: ["tasks", taskId, "events"],
		queryFn: async () => z.array(TaskEvent).parse(await httpClient.get(`/api/tasks/${taskId}/events`)),
	});
}

/** The user's unread notifications, newest first, the activity's shape. Its own key: every task write invalidates it too, since an entry shows the task as it is now. */
export function listUnreadNotifications() {
	return queryOptions({
		queryKey: ["notifications"],
		queryFn: async () => z.array(ActivityEntry).parse(await httpClient.get("/api/notifications")),
	});
}

/** How many tasks have unread notifications; the count on the Notifications menu entry. */
export function countUnreadTasks() {
	return queryOptions({
		queryKey: ["notifications", "count"],
		queryFn: async () => UnreadCount.parse(await httpClient.get("/api/notifications/count")),
	});
}

/** The server's push key. It never changes, so it never goes stale. */
export function getPushConfig() {
	return queryOptions({
		queryKey: ["push", "config"],
		queryFn: async () => PushConfig.parse(await httpClient.get("/api/push/config")),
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
		queryFn: async () => Chat.parse(await httpClient.get("/api/chat")),
	});
}

/** The speech models a dictation in the chat can use now; empty while the server has no dictation. */
export function listSpeechModels() {
	return queryOptions({
		queryKey: ["dictations", "models"],
		queryFn: async () => z.array(z.string()).parse(await httpClient.get("/api/dictations/models")),
	});
}

/**
 * The user's drafts of new tasks, last written first, for the Drafts page and the number on its menu entry. The agent
 * writes drafts too, behind the browser's back: the chat page marks this stale when an answer ends.
 */
export function listDrafts() {
	return queryOptions({
		queryKey: ["drafts"],
		queryFn: async () => z.array(Draft).parse(await httpClient.get("/api/drafts")),
	});
}

/** A draft of the user, for the new task form; under the drafts key. */
export function getDraft(draftNumber: number) {
	return queryOptions({
		queryKey: ["drafts", draftNumber],
		queryFn: async () => Draft.parse(await httpClient.get(`/api/drafts/${draftNumber}`)),
	});
}

/** The backup files, newest last event first; admin only. */
export function listBackups() {
	return queryOptions({
		queryKey: ["admin", "backups"],
		queryFn: async () => z.array(Backup).parse(await httpClient.get("/api/admin/backups")),
	});
}

/** The events of the tags and their groups, the users, and the restores, newest first; admin only. */
export function listAdminEvents() {
	return queryOptions({
		queryKey: ["admin", "events"],
		queryFn: async () => z.array(AdminEvent).parse(await httpClient.get("/api/admin/events")),
	});
}

/** How the live database differs from the build's schema, empty when it matches; admin only. */
export function checkSchema() {
	return queryOptions({
		queryKey: ["admin", "schema"],
		queryFn: async () => SchemaDifferences.parse(await httpClient.get("/api/admin/schema")),
	});
}
