// Reference file: the contract of every operation, for a web route, a CLI, or a script that acts for a user.

import {
	AGENT_PAGE_SIZE,
	type AgentDraftPatch,
	type AgentHistory,
	type AgentHistoryQuery,
	type AgentNewDraft,
	type AgentSearchResult,
	type AgentTask,
	type AgentTaskListQuery,
	type AgentTaskPage,
	type AgentTaskQuery,
	type AgentTaskSearch,
} from "#shared/models/agent.ts";
import type { PasswordChange, Setup, SetupState } from "#shared/models/auth.ts";
import type { Backup, SchemaDifferences } from "#shared/models/backup.ts";
import type { Chat, NewChatMessage } from "#shared/models/chat.ts";
import type { Draft, DraftDelete, DraftFields, DraftUpdate } from "#shared/models/draft.ts";
import type { ActivityEntry, AdminEvent, TaskEvent } from "#shared/models/event.ts";
import type { UnreadCount } from "#shared/models/notification.ts";
import type { PushConfig, PushDevice } from "#shared/models/push.ts";
import type { SearchPage, SearchQuery } from "#shared/models/search.ts";
import type {
	Icon,
	NewTag,
	NewTagGroup,
	Tag,
	TagGroup,
	TagGroupOrder,
	TagGroupPatch,
	TagOrder,
	TagPatch,
} from "#shared/models/tag.ts";
import {
	hasTaskRole,
	type NewTask,
	sameMembers,
	type Task,
	type TaskCounts,
	type TaskListQuery,
	type TaskMention,
	type TaskPage,
	type TaskPatch,
	type TaskRole,
} from "#shared/models/task.ts";
import type { NewUser, User } from "#shared/models/user.ts";
import type { Core } from "./core.ts";
import { schemaDifferences } from "./db/structure.ts";
import { AppError } from "./errors.ts";
import { TaskView } from "./features/chat/taskView.ts";

/**
 * The checked door into Core. Every method but `login`, `logout`, `getSetupState`, `setup`, and those of the agent takes
 * the session token that `login` or `setup` returned, resolves the user behind it, checks who may act, and delegates to
 * a service. Core trusts its caller; AccessGate trusts nobody. The access rules are stated on each method and checked by the
 * private methods at the end; they live here and nowhere else.
 *
 * - Each task has its own members, each with a role, `TaskRole` in models/task.ts; roles rank viewer < editor < manager: a
 *   role may do all a lower one may. On a method, "a member" is any role and "an editor" an editor or a manager. A
 *   read over many tasks, a list, a search, the activity, covers only the tasks the user is a member of. The admin
 *   flag gives no role in any task: the methods marked "admin only" are the whole of what it adds.
 * - Errors, each an AppError, named here by its code, `ErrorCode` in error.ts: `unauthorized` when no live session is
 *   behind the token; `forbidden` when the user may not act; `not_found` for a key, an id, a name, or a number, that
 *   names nothing; `invalid_request` when the operation would break a rule of the model, listed per method. The record
 *   an access rule is checked on is looked up first, so an unknown key is a `not_found` even for a stranger.
 *   `external_service` comes only from the dictation: a failure of aiwe is recorded in the chat.
 * - A body arrives parsed by its schema in src/shared/models, which owns the format, length, and default rules; AccessGate
 *   does not check them again.
 * - A write is one transaction: an error leaves nothing behind. Every write of data records one event with the user
 *   as actor, `Event` in models/event.ts, which says what each kind records and lists the writes that record none. A user
 *   changes a task only through `createTask` and `updateTask`: each moves the task's `updatedAt` to the write's time,
 *   and records an unread notification for each user the body's `notify` names, then sends each of them a push per
 *   subscribed device, models/push.ts, without waiting for it. No other write notifies anyone. Every method returns the
 *   record as it is after the write. Every method is synchronous but those of the chat that
 *   call aiwe and those of the dictation, which call voxo.
 * - The methods of the agent take the short token the chat gave the agent of a user with a message, not a session:
 *   the agent acts as that user. It reads every task the user is a member of, with its comments and its history, and
 *   writes only the drafts.
 */
export class AccessGate {
	constructor(private readonly core: Core) {}

	// --- Auth ---

	/**
	 * Start a session. Anyone may call. Returns the user and the token to pass to every other method. A wrong username
	 * and a wrong password are the same `invalid_request`. After 5 of them for a username within 15 minutes, every login
	 * for it is an `invalid_request` until the window has passed. The session lasts 30 days from its last use: every
	 * method that takes the token moves its expiry forward. Deletes the expired sessions of every user on the way.
	 */
	login(username: string, password: string): { user: User; token: string } {
		return this.core.services.auth.login(username, password);
	}

	/** End the session behind the token. An unknown or expired token is a no-op: never throws. */
	logout(token: string): void {
		this.core.services.auth.logout(token);
	}

	/** The user behind the token. The cheapest way to learn whether a session is still live: `unauthorized` when not. */
	getCurrentUser(token: string): User {
		return this.ensureAuthenticated(token);
	}

