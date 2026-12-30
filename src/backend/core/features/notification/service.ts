import { z } from "zod";
import type { ActivityEntry } from "#shared/models/event.ts";
import type { Core } from "../../core.ts";
import { ACTIVITY_COLUMNS, ActivityRow } from "../event/models.ts";
import { READABLE_TASKS } from "../task/models.ts";

/** The unread rows of `$username` with their event and task `t`, over the tasks the user is a member of now. */
const UNREAD_FROM = `FROM notifications n JOIN events ON events.id = n.event_id JOIN tasks t ON t.id = events.task_id
	WHERE n.username = $username AND t.id IN (${READABLE_TASKS})`;

/** Owner of the `notifications` table: one row per user and event while unread. The rules are in models/notification.ts. */
export class NotificationService {
	constructor(private readonly core: Core) {}

	/** One unread row per user for the event; call inside the transaction that recorded it. The caller keeps the actor out and names each user once. */
	recordNotifications(eventId: number, usernames: string[]): void {
		const insert = this.core.db.query("INSERT INTO notifications (username, event_id) VALUES ($username, $eventId)");
		for (const username of usernames) insert.run({ username, eventId });
	}

	/** The user's unread events over the tasks they read now, each with its task, newest first. */
	listUnreadNotifications(username: string): ActivityEntry[] {
		return z
			.array(ActivityRow)
			.parse(this.core.db.query(`SELECT ${ACTIVITY_COLUMNS} ${UNREAD_FROM} ORDER BY n.event_id DESC`).all({ username }));
	}

	/** How many tasks the user reads now have unread events for them. */
	countUnreadTasks(username: string): number {
		const { tasks } = z
			.object({ tasks: z.int() })
			.parse(this.core.db.query(`SELECT count(DISTINCT t.id) AS tasks ${UNREAD_FROM}`).get({ username }));
		return tasks;
	}

	/**
	 * Delete the user's unread rows on the task up to and including `upToEventId`; a newer event stays unread. On a task
	 * the user does not read now, the rows stay, hidden.
	 */
	markTaskRead(username: string, taskId: number, upToEventId: number): void {
		this.core.db
			.query(
				`DELETE FROM notifications WHERE username = $username
				AND event_id IN (SELECT id FROM events WHERE task_id = $taskId AND id <= $upToEventId)
				AND $taskId IN (${READABLE_TASKS})`,
			)
			.run({ username, taskId, upToEventId });
	}

	/** Delete every unread row of the user, the hidden ones of tasks they no longer read included. */
	markAllNotificationsRead(username: string): void {
		this.core.db.query("DELETE FROM notifications WHERE username = $username").run({ username });
	}
}
