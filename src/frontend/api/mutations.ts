import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { Backup, type BackupRename, type BackupUpload } from "#shared/backup.ts";
import { Chat, type NewChatMessage } from "#shared/chat.ts";
import { Draft, type DraftFields } from "#shared/draft.ts";
import type { MarkTaskRead } from "#shared/notification.ts";
import type { PushDevice } from "#shared/push.ts";
import { type NewTag, type NewTagGroup, Tag, TagGroup, type TagGroupPatch, type TagPatch } from "#shared/tag.ts";
import { type NewTask, Task, type TaskPatch } from "#shared/task.ts";
import { type Credentials, type NewUser, type PasswordChange, type PasswordSet, type Setup, User } from "#shared/user.ts";
import { subscribeToPush, unsubscribeFromPush } from "../utils/push.ts";
import { httpClient } from "./httpClient.ts";

// Query keys are written out here, not imported from queries.ts: the two modules stay independent.

/** After a task write: everything keyed by task, the lists and the counts included, and the notifications, whose entries show the task as it is now. */
function invalidateTaskQueries(queryClient: QueryClient): Promise<unknown> {
	return Promise.all([
		queryClient.invalidateQueries({ queryKey: ["tasks"] }),
		queryClient.invalidateQueries({ queryKey: ["notifications"] }),
	]);
}

export function useLogin() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (credentials: Credentials): Promise<User> => User.parse(await httpClient.post("/api/login", credentials)),
		onSuccess: (user) => {
			// Drop what a previous user left in the cache; nothing observes it on the login page. The login answer is the user.
			queryClient.removeQueries();
			queryClient.setQueryData(["currentUser"], user);
		},
	});
}

export function useLogout() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => httpClient.post("/api/logout"),
		// Set to null rather than removed: the auth layout still observes this query, and forgets the rest on the null.
		onSuccess: () => queryClient.setQueryData(["currentUser"], null),
	});
}

/** Creates the first admin of an empty database and logs them in, as `useLogin` does. Refused once any user exists. */
export function useSetup() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (input: Setup): Promise<User> => User.parse(await httpClient.post("/api/setup", input)),
		onSuccess: (user) => {
			queryClient.removeQueries();
			queryClient.setQueryData(["currentUser"], user);
		},
	});
}

/** Changes the current user's password; nothing cached changes, and this session stays. */
export function useChangePassword() {
	return useMutation({ mutationFn: (input: PasswordChange) => httpClient.put("/api/me/password", input) });
}

/** Sets another user's admin flag; admin only. */
export function useSetAdmin(username: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (isAdmin: boolean): Promise<User> =>
			User.parse(await httpClient.put(`/api/users/${username}/admin`, { isAdmin })),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
	});
}

/** Sets any user's password; admin only. That user is logged out everywhere. */
export function useSetPassword(username: string) {
	return useMutation({ mutationFn: (input: PasswordSet) => httpClient.put(`/api/users/${username}/password`, input) });
}

export function useCreateUser() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (input: NewUser): Promise<User> => User.parse(await httpClient.post("/api/users", input)),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
	});
}

// Tag writes are admin only. A write changes what the tasks show and a rename their names, so every tag write
// invalidates the tags and the tasks; a rename reaches the drafts too.

/** Adds a tag to the list; a name another tag has is refused. */
export function useCreateTag() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (input: NewTag): Promise<Tag> => Tag.parse(await httpClient.post("/api/tags", input)),
		onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ["tags"] }), invalidateTaskQueries(queryClient)]),
	});
}

// A tag name may hold spaces and `/`, so a path carries it encoded.

/** Renames, recolors, or moves, in its group or to another one, the tag `name`; a new name is renamed on every task and draft that carries the old one. */
export function useUpdateTag(name: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (patch: TagPatch): Promise<Tag> =>
			Tag.parse(await httpClient.patch(`/api/tags/${encodeURIComponent(name)}`, patch)),
		onSuccess: () =>
			Promise.all([
				queryClient.invalidateQueries({ queryKey: ["tags"] }),
				queryClient.invalidateQueries({ queryKey: ["drafts"] }),
				invalidateTaskQueries(queryClient),
			]),
	});
}