	/** Whether the database has no user yet, `SetupState` in models/auth.ts. Anyone may call, logged in or not. */
	getSetupState(): SetupState {
		return { needed: this.core.services.user.isEmpty() };
	}

	/**
	 * Create the first user, an admin, and start their session: the answer is as `login`'s. The creation is recorded as
	 * an event by the new admin. Nothing else is created: the tag list starts empty. Anyone may call, but only while the
	 * database has no user; after that it is an `invalid_request`. Whoever calls first on a fresh server becomes its
	 * admin.
	 */
	setup(input: Setup): { user: User; token: string } {
		if (!this.core.services.user.isEmpty()) throw new AppError("invalid_request", "The app is set up already: log in");
		const user = this.core.services.user.createUser(input.username, { ...input, isAdmin: true });
		return { user, token: this.core.services.auth.createSession(user.username) };
	}

	/**
	 * Change the password of the user behind the token. Any user may call. `input.currentPassword` must be the password
	 * in force; else `invalid_request`, and nothing changes. Every other session of the user ends; the session behind
	 * `token` stays, so the user stays logged in. An admin who forgot theirs is reset by another admin with `setPassword`.
	 */
	changePassword(token: string, input: PasswordChange): void {
		const user = this.ensureAuthenticated(token);
		if (!this.core.services.user.checkPassword(user.username, input.currentPassword)) {
			throw new AppError("invalid_request", "The current password is wrong");
		}
		this.core.services.user.setPassword(user.username, user.username, input.newPassword, token);
	}

	// --- Users ---
	// A user is their username, which never changes: nobody renames a user in the app.

	/** Every user, sorted by username. Any user may call: member lists and pickers list them. */
	listUsers(token: string): User[] {
		this.ensureAuthenticated(token);
		return this.core.services.user.listUsers();
	}

	/**
	 * Create a user. Admin only. The password is stored as a hash and never returned. A taken username is an
	 * `invalid_request`. The new user is a member of no task.
	 */
	createUser(token: string, input: NewUser): User {
		return this.core.services.user.createUser(this.ensureAdmin(token).username, input);
	}

	/**
	 * Set the admin flag of user `username`. Admin only. An unknown username is a `not_found`. An admin cannot clear
	 * their own flag: `invalid_request`. So every clear is done by another admin, who stays one, and the app always
	 * keeps at least one admin. The flag the user has already succeeds and records no event.
	 */
	setAdmin(token: string, username: string, isAdmin: boolean): User {
		const user = this.ensureAdmin(token);
		if (username === user.username && !isAdmin) throw new AppError("invalid_request", "You cannot clear your own admin flag");
		return this.core.services.user.setAdmin(user.username, username, isAdmin);
	}

	/**
	 * Set the password of user `username` without knowing the old one. Admin only. An unknown username is a
	 * `not_found`. Every session of that user ends, so they are logged out everywhere; an admin who sets their own
	 * keeps the session behind `token`.
	 */
	setPassword(token: string, username: string, password: string): void {
		this.core.services.user.setPassword(this.ensureAdmin(token).username, username, password, token);
	}

	// --- Tags ---
	// One list for every user. A task carries its tags as names and keeps them after a delete; the list gives them a
	// color and a place, and a name the list does not have shows in grey. A rename follows on the tasks and the drafts, no `updatedAt`.
	// A group gives its tags an icon, a place, and two optional rules on a task, `TagGroup` in models/tag.ts. Every write of a tag or a group but a change of
	// order records its event, `AdminEvent` in models/event.ts, and notifies nobody.

	/** Every tag: by group, then position, then name, those with no group last. Any user may call: every tag name shows to every user. */
	listTags(token: string): Tag[] {
		this.ensureAuthenticated(token);
		return this.core.services.tag.listTags();
	}

	/**
	 * Add a tag, last in its group. Admin only. A name another tag has and an unknown group are an `invalid_request`.
	 * Every task that carries the name shows this tag from now on, a name in grey included.
	 */
	createTag(token: string, input: NewTag): Tag {
		return this.core.services.tag.createTag(this.ensureAdmin(token).username, input);
	}

	/**
	 * Change the given fields of the tag named `name`, exact match; the rest stay. Admin only. An unknown name is a
	 * `not_found`; a name another tag has and an unknown group are an `invalid_request`. A rename renames the tag on every task and
	 * every user's draft that carries it, in the same write, under the tag's own event: the tasks get no event, and no
	 * `updatedAt` moves. A tag given another group goes last in it. A patch that changes nothing succeeds and records no
	 * event.
	 */
	updateTag(token: string, name: string, patch: TagPatch): Tag {
		return this.core.services.tag.updateTag(this.ensureAdmin(token).username, name, patch);
	}

