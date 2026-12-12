import { z } from "zod";
import { type ActivityEntry, AdminEvent, type Event, type TaskEvent } from "#shared/event.ts";
import type { Core } from "../../core.ts";
import { READABLE_TASKS } from "../task/models.ts";
import { ACTIVITY_COLUMNS, ActivityRow, AdminEventRow, EVENT_COLUMNS, TaskEventRow } from "./models.ts";

/** `Omit` applied to each member of a union, so the result stays a union that narrows on `kind`. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** An event to record: the database gives the id. */
export type NewEvent = DistributiveOmit<Event, "id">;
/** A task event to record: what the task service writes and the push service describes. */
export type NewTaskEvent = DistributiveOmit<TaskEvent, "id">;

/** The kinds the admin's events page lists: every kind that is not a task's. */
const ADMIN_KINDS = JSON.stringify(AdminEvent.options.map((option) => option.shape.kind.value));

/** Owner of the `events` table. Rows are never updated; a task's go with it. */
export class EventService {
	constructor(private readonly core: Core) {}

	/** The newest 300 events of the tasks `username` reads, each with its task, newest first. */
	listActivity(username: string): ActivityEntry[] {
		return z.array(ActivityRow).parse(
			this.core.db
				.query(
					`SELECT ${ACTIVITY_COLUMNS} FROM events JOIN tasks t ON t.id = events.task_id
					WHERE t.id IN (${READABLE_TASKS})
					ORDER BY events.id DESC LIMIT 300`,
				)
				.all({ username }),
		);
	}

	/** The events of a task, oldest first. */
	listTaskEvents(taskId: number): TaskEvent[] {
		return z
			.array(TaskEventRow)
			.parse(
				this.core.db
					.query(`SELECT ${EVENT_COLUMNS} FROM events WHERE events.task_id = $taskId ORDER BY events.id`)
					.all({ taskId }),
			);
	}

	/** Every event of a tag, a user, or a restore, newest first. */
	listAdminEvents(): AdminEvent[] {
		return z
			.array(AdminEventRow)
			.parse(
				this.core.db
					.query(
						`SELECT ${EVENT_COLUMNS} FROM events WHERE kind IN (SELECT value FROM json_each($kinds)) ORDER BY events.id DESC`,
					)
					.all({ kinds: ADMIN_KINDS }),
			);
	}

	/**
	 * Insert one event and return its id; call inside the transaction of the write it records, with the write's time.
	 * The one insert point of an event.
	 */
	recordEvent(event: NewEvent): number {
		const { lastInsertRowid } = this.core.db
			.query(
				"INSERT INTO events (kind, task_id, actor, changes, created_at) VALUES ($kind, $taskId, $actor, $changes, $createdAt)",
			)
			.run({
				kind: event.kind,
				taskId: event.taskId,
				actor: event.actor,
				changes: JSON.stringify(event.changes),
				createdAt: event.createdAt,
			});
		return Number(lastInsertRowid);
	}
}
