import { useIsMutating, useMutation } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import type { Credentials, PasswordChange, Setup } from "#shared/models/auth.ts";
import { Backup, type BackupRename, type BackupUpload } from "#shared/models/backup.ts";
import type { NewChatMessage } from "#shared/models/chat.ts";
import type { Draft, DraftFields } from "#shared/models/draft.ts";
import type { MarkTaskRead } from "#shared/models/notification.ts";
import type { PushDevice } from "#shared/models/push.ts";
import type { NewTag, NewTagGroup, TagGroupOrder, TagGroupPatch, TagOrder, TagPatch } from "#shared/models/tag.ts";
import type { NewTask, Task, TaskPatch } from "#shared/models/task.ts";
import type { NewUser, PasswordSet } from "#shared/models/user.ts";
import { subscribeToPush, unsubscribeFromPush } from "../utils/push.ts";
import { call, postForm } from "./httpClient.ts";
import { invalidateTaskQueries, queryClient } from "./queryClient.ts";

// Query keys are written out here, not imported from queries.ts: the two modules stay independent.

export function useLogin() {
	return useMutation({
		mutationFn: (credentials: Credentials) => call(ops.auth.login, { body: credentials }),
		onSuccess: (user) => {
			// Drop what a previous user left in the cache; nothing observes it on the login page. The login answer is the user.
			queryClient.removeQueries();
			queryClient.setQueryData(["currentUser"], user);
		},
	});
}

export function useLogout() {
	return useMutation({
		mutationFn: () => call(ops.auth.logout),
		// Set to null rather than removed: the auth layout still observes this query, and forgets the rest on the null.
		onSuccess: () => queryClient.setQueryData(["currentUser"], null),
	});
}

/** Creates the first admin of an empty database and logs them in, as `useLogin` does. Refused once any user exists. */
export function useSetup() {
	return useMutation({
		mutationFn: (input: Setup) => call(ops.auth.setup, { body: input }),
		onSuccess: (user) => {
			queryClient.removeQueries();
			queryClient.setQueryData(["currentUser"], user);
		},
	});
}

/** Changes the current user's password; nothing cached changes, and this session stays. */
export function useChangePassword() {
	return useMutation({ mutationFn: (input: PasswordChange) => call(ops.auth.changePassword, { body: input }) });
}

/** Sets another user's admin flag; admin only. */
export function useSetAdmin(username: string) {
	return useMutation({
		mutationFn: (isAdmin: boolean) => call(ops.user.setAdmin, { params: { username }, body: { isAdmin } }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
	});
}

/** Sets any user's password; admin only. That user is logged out everywhere. */
export function useSetPassword(username: string) {
	return useMutation({ mutationFn: (input: PasswordSet) => call(ops.user.setPassword, { params: { username }, body: input }) });
}

export function useCreateUser() {
	return useMutation({
		mutationFn: (input: NewUser) => call(ops.user.createUser, { body: input }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
	});
}

// Tag writes are admin only. A write changes what the tasks show and a rename their names, so every tag write
// but a change of order invalidates the tags and the tasks; a rename reaches the drafts too.

/** Adds a tag to the list; a name another tag has is refused. */
export function useCreateTag() {
	return useMutation({
		mutationFn: (input: NewTag) => call(ops.tag.createTag, { body: input }),
		onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ["tags"] }), invalidateTaskQueries()]),
	});
}

/** Renames, recolors, or moves to another group the tag `name`; a new name is renamed on every task and draft that carries the old one. */
export function useUpdateTag(name: string) {
	return useMutation({
		mutationFn: (patch: TagPatch) => call(ops.tag.updateTag, { params: { name }, body: patch }),
		onSuccess: () =>
			Promise.all([
				queryClient.invalidateQueries({ queryKey: ["tags"] }),
				queryClient.invalidateQueries({ queryKey: ["drafts"] }),
				invalidateTaskQueries(),
			]),
	});
}

/** Takes the tag of the name given off the list; the tasks keep its name, shown in grey. */
export function useDeleteTag() {
	return useMutation({
		mutationFn: (name: string) => call(ops.tag.deleteTag, { params: { name } }),
		onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ["tags"] }), invalidateTaskQueries()]),
	});
}

/**
 * Puts the tags named first in a group, in the order given, a tag of another group moving into it. No task changes: a
 * page orders the tags of a task by the tag list.
 */
export function useOrderTags() {
	return useMutation({
		mutationFn: (order: TagOrder) => call(ops.tag.orderTags, { body: order }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tags"] }),
	});
}

/** After a write of a group, admin only: the groups, and the tags, whose groups and order it changes. No task names a group. */
function invalidateTagGroupQueries(): Promise<unknown> {
	return Promise.all([
		queryClient.invalidateQueries({ queryKey: ["tag-groups"] }),
		queryClient.invalidateQueries({ queryKey: ["tags"] }),
	]);
}

/** Adds a group with no tags in it; a name another group has is refused. */
export function useCreateTagGroup() {
	return useMutation({
		mutationFn: (input: NewTagGroup) => call(ops.tag.createTagGroup, { body: input }),
		onSuccess: () => invalidateTagGroupQueries(),
	});
}

/** Puts the groups named first, in the order given. */
export function useOrderTagGroups() {
	return useMutation({
		mutationFn: (order: TagGroupOrder) => call(ops.tag.orderTagGroups, { body: order }),
		onSuccess: () => invalidateTagGroupQueries(),
	});
}

/** Renames the group `name`, or gives it another icon; its tags stay in it. */
export function useUpdateTagGroup(name: string) {
	return useMutation({
		mutationFn: (patch: TagGroupPatch) => call(ops.tag.updateTagGroup, { params: { name }, body: patch }),
		onSuccess: () => invalidateTagGroupQueries(),
	});
}

/** Deletes the group of the name given; its tags stay, with no group. */
export function useDeleteTagGroup() {
	return useMutation({
		mutationFn: (name: string) => call(ops.tag.deleteTagGroup, { params: { name } }),
		onSuccess: () => invalidateTagGroupQueries(),
	});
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
				input.draft === undefined ? undefined : queryClient.invalidateQueries({ queryKey: ["drafts"], exact: true }),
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
				queryClient.invalidateQueries({ queryKey: ["notifications"] }),
			]);
		},
	});
}