	/**
	 * Set the order of the tags of one group, or of the tags with no group, `TagOrder` in models/tag.ts, and give back every
	 * tag in the new order. Admin only. The tags named come first in the group, in the order given, and the group's other
	 * tags follow in their old order. A tag named that is in another group moves into this one, and only that move
	 * records an event, the tag's `tag.updated`: the order records none. An unknown group, an unknown name, and a name
	 * given twice are an `invalid_request`.
	 */
	orderTags(token: string, order: TagOrder): Tag[] {
		return this.core.services.tag.orderTags(this.ensureAdmin(token).username, order);
	}

	/**
	 * Delete the tag named `name`, exact match. Admin only. An unknown name is a `not_found`. The tasks keep the name,
	 * in grey from now on, untouched: no `updatedAt` change, no task event; a tag of that name created later takes them
	 * back.
	 */
	deleteTag(token: string, name: string): void {
		this.core.services.tag.deleteTag(this.ensureAdmin(token).username, name);
	}

	/** Every group of tags, by position, then name, one with no tags included. Any user may call: the icon of a tag is its group's. */
	listTagGroups(token: string): TagGroup[] {
		this.ensureAuthenticated(token);
		return this.core.services.tag.listTagGroups();
	}

	/**
	 * Add a group, after the others, with no tags in it: `updateTag` and `orderTags` put one in. Admin only. A name
	 * another group has and an icon the library lacks are an `invalid_request`. Its rules, `onePerTask` and
	 * `clearOnClose`, act in `createTask`, `updateTask`, and the check of a draft.
	 */
	createTagGroup(token: string, input: NewTagGroup): TagGroup {
		return this.core.services.tag.createTagGroup(this.ensureAdmin(token).username, input);
	}

	/**
	 * Change the given fields of the group named `name`, exact match; the rest stay. Admin only. An unknown name is a
	 * `not_found`; a name another group has and a new icon the library lacks are an `invalid_request`. A renamed group keeps its tags, under the group's
	 * own event. A rule turned on or off changes no task: it acts from the next write of a task. A patch that changes
	 * nothing succeeds and records no event.
	 */
	updateTagGroup(token: string, name: string, patch: TagGroupPatch): TagGroup {
		return this.core.services.tag.updateTagGroup(this.ensureAdmin(token).username, name, patch);
	}

	/**
	 * Set the order of the groups, `TagGroupOrder` in models/tag.ts, and give back every group in the new order. Admin only.
	 * The groups named come first, in the order given, and the others follow in their old order. Records no event. An
	 * unknown name and a name given twice are an `invalid_request`.
	 */
	orderTagGroups(token: string, order: TagGroupOrder): TagGroup[] {
		this.ensureAdmin(token);
		return this.core.services.tag.orderTagGroups(order);
	}

	/**
	 * Delete the group named `name`, exact match. Admin only. An unknown name is a `not_found`. Its tags stay, with no
	 * group, after the tags that had none, and get no event of their own.
	 */
	deleteTagGroup(token: string, name: string): void {
		this.core.services.tag.deleteTagGroup(this.ensureAdmin(token).username, name);
	}

	/**
	 * The icons for a group that match `query`, `IconQuery` in models/tag.ts, the best first, at most 60; `COMMON_ICONS` when it is
	 * empty. Admin only.
	 */
	searchIcons(token: string, query: string): Icon[] {
		this.ensureAdmin(token);
		return this.core.services.icon.searchIcons(query);
	}

	// --- Tasks ---

	/**
	 * One page of the tasks the user is a member of that match `query`, in its order, with how many open and closed
	 * tasks its filters match. Any user may call. `query.status` picks the open or the closed tasks; `query.author`,
	 * `query.assignee`, and `query.tag` narrow them, a task must carry every tag name given; `query.sort` and
	 * `query.order` sort them; `query.page` counts from 1, TASK_PAGE_SIZE tasks each; a page past the end is empty.
	 */
	listTasks(token: string, query: TaskListQuery): TaskPage {
		return this.core.services.task.listTasks(this.ensureAuthenticated(token).username, query);
	}

	/**
	 * Every open task the user is a member of and assigned to, due soonest first, then the undated by last update,
	 * newest first; the Mine tab of the task list, which filters them and re-sorts them around the browser's day, so
	 * there is no paging.
	 * Any user may call.
	 */
	listMyTasks(token: string): Task[] {
		return this.core.services.task.listMyTasks(this.ensureAuthenticated(token).username);
	}

	/** The open tasks the user is a member of, in all and per tag, `TaskCounts`. Any user may call. */
	countOpenTasks(token: string): TaskCounts {
		return this.core.services.task.countOpenTasks(this.ensureAuthenticated(token).username);
	}

	/** The task shown at /t/{id}. A member of the task. An id no task has is a `not_found`: an id is never given twice. */
	getTask(token: string, taskId: number): Task {
		return this.ensureTaskAccess(token, taskId, "viewer").task;
	}

	/**
	 * The task behind a mention, `#42` or a `/t/42` URL in a body or a comment: its title and whether it is closed, for
	 * the link a page renders. Any user may call. A task the user is not a member of and an id no task has are one
	 * `not_found`, so a mention tells a stranger nothing. Only here and in the reads of the agent a stranger gets no
	 * `forbidden`.
	 */
	getTaskMention(token: string, taskId: number): TaskMention {
		const task = this.findReadableTask(this.ensureAuthenticated(token), taskId);
		return { id: task.id, title: task.title, closedAt: task.closedAt };
	}

