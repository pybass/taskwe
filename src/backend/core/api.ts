// Reference file: the contract of every operation, for a web route, a CLI, or a script that acts for a user.

import type { Backup, SchemaDifferences } from "#shared/backup.ts";
import type { Comment, CommentPatch } from "#shared/comment.ts";
import type { ActivityEntry, TaskEvent } from "#shared/event.ts";
import type { UnreadCount } from "#shared/notification.ts";
import type { PushConfig, PushDevice } from "#shared/push.ts";
import type { SearchPage, SearchQuery } from "#shared/search.ts";
import type { NewTag, Tag, TagPatch } from "#shared/tag.ts";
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
} from "#shared/task.ts";
import type { NewUser, PasswordChange, Setup, SetupState, User } from "#shared/user.ts";
import type { Core } from "./core.ts";
import { schemaDifferences } from "./db/structure.ts";
import { ForbiddenError, InvalidOperationError, NotFoundError, UnauthorizedError } from "./errors.ts";

/**
 * The checked door into Core. Every method but `login`, `logout`, `getSetupState`, and `setup` takes the session token
 * that `login` or `setup` returned, resolves the user behind it, checks who may act, and delegates to a service. Core trusts its caller; Api
 * trusts nobody. The access rules are stated on each method and checked by the private methods at the end; they live
 * here and nowhere else.
 *
 * - Each task has its own members, each with a role, `TaskRole` in task.ts; roles rank viewer < editor < manager: a
 *   role may do all a lower one may. On a method, "a member" is any role and "an editor" an editor or a manager. A
 *   read over many tasks, a list, a search, the activity, covers only the tasks the user is a member of. The admin
 *   flag gives no role in any task: the methods marked "admin only" are the whole of what it adds.
 * - Errors, all from errors.ts: UnauthorizedError when no live session is behind the token; ForbiddenError when the
 *   user may not act; NotFoundError for a key, an id, a name, or a number, that names nothing; InvalidOperationError
 *   when the operation would break a rule of the model, listed per method. The record an access rule is checked on is
 *   looked up first, so an unknown key is a NotFoundError even for a stranger. web/http.ts maps the four to 401, 403,
 *   404, and 400.
 * - A body arrives parsed by its schema in src/shared, which owns the format, length, and default rules; Api does not
 *   check them again.
 * - A write is one transaction: an error leaves nothing behind. Every write to a task, its members, its tags, or its
 *   comments moves the task's `updatedAt` to the write's time, unless a method says otherwise, and records one event
 *   with the user as actor (`TaskChanges` in event.ts says what each write records), and an unread notification for
 *   each user the body's `notify` names, then sends each of them a push per subscribed device, push.ts, without
 *   waiting for it. Every method is synchronous and returns the record as it is after the write.
 */
export class Api {
	constructor(private readonly core: Core) {}

	// --- Session ---

	/**
	 * Start a session. Anyone may call. Returns the user and the token to pass to every other method, or null when the
	 * username or the password is wrong, the same answer for both. The session lasts 30 days from its last use: every
	 * method that takes the token moves its expiry forward. Deletes the expired sessions of every user on the way.
	 */
	login(username: string, password: string): { user: User; token: string } | null {
		return this.core.services.session.login(username, password);
	}

	/** End the session behind the token. An unknown or expired token is a no-op: never throws. */
	logout(token: string): void {
		this.core.services.session.logout(token);
	}

	/** The user behind the token. The cheapest way to learn whether a session is still live: UnauthorizedError when not. */
	getCurrentUser(token: string): User {
		return this.ensureAuthenticated(token);
	}

	/** Whether the database has no user yet, `SetupState` in user.ts. Anyone may call, logged in or not. */
	getSetupState(): SetupState {
		return { needed: this.core.services.user.isEmpty() };
	}

