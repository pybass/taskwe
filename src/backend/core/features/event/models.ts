import { z } from "zod";
import { ActivityEntry, AdminEvent, TaskEvent } from "#shared/event.ts";
import { jsonText } from "../../db/json.ts";
import { tagsJson } from "../task/models.ts";

/** An event's columns aliased to the JSON names, qualified so a join is unambiguous; parsed with the rows below. */
export const EVENT_COLUMNS =
	"events.id, events.kind, events.task_id AS taskId, events.actor, events.changes, events.created_at AS createdAt";

/** A row of `EVENT_COLUMNS` before its kind is checked: `changes` is JSON text. */
const EventColumns = z.object({
	id: z.unknown(),
	kind: z.unknown(),
	taskId: z.unknown(),
	actor: z.unknown(),
	changes: jsonText,
	createdAt: z.unknown(),
});

/** A row of `EVENT_COLUMNS` as a `TaskEvent`: an event of another kind fails the parse. */
export const TaskEventRow = EventColumns.pipe(TaskEvent);
/** A row of `EVENT_COLUMNS` as an `AdminEvent`: a task's event fails the parse. */
export const AdminEventRow = EventColumns.pipe(AdminEvent);

/** `EVENT_COLUMNS` plus the heading fields of the `tasks` row joined as `t`. */
export const ACTIVITY_COLUMNS = `${EVENT_COLUMNS}, t.title AS taskTitle, t.closed_at AS taskClosedAt, ${tagsJson("t.id")} AS taskTags`;

/** A row of `ACTIVITY_COLUMNS` as an `ActivityEntry`. */
export const ActivityRow = EventColumns.extend({ taskTitle: z.unknown(), taskClosedAt: z.unknown(), taskTags: jsonText })
	.transform(({ taskTitle, taskClosedAt, taskTags, ...event }) => ({
		event,
		task: { id: event.taskId, title: taskTitle, closedAt: taskClosedAt, tags: taskTags },
	}))
	.pipe(ActivityEntry);