	/**
	 * Create a task with the next id. Any user may call: the user is its author and a manager of it, whatever
	 * `input.members` says, and the other users listed are members with the roles listed. The fields left out take the
	 * defaults of `NewTask` (models/task.ts). `invalid_request` for an unknown user, an assignee who is not an editor or a
	 * manager of the new task, a tag name the tag list does not have, or two tags of one group with `onePerTask`,
	 * `TagGroup` in models/tag.ts. `notify` names who gets an unread notification
	 * of this write: members of the task, never the user, else `invalid_request`; the server adds nobody.
	 * `draft` names the user's draft the task comes from, models/draft.ts, with its `createdAt` and `updatedAt` as the form read
	 * them: the write deletes it. A draft written since, by the agent or from another device, is an
	 * `invalid_request`, and no task is created. A draft that is gone changes nothing, and another draft that got its
	 * number stays.
	 */
	createTask(token: string, input: NewTask): Task {
		return this.core.services.task.createTask(this.ensureAuthenticated(token).username, input);
	}

	/**
	 * The one write of task `taskId`: apply `patch` in one transaction, at one time, as the user. An editor of the task,
	 * on an open or a closed task; a `members` list that differs from the task's needs a manager, and the same list
	 * sent again changes nothing. The fields given change, the rest stay: `tags` adds and removes names on the set the
	 * task carries at the write, see `TaskPatch`: a name added takes the other tags of its group off the task when the
	 * group has `onePerTask`, `TagGroup` in models/tag.ts, and two names of one such group added at once are an
	 * `invalid_request`; `dueDate: null` and `assignee: null` clear them; a new
	 * `repeatDays` keeps the dones and null drops them. `members` replaces the member list: a list without a manager
	 * or with an unknown user is an `invalid_request`, and an assignee the new list leaves out or makes a viewer is
	 * cleared in the same write, unless `assignee` picks another user; the current assignee sent again does not
	 * keep them. A user taken off the list no longer reads the task, the caller included. A new assignee must be an
	 * editor or a manager of the task after the write, else
	 * `invalid_request`. `closed: true` sets `closedAt` to the write's time and keeps every other field, the due
	 * date and the repeat included, but the tags of a group with `clearOnClose`: it takes them off, one the same patch
	 * adds included; `closed: false` clears it; a task already so is an `invalid_request`.
	 * `recordRepeatDone` adds a done by the user to `repeatDones`, keyed by the event of this write, and takes `dueDate`
	 * as the next due day; a closed task or one that does not repeat is an `invalid_request`. The done is at the
	 * write's time, or at `repeatDoneAt`, an earlier time; a later one is an `invalid_request`.
	 * `removeRepeatDones` takes mistaken dones off, by anyone who may write, not only the doer; the due date stays
	 * unless `dueDate` moves it: a closed task is an `invalid_request`, a done the task does not hold a
	 * `not_found`. `addComment` adds a comment by the user at the write's time, after the changes, with the
	 * task's next number. `editComment` replaces the text of a comment: only its author, so a manager who is not the
	 * author gets a `forbidden`; an unknown number is a `not_found`; the same text as now changes nothing; allowed
	 * on a closed task. `checklist` ticks, unticks, adds, renames, removes, and reorders items on the list the task has
	 * at the write, see `TaskPatch`: a renamed item the task does not have is a `not_found`, and a list with two items
	 * of one text an `invalid_request`. A patch that changes nothing and adds no comment is an `invalid_request`, whatever
	 * `notify` holds; `updatedAt` moves on every write. `notify` follows the rule of `createTask`, against the members
	 * after the write.
	 */
	updateTask(token: string, taskId: number, patch: TaskPatch): Task {
		const { user, task } = this.ensureTaskAccess(token, taskId, "editor");
		if (patch.members !== undefined && !sameMembers(patch.members, task.members)) this.ensureRole(user, task, "manager");
		// After the role: a 404 before it would tell anyone how many comments the task has.
		if (patch.editComment !== undefined) {
			const comment = this.core.services.comment.getComment(taskId, patch.editComment.number);
			if (comment.author !== user.username) throw new AppError("forbidden", "Only the author can change a comment");
		}
		return this.core.services.task.updateTask(user.username, taskId, patch);
	}

	/**
	 * One page of the tasks the user is a member of that match `query`, `SearchQuery` in models/search.ts. Any user may call.
	 * Searches the current title, body, and comments, never the history in the events. A page past the end is empty.
	 */
	searchTasks(token: string, query: SearchQuery): SearchPage {
		return this.core.services.search.searchTasks(this.ensureAuthenticated(token).username, query);
	}

	// --- Events ---