	/**
	 * Create the first user, an admin, and start their session: the answer is as `login`'s. Anyone may call, but only
	 * while the database has no user; after that it is an InvalidOperationError. Whoever calls first on a fresh server
	 * becomes its admin.
	 */
	setup(input: Setup): { user: User; token: string } {
		if (!this.core.services.user.isEmpty()) throw new InvalidOperationError("The app is set up already: log in");
		const user = this.core.services.user.createUser({ ...input, isAdmin: true });
		return { user, token: this.core.services.session.createSession(user.username) };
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
	 * InvalidOperationError. The new user is a member of no task.
	 */
	createUser(token: string, input: NewUser): User {
		this.ensureAdmin(token);
		return this.core.services.user.createUser(input);
	}

	/**
	 * Set the admin flag of user `username`. Admin only. An unknown username is a NotFoundError. An admin cannot clear
	 * their own flag: InvalidOperationError. So every clear is done by another admin, who stays one, and the app always
	 * keeps at least one admin.
	 */
	setAdmin(token: string, username: string, isAdmin: boolean): User {
		const user = this.ensureAdmin(token);
		if (username === user.username && !isAdmin) throw new InvalidOperationError("You cannot clear your own admin flag");
		return this.core.services.user.setAdmin(username, isAdmin);
	}

	/**
	 * Change the password of the user behind the token. Any user may call. `input.currentPassword` must be the password
	 * in force; else InvalidOperationError, and nothing changes. Every other session of the user ends; the session behind
	 * `token` stays, so the user stays logged in. An admin who forgot theirs is reset by another admin with `setPassword`.
	 */
	changePassword(token: string, input: PasswordChange): void {
		const user = this.ensureAuthenticated(token);
		if (!this.core.services.user.checkPassword(user.username, input.currentPassword)) {
			throw new InvalidOperationError("The current password is wrong");
		}
		this.core.services.user.setPassword(user.username, input.password, token);
	}

	/**
	 * Set the password of user `username` without knowing the old one. Admin only. An unknown username is a
	 * NotFoundError. Every session of that user ends, so they are logged out everywhere; an admin who sets their own
	 * keeps the session behind `token`.
	 */
	setPassword(token: string, username: string, password: string): void {
		this.ensureAdmin(token);
		this.core.services.user.setPassword(username, password, token);
	}

	// --- Tags ---
	// One list for every user. A task carries its tags as names and keeps them after a delete; the list gives them a
	// color and a place, and a name the list does not have shows in grey. A rename follows on the tasks, no `updatedAt`.

	/** Every tag, by position, then name. Any user may call: every tag name shows to every user. */
	listTags(token: string): Tag[] {
		this.ensureAuthenticated(token);
		return this.core.services.tag.listTags();
	}

	/**
	 * Add a tag. Admin only. A name another tag has is an InvalidOperationError. Without a position it goes last. Every
	 * task that carries the name shows this tag from now on, a name in grey included.
	 */
	createTag(token: string, input: NewTag): Tag {
		this.ensureAdmin(token);
		return this.core.services.tag.createTag(input);
	}

	/**
	 * Change the given fields of the tag named `name`, exact match; the rest stay. Admin only. An unknown name is a
	 * NotFoundError; a name another tag has an InvalidOperationError. A rename renames the tag on every task that
	 * carries it, in the same write; their `updatedAt` does not move and no event is written.
	 */
	updateTag(token: string, name: string, patch: TagPatch): Tag {
		this.ensureAdmin(token);
		return this.core.services.tag.updateTag(name, patch);
	}

	/**
	 * Delete the tag named `name`, exact match. Admin only. An unknown name is a NotFoundError. The tasks keep the name,
	 * in grey from now on, untouched: no `updatedAt` change, no event; a tag of that name created later takes them back.
	 */
	deleteTag(token: string, name: string): void {
		this.ensureAdmin(token);
		this.core.services.tag.deleteTag(name);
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
	 * newest first; the My tab of the task list, which filters them and re-sorts them around the browser's day, so
	 * there is no paging.
	 * Any user may call.
	 */
	listMyTasks(token: string): Task[] {
		return this.core.services.task.listMyTasks(this.ensureAuthenticated(token).username);
	}

	/** The open tasks the user is a member of, in all and per tag, and how many are assigned to them, `TaskCounts`. Any user may call. */
	countOpenTasks(token: string): TaskCounts {
		return this.core.services.task.countOpenTasks(this.ensureAuthenticated(token).username);
	}

	/** The task shown at /t/{id}. A member of the task. An id no task has is a NotFoundError: an id is never given twice. */
	getTask(token: string, taskId: number): Task {
		return this.ensureTaskAccess(token, taskId, "viewer").task;
	}

	/**
	 * The task behind a mention, `#42` or a `/t/42` URL in a body or a comment: its title and whether it is closed, for
	 * the link a page renders. Any user may call. A task the user is not a member of and an id no task has are one
	 * NotFoundError, so a mention tells a stranger nothing. The one read where a stranger gets no ForbiddenError.
	 */
	getTaskMention(token: string, taskId: number): TaskMention {
		const user = this.ensureAuthenticated(token);
		const task = this.core.services.task.getTask(taskId);
		if (!hasTaskRole(user, task, "viewer")) throw new NotFoundError(`No task ${taskId}`);
		return { id: task.id, title: task.title, closedAt: task.closedAt };
	}

	/**
	 * Create a task with the next id. Any user may call: the user is its author and a manager of it, whatever
	 * `input.members` says, and the other users listed are members with the roles listed. The fields left out take the
	 * defaults of `NewTask` (task.ts). InvalidOperationError for an unknown user, an assignee who is not an editor or a
	 * manager of the new task, or a tag name the tag list does not have. `notify` names who gets an unread notification
	 * of this write: members of the task, never the user, else InvalidOperationError; the server adds nobody.
	 */
	createTask(token: string, input: NewTask): Task {
		return this.core.services.task.createTask(this.ensureAuthenticated(token).username, input);
	}

	/**
	 * The one write of task `taskId`: apply `patch` in one transaction, at one time, as the user. An editor of the task,
	 * on an open or a closed task; a `members` list that differs from the task's needs a manager, and the same list
	 * sent again changes nothing. The fields given change, the rest stay: `tags` adds and removes names on the set the
	 * task carries at the write, see `TaskPatch`; `dueDate: null` and `assignee: null` clear them; a new
	 * `repeatDays` keeps the dones and null drops them. `members` replaces the member list: a list without a manager
	 * or with an unknown user is an InvalidOperationError, and an assignee the new list leaves out or makes a viewer is
	 * cleared in the same write, unless `assignee` picks another user; the current assignee sent again does not
	 * keep them. A user taken off the list no longer reads the task, the caller included. A new assignee must be an
	 * editor or a manager of the task after the write, else
	 * InvalidOperationError. `closed: true` sets `closedAt` to the write's time and keeps every other field, the due
	 * date and the repeat included; `closed: false` clears it; a task already so is an InvalidOperationError.
	 * `recordRepeatDone` puts a done by the user, at the write's time, first in `repeatDones`, keyed by the event of
	 * this write, and takes `dueDate` as the next due day; a closed task or one that does not repeat is an
	 * InvalidOperationError. `comment` adds a comment by the user at the write's time, after the changes, with the
	 * task's next number. `checklist` adds, renames, removes, and reorders items on the list the task has at the write, see
	 * `TaskPatch`: a renamed item the task does not have is a NotFoundError, and a list with two items of one text an
	 * InvalidOperationError. A patch that changes nothing and adds no comment is an InvalidOperationError, whatever
	 * `notify` holds; `updatedAt` moves on every write. `notify` follows the rule of `createTask`, against the members
	 * after the write.
	 */
	updateTask(token: string, taskId: number, patch: TaskPatch): Task {
		const { user, task } = this.ensureTaskAccess(token, taskId, "editor");
		if (patch.members !== undefined && !sameMembers(patch.members, task.members)) this.ensureRole(user, task, "manager");
		return this.core.services.task.updateTask(user.username, taskId, patch);
	}

	/**
	 * Remove the done `eventId`, the id of the event that recorded it, from task `taskId`, a mistaken press. An editor
	 * of the task, not only the doer. The due date stays where it is. A closed task is an InvalidOperationError; an
	 * unknown done, or a task that does not repeat, a NotFoundError.
	 */
	removeRepeatDone(token: string, taskId: number, eventId: number): Task {
		const { user } = this.ensureTaskAccess(token, taskId, "editor");
		return this.core.services.task.removeRepeatDone(user.username, taskId, eventId);
	}

	/**
	 * Tick or untick the checklist item `text` of task `taskId`: a write of its own, outside `updateTask`, with its own
	 * event, that notifies nobody, like a comment edit. An editor of the task, on an open or a closed task. An item the
	 * task does not have, such as one renamed a moment ago, is a NotFoundError; an item already in that state an
	 * InvalidOperationError, as a write that changes nothing.
	 */
	setChecklistItemChecked(token: string, taskId: number, text: string, checked: boolean): Task {
		const { user } = this.ensureTaskAccess(token, taskId, "editor");
		return this.core.services.task.setChecklistItemChecked(user.username, taskId, text, checked);
	}

	/**
	 * One page of the tasks the user is a member of that match `query`, `SearchQuery` in search.ts. Any user may call.
	 * Searches the current title, body, and comments, never the history in the events. A page past the end is empty.
	 */
	searchTasks(token: string, query: SearchQuery): SearchPage {
		return this.core.services.search.searchTasks(this.ensureAuthenticated(token).username, query);
	}

	// --- Events ---

	/**
	 * The events of task `taskId`, `TaskEvent` in event.ts, oldest first, no paging. A member of the task. The comments
	 * are read through them: no operation returns a comment row but `updateComment`.
	 */
	listTaskEvents(token: string, taskId: number): TaskEvent[] {
		this.ensureTaskAccess(token, taskId, "viewer");
		return this.core.services.event.listTaskEvents(taskId);
	}

	/**
	 * The Activity page: the newest 300 events over the tasks the user is a member of, each with its task as
	 * it is now, `ActivityEntry` in event.ts, newest first. Any user may call.
	 */
	listActivity(token: string): ActivityEntry[] {
		return this.core.services.event.listActivity(this.ensureAuthenticated(token).username);
	}

	// --- Notifications ---

	/**
	 * The user's unread notifications: the events others chose to tell them about, `notify` on `createTask` and
	 * `updateTask`, each with its task as it is now, `ActivityEntry` in event.ts, newest first, no paging. Only over the
	 * tasks the user is a member of now: taken off a task's list, the user loses its rows from view until added back.
	 * Any user may call.
	 */
	listUnreadNotifications(token: string): ActivityEntry[] {
		return this.core.services.notification.listUnreadNotifications(this.ensureAuthenticated(token).username);
	}

	/** How many tasks `listUnreadNotifications` would show, `UnreadCount` in notification.ts. Any user may call. */
	countUnreadTasks(token: string): UnreadCount {
		return { tasks: this.core.services.notification.countUnreadTasks(this.ensureAuthenticated(token).username) };
	}

	/**
	 * Delete the user's unread notifications on task `taskId` up to and including event `upToEventId`; a newer event
	 * stays unread. Any user may call, on their own rows only: no role is checked, and a task or an event the user
	 * cannot see is a no-op, never an error.
	 */
	markTaskRead(token: string, taskId: number, upToEventId: number): void {
		const user = this.ensureAuthenticated(token);
		this.core.services.notification.markTaskRead(user.username, taskId, upToEventId);
	}

	/** Delete every unread notification of the user, the hidden ones included. Any user may call. */
	markAllNotificationsRead(token: string): void {
		const user = this.ensureAuthenticated(token);
		this.core.services.notification.markAllNotificationsRead(user.username);
	}

	// --- Comments ---

	/**
	 * Replace the text of comment `number` of task `taskId`; a comment is added through `updateTask`, never deleted. Its
	 * author only, while still an editor of the task: a manager or an admin who is not the author gets a ForbiddenError,
	 * and so does an author who is now a viewer or no longer a member. Allowed on a closed task. An unknown task or
	 * number is a NotFoundError; the same text as now an InvalidOperationError, as a write that changes nothing. The
	 * task's `updatedAt` moves.
	 */
	updateComment(token: string, taskId: number, number: number, patch: CommentPatch): Comment {
		const user = this.ensureCommentAuthor(token, taskId, number);
		return this.core.services.comment.updateComment(user.username, taskId, number, patch);
	}

	// --- Backup ---

	/**
	 * A backup of the whole database: `VACUUM INTO` a new file in `backups/` under the data path, named by the current
	 * UTC second, `Backup` in backup.ts. Admin only. Consistent while the server runs: a write waits for the copy.
	 * Nothing in the database changes. InvalidOperationError on an in-memory database. InvalidOperationError too for a second
	 * backup within the same second: the name is taken. `restoreBackup` puts a backup back.
	 */
	createBackup(token: string): Backup {
		this.ensureAdmin(token);
		return this.core.services.backup.createBackup();
	}

	/**
	 * Save `content` as the backup file `name`, a `BackupName` in backup.ts, and list it as any other. Admin only. The
	 * file is read first, `BackupInfo` in backup.ts: one that gives no info is refused and not kept. InvalidOperationError for a refused file, a name that is taken, or an in-memory database.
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
	 * resolves: any other, a path included, is a NotFoundError. InvalidOperationError on an in-memory database.
	 */
	getBackupPath(token: string, name: string): string {
		this.ensureAdmin(token);
		return this.core.services.backup.getBackupPath(name);
	}

	/**
	 * Rename the backup file `name` from `listBackups` to `newName`, a `BackupName` in backup.ts. Admin only. The old
	 * name stops resolving. The answer is the renamed backup.
	 * NotFoundError for a name not in the list. InvalidOperationError when a file named `newName` exists, or on an
	 * in-memory database.
	 */
	renameBackup(token: string, name: string, newName: string): Backup {
		this.ensureAdmin(token);
		return this.core.services.backup.renameBackup(name, newName);
	}

	/**
	 * Replace the database with the backup file `name` from `listBackups`, in this order: the file is checked, a backup
	 * of the current database is made as by `createBackup`, and the file is copied over `taskwe.db` and reopened. Admin
	 * only. The answer is the backup made before the swap. Every session ends, this one and those in the file included,
	 * and the users log in again with the passwords of the file. NotFoundError for a name not in the list.
	 * InvalidOperationError for a file that is not a SQLite database, fails its integrity check, or has a schema version
	 * other than this build's; nothing is changed then, and no backup is made.
	 */
	restoreBackup(token: string, name: string): Backup {
		this.ensureAdmin(token);
		return this.core.services.backup.restoreBackup(name);
	}

	/** Remove the backup file `name` from `listBackups`. Admin only. NotFoundError for a name not in the list. */
	deleteBackup(token: string, name: string): void {
		this.ensureAdmin(token);
		this.core.services.backup.deleteBackup(name);
	}

	/**
	 * How the live database differs from the schema this build makes, `SchemaDifferences` in backup.ts, empty when it
	 * matches: the version, and every table, index, trigger, or constraint missing, extra, or different, after a
	 * migration or an edit by hand on the host. Admin only. Read on each call from the database's catalog; the rows
	 * are not read.
	 */
	checkSchema(token: string): SchemaDifferences {
		this.ensureAdmin(token);
		return schemaDifferences(this.core.db);
	}

	// --- Push ---

	/** The server's VAPID public key, `PushConfig` in push.ts, to subscribe with. Any user may call. */
	getPushConfig(token: string): PushConfig {
		this.ensureAuthenticated(token);
		return { vapidPublicKey: this.core.services.push.getVapidKeys().publicKey };
	}

	/**
	 * Bind the browser's push subscription, `PushDevice` in push.ts, to the caller's session, over any earlier one: a
	 * session holds at most one, and it goes with the session, on logout, a password change, or expiry, or earlier
	 * through `removePushSubscription`. Sent on every load of the app, so a new session gets the browser's
	 * subscription. Any user may call.
	 */
	setPushSubscription(token: string, device: PushDevice): void {
		this.ensureAuthenticated(token);
		this.core.services.session.setPushSubscription(token, device);
	}

	/** Take the push subscription off the caller's session, when the user turns push off on the device. Any user may call. */
	removePushSubscription(token: string): void {
		this.ensureAuthenticated(token);
		this.core.services.session.removePushSubscription(token);
	}

	// --- Access rules ---

	/** The user behind a live token; anyone else gets an UnauthorizedError. */
	private ensureAuthenticated(token: string): User {
		const user = this.core.services.session.getUserByToken(token);
		if (user === null) throw new UnauthorizedError("Not logged in");
		return user;
	}

	private ensureAdmin(token: string): User {
		const user = this.ensureAuthenticated(token);
		if (!user.isAdmin) throw new ForbiddenError("Only an admin can do this");
		return user;
	}

	/** The user and the task, for a member of the task with `minRole` or a higher role; anyone else gets a ForbiddenError. */
	private ensureTaskAccess(token: string, taskId: number, minRole: TaskRole): { user: User; task: Task } {
		const user = this.ensureAuthenticated(token);
		const task = this.core.services.task.getTask(taskId);
		this.ensureRole(user, task, minRole);
		return { user, task };
	}

	/** A ForbiddenError, naming the role needed, unless the user has `minRole` or a higher role in the task. */
	private ensureRole(user: User, task: Task, minRole: TaskRole): void {
		if (hasTaskRole(user, task, minRole)) return;
		const holders = { viewer: "a member", editor: "an editor or a manager", manager: "a manager" };
		throw new ForbiddenError(`Only ${holders[minRole]} of the task can do this`);
	}

	/** A comment write is its author's, while still an editor of the task. */
	private ensureCommentAuthor(token: string, taskId: number, number: number): User {
		const user = this.ensureAuthenticated(token);
		const task = this.core.services.task.getTask(taskId);
		// The role first: a 404 before it would tell anyone how many comments the task has.
		this.ensureRole(user, task, "editor");
		const comment = this.core.services.comment.getComment(taskId, number);
		if (comment.author !== user.username) throw new ForbiddenError("Only the author can change a comment");
		return user;
	}
}