/** Takes the tag of the name given off the list; the tasks keep its name, shown in grey. */
export function useDeleteTag() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (name: string) => httpClient.delete(`/api/tags/${encodeURIComponent(name)}`),
		onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ["tags"] }), invalidateTaskQueries(queryClient)]),
	});
}

/** After a write of a group, admin only: the groups, and the tags, whose groups and order it changes. No task names a group. */
function invalidateTagGroupQueries(queryClient: QueryClient): Promise<unknown> {
	return Promise.all([
		queryClient.invalidateQueries({ queryKey: ["tag-groups"] }),
		queryClient.invalidateQueries({ queryKey: ["tags"] }),
	]);
}

/** Adds a group with no tags in it; a name another group has is refused. */
export function useCreateTagGroup() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (input: NewTagGroup): Promise<TagGroup> => TagGroup.parse(await httpClient.post("/api/tag-groups", input)),
		onSuccess: () => invalidateTagGroupQueries(queryClient),
	});
}

/** Renames or moves the group `name`, or gives it another icon; its tags stay in it. */
export function useUpdateTagGroup(name: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (patch: TagGroupPatch): Promise<TagGroup> =>
			TagGroup.parse(await httpClient.patch(`/api/tag-groups/${encodeURIComponent(name)}`, patch)),
		onSuccess: () => invalidateTagGroupQueries(queryClient),
	});
}

/** Deletes the group of the name given; its tags stay, with no group. */
export function useDeleteTagGroup() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (name: string) => httpClient.delete(`/api/tag-groups/${encodeURIComponent(name)}`),
		onSuccess: () => invalidateTagGroupQueries(queryClient),
	});
}

/**
 * A task made from a draft deletes the draft, so the list of drafts goes stale too: only the list itself, since the
 * draft's own query is still observed by the form, and its refetch would fail.
 */
export function useCreateTask() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (input: NewTask): Promise<Task> => Task.parse(await httpClient.post("/api/tasks", input)),
		onSuccess: (_task, input) =>
			Promise.all([
				invalidateTaskQueries(queryClient),
				input.draft === undefined ? undefined : queryClient.invalidateQueries({ queryKey: ["drafts"], exact: true }),
			]),
	});
}

/**
 * The answer is the task after the write; a patch that takes the caller off the member list still gets it. Then the
 * task's own queries are only marked stale: their refetch would fail, and the failed task query unmounts the page
 * before the per-call `onSuccess` runs.
 */
export function useUpdateTask(task: Task, caller: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (patch: TaskPatch): Promise<Task> => Task.parse(await httpClient.patch(`/api/tasks/${task.id}`, patch)),
		onSuccess: (updated) => {
			if (updated.members.some((member) => member.username === caller)) return invalidateTaskQueries(queryClient);
			return Promise.all([
				queryClient.invalidateQueries({ queryKey: ["tasks", task.id], refetchType: "none" }),
				queryClient.invalidateQueries({ queryKey: ["tasks"], predicate: (query) => query.queryKey[1] !== task.id }),
				queryClient.invalidateQueries({ queryKey: ["notifications"] }),
			]);
		},
	});
}

/** Clears the user's unread notifications on the task up to the given event. Only the notifications go stale: no task changed. */
export function useMarkTaskRead(taskId: number) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: MarkTaskRead) => httpClient.post(`/api/tasks/${taskId}/read`, input),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
	});
}

/** Clears every unread notification of the user. */
export function useMarkAllNotificationsRead() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => httpClient.post("/api/notifications/read-all"),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
	});
}

/** Binds the browser's push subscription to the session. Nothing cached changes. */
export function useSetPushSubscription() {
	return useMutation({
		mutationFn: (device: PushDevice) => httpClient.put("/api/push/subscription", device),
	});
}