	/**
	 * The events of task `taskId`, `TaskEvent` in models/event.ts, oldest first, no paging. A member of the task. The comments
	 * are read through them: no operation returns a comment row.
	 */
	listTaskEvents(token: string, taskId: number): TaskEvent[] {
		this.ensureTaskAccess(token, taskId, "viewer");
		return this.core.services.event.listTaskEvents(taskId);
	}

	/**
	 * The Activity page: the newest 300 events over the tasks the user is a member of, each with its task as
	 * it is now, `ActivityEntry` in models/event.ts, newest first. Any user may call.
	 */
	listActivity(token: string): ActivityEntry[] {
		return this.core.services.event.listActivity(this.ensureAuthenticated(token).username);
	}

	/**
	 * The events of the tags and their groups, the users, and the restores, `AdminEvent` in models/event.ts, newest first, no paging. Admin
	 * only. No task event: the admin flag gives no access to a task.
	 */
	listAdminEvents(token: string): AdminEvent[] {
		this.ensureAdmin(token);
		return this.core.services.event.listAdminEvents();
	}

	// --- Notifications ---

	/**
	 * The user's unread notifications: the events others chose to tell them about, `notify` on `createTask` and
	 * `updateTask`, each with its task as it is now, `ActivityEntry` in models/event.ts, newest first, no paging. Only over the
	 * tasks the user is a member of now: taken off a task's list, the user loses its rows from view until added back.
	 * Any user may call.
	 */
	listUnreadNotifications(token: string): ActivityEntry[] {
		return this.core.services.notification.listUnreadNotifications(this.ensureAuthenticated(token).username);
	}

	/** How many tasks `listUnreadNotifications` would show, `UnreadCount` in models/notification.ts. Any user may call. */
	countUnreadTasks(token: string): UnreadCount {
		return { tasks: this.core.services.notification.countUnreadTasks(this.ensureAuthenticated(token).username) };
	}

	/**
	 * Delete the user's unread notifications on task `taskId` up to and including event `upToEventId`; a newer event
	 * stays unread. Any user may call, on their own rows only: no role is checked, and a task or an event the user
	 * cannot see is a no-op, never an error.
	 */
	markTaskRead(token: string, taskId: number, upToEventId: number): void {
		this.core.services.notification.markTaskRead(this.ensureAuthenticated(token).username, taskId, upToEventId);
	}

	/** Delete every unread notification of the user, the hidden ones included. Any user may call. */
	markAllNotificationsRead(token: string): void {
		this.core.services.notification.markAllNotificationsRead(this.ensureAuthenticated(token).username);
	}

	// --- Backup ---

	/**
	 * A backup of the whole database: `VACUUM INTO` a new file in `backups/` under the data path, named by the current
	 * UTC second, `Backup` in models/backup.ts. Admin only. Consistent while the server runs: a write waits for the copy.
	 * Nothing in the database changes. `invalid_request` on an in-memory database. `invalid_request` too for a second
	 * backup within the same second: the name is taken. `restoreBackup` puts a backup back.
	 */
	createBackup(token: string): Backup {
		this.ensureAdmin(token);
		return this.core.services.backup.createBackup();
	}

	/**
	 * Save `content` as the backup file `name`, a `BackupName` in models/backup.ts, and list it as any other. Admin only. The
	 * file is read first, `BackupInfo` in models/backup.ts: one that gives no info is refused and not kept. `invalid_request` for a refused file, a name that is taken, or an in-memory database.
	 */
	uploadBackup(token: string, name: string, content: Uint8Array): Backup {
		this.ensureAdmin(token);
		return this.core.services.backup.uploadBackup(name, content);
	}

	/**
	 * Every backup file, newest last event first, each with its `info` read from the file on this call. Admin only. A
	 * file of any schema version is listed; one that is not a database is listed last, with `info: null`.
	 */
	listBackups(token: string): Backup[] {
		this.ensureAdmin(token);
		return this.core.services.backup.listBackups();
	}

	/**
	 * The path of the backup file `name`, for a client that sends the file. Admin only. Only a name from `listBackups`
	 * resolves: any other, a path included, is a `not_found`. `invalid_request` on an in-memory database.
	 */
	getBackupPath(token: string, name: string): string {
		this.ensureAdmin(token);
		return this.core.services.backup.getBackupPath(name);
	}

	/**
	 * Rename the backup file `name` from `listBackups` to `newName`, a `BackupName` in models/backup.ts. Admin only. The old
	 * name stops resolving. The answer is the renamed backup.
	 * `not_found` for a name not in the list. `invalid_request` when a file named `newName` exists, or on an
	 * in-memory database.
	 */
	renameBackup(token: string, name: string, newName: string): Backup {
		this.ensureAdmin(token);
		return this.core.services.backup.renameBackup(name, newName);
	}