/** The key of `useMarkTaskRead`: a task page sends it on its own as it opens, so it is no work of the user. */
export const MARK_TASK_READ = ["markTaskRead"];

/** Clears the user's unread notifications on the task up to the given event. Only the notifications go stale: no task changed. */
export function useMarkTaskRead(taskId: number) {
	return useMutation({
		mutationKey: MARK_TASK_READ,
		mutationFn: (input: MarkTaskRead) => call(ops.task.markTaskRead, { params: { taskId }, body: input }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
	});
}

/** Clears every unread notification of the user. */
export function useMarkAllNotificationsRead() {
	return useMutation({
		mutationFn: () => call(ops.notification.markAllNotificationsRead),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
	});
}

/** Binds the browser's push subscription to the session. Nothing cached changes. */
export function useSetPushSubscription() {
	return useMutation({
		mutationFn: (device: PushDevice) => call(ops.push.setPushSubscription, { body: device }),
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
				await call(ops.push.removePushSubscription);
				await unsubscribeFromPush();
				return;
			}
			// The first await after the tap must be this one, or iOS drops the user gesture and denies.
			const result = await Notification.requestPermission();
			if (result !== "granted") throw new Error("Notifications are blocked for this app in the browser's settings.");
			await call(ops.push.setPushSubscription, { body: await subscribeToPush(vapidPublicKey) });
		},
	});
}

/** Sends a message to the user's agent; the answer is the chat with the message in it, pending or failed at once. */
export function useSendChatMessage() {
	return useMutation({
		mutationFn: (input: NewChatMessage) => call(ops.chat.sendChatMessage, { body: input }),
		onSuccess: (chat) => queryClient.setQueryData(["chat"], chat),
	});
}

/** Stops the answer the user awaits; aiwe ends it as failed in seconds, which the polled chat shows. */
export function useStopChatAnswer() {
	return useMutation({
		mutationFn: () => call(ops.chat.stopChatAnswer),
		onSuccess: (chat) => queryClient.setQueryData(["chat"], chat),
	});
}

/**
 * Saves the new task form as a draft: a new one, or over `opened`, the draft as the form read it, which the server
 * refuses when the draft was written since or its number is another draft's now. Only the list of drafts goes stale: the
 * form leaves the draft it shows.
 */
export function useSaveDraft() {
	return useMutation({
		mutationFn: ({ fields, opened }: { fields: DraftFields; opened?: Draft }) =>
			opened === undefined
				? call(ops.draft.createDraft, { body: fields })
				: call(ops.draft.updateDraft, {
						params: { draftNumber: opened.number },
						body: { ...fields, createdAt: opened.createdAt, updatedAt: opened.updatedAt },
					}),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["drafts"], exact: true }),
	});
}

/**
 * Deletes a draft of the user, as the form opened it: the server keeps another draft that got its number. Only the list
 * of drafts goes stale: the form that shows the draft leaves it.
 */
export function useDeleteDraft() {
	return useMutation({
		mutationFn: (opened: Draft) =>
			call(ops.draft.deleteDraft, { params: { draftNumber: opened.number }, query: { createdAt: opened.createdAt } }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["drafts"], exact: true }),
	});
}

/** Makes a backup file of the whole database; admin only. */
export function useCreateBackup() {
	return useMutation({
		mutationFn: () => call(ops.backup.createBackup),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/** Renames the backup `name`; admin only. */
export function useRenameBackup(name: string) {
	return useMutation({
		mutationFn: (input: BackupRename) => call(ops.backup.renameBackup, { params: { name }, body: input }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/** Adds an uploaded file to the list under `name`; admin only. The file must be a taskwe database and the name free. */
export function useUploadBackup() {
	return useMutation({
		mutationFn: async (input: BackupUpload & { file: File }): Promise<Backup> => {
			const body = new FormData();
			body.append("file", input.file);
			body.append("name", input.name);
			return Backup.parse(await postForm("/api/admin/backups/upload", body));
		},
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/** Removes the backup `name`; admin only. */
export function useDeleteBackup() {
	return useMutation({
		mutationFn: (name: string) => call(ops.backup.deleteBackup, { params: { name } }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/**
 * Replaces the database with the backup `name` of the list; admin only. The answer is the backup made before. Every
 * session ends with it, so the user is set to null as after a logout, and AuthLayout forgets the rest and leaves for
 * the login page.
 */
export function useRestoreBackup() {
	return useMutation({
		mutationFn: (name: string) => call(ops.backup.restoreBackup, { params: { name } }),
		onSuccess: () => queryClient.setQueryData(["currentUser"], null),
	});
}