/**
 * Turns push on or off for this device. On: asks the browser's permission, subscribes at its push service with the
 * server's key, and binds the subscription to the session. Off: takes it off the session first, then drops the
 * browser's, since a browser subscription left behind is sent again on the next load and a server row is not. A
 * refused permission rejects with the message to show; only the browser's settings undo it. Nothing cached changes.
 * Call only when `canPush()`.
 */
export function useSetPushEnabled(vapidPublicKey: string) {
	return useMutation({
		mutationFn: async (on: boolean): Promise<void> => {
			if (!on) {
				await httpClient.delete("/api/push/subscription");
				await unsubscribeFromPush();
				return;
			}
			// The first await after the tap must be this one, or iOS drops the user gesture and denies.
			const result = await Notification.requestPermission();
			if (result !== "granted") throw new Error("Notifications are blocked for this app in the browser's settings.");
			await httpClient.put("/api/push/subscription", await subscribeToPush(vapidPublicKey));
		},
	});
}

/** Sends a message to the user's agent; the answer is the chat with the message in it, pending or failed at once. */
export function useSendChatMessage() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (input: NewChatMessage): Promise<Chat> => Chat.parse(await httpClient.post("/api/chat/messages", input)),
		onSuccess: (chat) => queryClient.setQueryData(["chat"], chat),
	});
}

/** Stops the answer the user awaits; aiwe ends it as failed in seconds, which the polled chat shows. */
export function useStopChatAnswer() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (): Promise<Chat> => Chat.parse(await httpClient.post("/api/chat/stop")),
		onSuccess: (chat) => queryClient.setQueryData(["chat"], chat),
	});
}

/**
 * Saves the new task form as a draft: a new one, or over `opened`, the draft as the form read it, which the server
 * refuses when the draft was written since or its number is another draft's now. Only the list of drafts goes stale: the
 * form leaves the draft it shows.
 */
export function useSaveDraft() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async ({ fields, opened }: { fields: DraftFields; opened?: Draft }): Promise<Draft> =>
			Draft.parse(
				opened === undefined
					? await httpClient.post("/api/drafts", fields)
					: await httpClient.put(`/api/drafts/${opened.number}`, {
							...fields,
							createdAt: opened.createdAt,
							updatedAt: opened.updatedAt,
						}),
			),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["drafts"], exact: true }),
	});
}

/**
 * Deletes a draft of the user, as the form opened it: the server keeps another draft that got its number. Only the list
 * of drafts goes stale: the form that shows the draft leaves it.
 */
export function useDeleteDraft() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (opened: Draft) =>
			httpClient.delete(`/api/drafts/${opened.number}?createdAt=${encodeURIComponent(opened.createdAt)}`),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["drafts"], exact: true }),
	});
}

/** Makes a backup file of the whole database; admin only. */
export function useCreateBackup() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (): Promise<Backup> => Backup.parse(await httpClient.post("/api/admin/backups")),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/** Renames the backup `name`; admin only. */
export function useRenameBackup(name: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (input: BackupRename): Promise<Backup> =>
			Backup.parse(await httpClient.patch(`/api/admin/backups/${name}`, input)),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/** Adds an uploaded file to the list under `name`; admin only. The file must be a taskwe database and the name free. */
export function useUploadBackup() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (input: BackupUpload & { file: File }): Promise<Backup> => {
			const body = new FormData();
			body.append("file", input.file);
			body.append("name", input.name);
			return Backup.parse(await httpClient.post("/api/admin/backups/upload", body));
		},
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/** Removes the backup `name`; admin only. */
export function useDeleteBackup() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (name: string) => httpClient.delete(`/api/admin/backups/${name}`),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/**
 * Replaces the database with the backup `name` of the list; admin only. The answer is the backup made before. Every
 * session ends with it, so the user is set to null as after a logout, and AuthLayout forgets the rest and leaves for
 * the login page.
 */
export function useRestoreBackup() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (name: string): Promise<Backup> =>
			Backup.parse(await httpClient.post(`/api/admin/backups/${name}/restore`)),
		onSuccess: () => queryClient.setQueryData(["currentUser"], null),
	});
}