	/**
	 * Replace the database with the backup file `name` from `listBackups`, in this order: the file is checked, a backup
	 * of the current database is made as by `createBackup`, and the file is copied over `taskwe.db` and reopened. Admin
	 * only. The answer is the backup made before the swap. The restore is recorded as an event by the user, in the
	 * restored database, right after the swap. Every session ends, this one and those in the file included, and the
	 * users log in again with the passwords of the file. `not_found` for a name not in the list.
	 * `invalid_request` for a file that is not a SQLite database, fails its integrity check, or has a schema version
	 * or a schema other than this build's, `SchemaDifferences` in models/backup.ts; nothing is changed then, and no backup is
	 * made.
	 */
	restoreBackup(token: string, name: string): Backup {
		return this.core.services.backup.restoreBackup(this.ensureAdmin(token).username, name);
	}

	/** Remove the backup file `name` from `listBackups`. Admin only. `not_found` for a name not in the list. */
	deleteBackup(token: string, name: string): void {
		this.ensureAdmin(token);
		this.core.services.backup.deleteBackup(name);
	}

	/**
	 * How the live database differs from the schema this build makes, `SchemaDifferences` in models/backup.ts, empty when it
	 * matches: the version, and every table, index, trigger, or constraint missing, extra, or different, after a
	 * migration or an edit by hand on the host. Admin only. Read on each call from the database's catalog; the rows
	 * are not read.
	 */
	checkSchema(token: string): SchemaDifferences {
		this.ensureAdmin(token);
		return schemaDifferences(this.core.db);
	}

	// --- Push ---

	/** The server's VAPID public key, `PushConfig` in models/push.ts, to subscribe with. Any user may call. */
	getPushConfig(token: string): PushConfig {
		this.ensureAuthenticated(token);
		return { vapidPublicKey: this.core.services.push.getVapidKeys().publicKey };
	}

	/**
	 * Bind the browser's push subscription, `PushDevice` in models/push.ts, to the caller's session, over any earlier one: a
	 * session holds at most one, and it goes with the session, on logout, a password change, or expiry, or earlier
	 * through `removePushSubscription`. Sent on every load of the app, so a new session gets the browser's
	 * subscription. Any user may call.
	 */
	setPushSubscription(token: string, device: PushDevice): void {
		this.ensureAuthenticated(token);
		this.core.services.auth.setPushSubscription(token, device);
	}

	/** Take the push subscription off the caller's session, when the user turns push off on the device. Any user may call. */
	removePushSubscription(token: string): void {
		this.ensureAuthenticated(token);
		this.core.services.auth.removePushSubscription(token);
	}

	// --- Chat ---
	// Each user has one chat with their AI agent, which aiwe runs: only the user sees it. The agent answers questions about
	// the user's tasks, and makes and changes the user's drafts of new tasks, see The agent below. The chat writes no events.

	/**
	 * The user's chat, `Chat` in models/chat.ts. Any user may call. When an answer is awaited, aiwe is asked for it first, and
	 * an answer that has ended is recorded: done, or failed with the reason. aiwe unreachable fails the answer.
	 */
	async getChat(token: string): Promise<Chat> {
		const user = this.ensureAuthenticated(token);
		await this.core.services.chat.refreshAnswer(user.username);
		return this.core.services.chat.getChat(user.username);
	}

	/**
	 * Send a message to the user's agent, with the last messages and the drafts, and a token the agent calls the methods
	 * of the agent with, which ends when the chat learns that the answer ended, and after 5 minutes at the latest. Any
	 * user may call. The answer comes later, read with `getChat`. A message aiwe does not take, as when aiwe is down, not
	 * set up, or has no agent for the user, is recorded at once as failed with the reason; nothing is sent again by
	 * itself. One message at a time: a message while an answer is awaited is an `invalid_request`. Only the newest 50
	 * messages are kept.
	 */
	async sendChatMessage(token: string, input: NewChatMessage): Promise<Chat> {
		const user = this.ensureAuthenticated(token);
		await this.core.services.chat.sendMessage(user.username, input);
		return this.core.services.chat.getChat(user.username);
	}

	/**
	 * Stop the answer the user awaits, if any. Any user may call. The token of the agent ends at once; aiwe ends the
	 * answer as failed in seconds, and `getChat` shows it then. Nothing is undone: a draft already made stays.
	 */
	async stopChatAnswer(token: string): Promise<Chat> {
		const user = this.ensureAuthenticated(token);
		await this.core.services.chat.stopAnswer(user.username);
		return this.core.services.chat.getChat(user.username);
	}

	// --- Dictation ---
	// A user says a message of the chat in place of typing it: voxo turns the sound into text, which the page puts in the
	// message box. Nothing of a dictation is stored, and it writes no events.

	/**
	 * The names of the speech models a dictation can use now, in the order of voxo. Any user may call. Empty when the
	 * admin has not connected voxo, and when voxo is down or has no model: the page then offers no dictation.
	 */
	async listSpeechModels(token: string): Promise<string[]> {
		this.ensureAuthenticated(token);
		return this.core.services.dictation.listSpeechModels();
	}

	/**
	 * The page script of voxo, a JavaScript module that takes the sound of the microphone and sends it in pieces. Any
	 * user may call. Errors as `dictate`.
	 */
	async getDictationScript(token: string): Promise<string> {
		this.ensureAuthenticated(token);
		return this.core.services.dictation.getScript();
	}

	/**
	 * Turn a piece of the sound of a dictation into text. Any user may call. `query` is the query string the page script
	 * made, which names the dictation, the piece, and the model, and `sound` is the piece; both go to voxo as they are,
	 * and the answer is voxo's JSON for that script. `invalid_request` when voxo is not connected or
	 * refuses the piece, as for an unknown model; `external_service` when it fails or is not reached. Takes up to a minute
	 * while voxo loads a model.
	 */
	async dictate(token: string, query: string, sound: ArrayBuffer): Promise<string> {
		this.ensureAuthenticated(token);
		return this.core.services.dictation.dictate(query, sound);
	}

	// --- Drafts ---
	// A draft of a new task, `Draft` in models/draft.ts: its author saves it from the new task form, and the agent of the chat
	// writes it for them. Only the author sees it; `createTask` turns it into a task. A draft is named by its number,
	// `DraftNumber` in models/task.ts, among the caller's own drafts, so nobody reaches another user's. The drafts write no events.

	/** The user's drafts, last written first. Any user may call. */
	listDrafts(token: string): Draft[] {
		return this.core.services.draft.listDrafts(this.ensureAuthenticated(token).username);
	}

	/** The user's draft `draftNumber`, for the new task form. Any user may call. A missing one is a `not_found`. */
	getDraft(token: string, draftNumber: number): Draft {
		return this.core.services.draft.getDraft(this.ensureAuthenticated(token).username, draftNumber);
	}

	/**
	 * Save a new draft of the user under the user's next draft number. Any user may call. The fields left out take the defaults of `DraftFields`, so a
	 * title alone is enough. `invalid_request` as `createTask` for an unknown user, an assignee who is not an editor
	 * or a manager, a tag the tag list lacks, and two tags of one group with `onePerTask`.
	 */
	createDraft(token: string, fields: DraftFields): Draft {
		return this.core.services.draft.createDraft(this.ensureAuthenticated(token).username, fields);
	}

	/**
	 * Replace every field of the user's draft `draftNumber`, checked as `createDraft`. Any user may call. A missing one is
	 * a `not_found`. `input.createdAt` and `input.updatedAt` are the draft's times as the form read them: a draft written
	 * since, by the agent or from another device, is an `invalid_request`, and another draft that got the number of
	 * the opened one is a `not_found`; the draft stays as it is.
	 */
	updateDraft(token: string, draftNumber: number, input: DraftUpdate): Draft {
		const { createdAt, updatedAt, ...fields } = input;
		return this.core.services.draft.updateDraft(this.ensureAuthenticated(token).username, draftNumber, fields, {
			createdAt,
			updatedAt,
		});
	}

	/**
	 * Delete the user's draft `draftNumber`, also when it was written since the form read it. Any user may call. A missing
	 * one is a `not_found`, and so is another draft that got the number: `input.createdAt` is that of the opened draft.
	 */
	deleteDraft(token: string, draftNumber: number, input: DraftDelete): void {
		this.core.services.draft.deleteDraft(this.ensureAuthenticated(token).username, draftNumber, input.createdAt);
	}

	// --- The agent ---
	// Called by the agent of a user over MCP, with the token `sendChatMessage` gave it: the agent acts as that user. A
	// token that ended is an `unauthorized`.

	/** The user the agent acts for. */
	getAgentUser(agentToken: string): User {
		return this.ensureAgent(agentToken).user;
	}

	/** Every username, sorted: the people a task or a draft may name. */
	agentListUsers(agentToken: string): string[] {
		this.getAgentUser(agentToken);
		return this.core.services.user.listUsers().map((user) => user.username);
	}

	/** Every tag name, in the order of the tag list: the only tags a draft may carry. */
	agentListTags(agentToken: string): string[] {
		this.getAgentUser(agentToken);
		return this.core.services.tag.listTags().map((tag) => tag.name);
	}

	/**
	 * One page of the tasks the user is a member of that match `query`, as short rows, `AgentTaskRow` in models/agent.ts. A page
	 * past the end is empty, and so is a list for a user or a tag nobody has.
	 */
	agentListTasks(agentToken: string, query: AgentTaskListQuery): AgentTaskPage {
		const { user, view } = this.ensureAgent(agentToken);
		const { tags: tag, ...filters } = query;
		const { tasks, open, closed } = this.core.services.task.listTasks(user.username, { ...filters, tag }, AGENT_PAGE_SIZE);
		return { tasks: tasks.map((task) => view.row(task)), open, closed };
	}

	/** One page of the tasks the user is a member of that hold the words, as `searchTasks` finds them, as short rows. */
	agentSearchTasks(agentToken: string, search: AgentTaskSearch): AgentTaskPage<AgentSearchResult> {
		const { user, view } = this.ensureAgent(agentToken);
		const { words: q, tags: tag, ...filters } = search;
		const { results, open, closed } = this.core.services.search.searchTasks(
			user.username,
			{ ...filters, q, tag },
			AGENT_PAGE_SIZE,
		);
		return { tasks: results.map((result) => view.searchResult(result)), open, closed };
	}

	/**
	 * One task as it is now, with its newest comments, or those before `query.commentsBefore`, as many as fit in one
	 * answer. A task the user is not a member of and an id no task has are one `not_found`. The user's unread
	 * notifications stay.
	 */
	agentGetTask(agentToken: string, query: AgentTaskQuery): AgentTask {
		const { user, view } = this.ensureAgent(agentToken);
		const task = this.findReadableTask(user, query.taskId);
		return view.task(task, this.core.services.event.listTaskEvents(task.id), query);
	}

	/**
	 * The newest events of a task, or those before `query.eventsBefore`, as many as fit in one answer, `AgentHistoryEntry`
	 * in models/agent.ts. `not_found` as `agentGetTask`.
	 */
	agentGetTaskHistory(agentToken: string, query: AgentHistoryQuery): AgentHistory {
		const { user, view } = this.ensureAgent(agentToken);
		return view.history(this.core.services.event.listTaskEvents(this.findReadableTask(user, query.taskId).id), query);
	}

	/** The user's drafts, last written first: those the user saved by hand too. */
	agentListDrafts(agentToken: string): Draft[] {
		return this.core.services.draft.listDrafts(this.getAgentUser(agentToken).username);
	}

	/**
	 * A new draft of the user, who is its assignee when `fields` names none; null is nobody. `invalid_request` as
	 * `createTask` for an unknown user, an assignee who is not an editor or a manager, a tag the tag list lacks, and two
	 * tags of one group with `onePerTask`.
	 */
	agentCreateDraft(agentToken: string, fields: AgentNewDraft): Draft {
		const { username } = this.getAgentUser(agentToken);
		const { assignee = username } = fields;
		return this.core.services.draft.createDraft(username, { ...fields, assignee });
	}

	/**
	 * Change the given fields of the user's draft `draftNumber`; the others stay as they are, also one over a limit set
	 * since. The users, the assignee, and the tags of the whole draft are then checked as `createDraft`, so a tag deleted
	 * since is refused until `patch` drops it. A missing draft is a `not_found`. No version is compared: the last write
	 * wins.
	 */
	agentUpdateDraft(agentToken: string, draftNumber: number, patch: AgentDraftPatch): Draft {
		const { username } = this.getAgentUser(agentToken);
		const { number: _, author, createdAt, updatedAt, ...fields } = this.core.services.draft.getDraft(username, draftNumber);
		return this.core.services.draft.updateDraft(username, draftNumber, { ...fields, ...patch });
	}

	/** Delete the user's draft `draftNumber`. A missing one is a `not_found`. */
	agentDeleteDraft(agentToken: string, draftNumber: number): void {
		this.core.services.draft.deleteDraft(this.getAgentUser(agentToken).username, draftNumber);
	}

	// --- Access rules ---

	/** The user behind a live token; anyone else gets an `unauthorized`. */
	private ensureAuthenticated(token: string): User {
		const user = this.core.services.auth.getUserByToken(token);
		if (user === null) throw new AppError("unauthorized", "Not logged in");
		return user;
	}

	private ensureAdmin(token: string): User {
		const user = this.ensureAuthenticated(token);
		if (!user.isAdmin) throw new AppError("forbidden", "Only an admin can do this");
		return user;
	}

	/** The user a live token of an agent acts for, and the view that shapes the tasks for it; else an `unauthorized`. */
	private ensureAgent(agentToken: string): { user: User; view: TaskView } {
		const caller = this.core.services.chat.getAgentCaller(agentToken);
		if (caller === null) throw new AppError("unauthorized", "The token of the agent has ended");
		return { user: this.core.services.user.getUser(caller.username), view: new TaskView(caller.timeZone) };
	}

	/** The task, for a member of it; a task of others and an id no task has are one `not_found`. */
	private findReadableTask(user: User, taskId: number): Task {
		const task = this.core.services.task.getTask(taskId);
		if (!hasTaskRole(user, task, "viewer")) throw new AppError("not_found", `No task ${taskId}`);
		return task;
	}

	/** The user and the task, for a member of the task with `minRole` or a higher role; anyone else gets a `forbidden`. */
	private ensureTaskAccess(token: string, taskId: number, minRole: TaskRole): { user: User; task: Task } {
		const user = this.ensureAuthenticated(token);
		const task = this.core.services.task.getTask(taskId);
		this.ensureRole(user, task, minRole);
		return { user, task };
	}

	/** A `forbidden`, naming the role needed, unless the user has `minRole` or a higher role in the task. */
	private ensureRole(user: User, task: Task, minRole: TaskRole): void {
		if (hasTaskRole(user, task, minRole)) return;
		const holders = { viewer: "a member", editor: "an editor or a manager", manager: "a manager" };
		throw new AppError("forbidden", `Only ${holders[minRole]} of the task can do this`);
	}
}
