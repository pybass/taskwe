import { z } from "zod";
import { Timestamp } from "#shared/base.ts";
import type { ActivityEntry } from "#shared/event.ts";
import { TaskChanges, TaskEvent } from "#shared/event.ts";
import { TagName } from "#shared/tag.ts";
import { TaskTitle } from "#shared/task.ts";
import { jsonText } from "../../db/json.ts";
import { tagsJson } from "../task/models.ts";

/** A task event's columns aliased to the JSON names, qualified so a join is unambiguous; parsed with `EventRow`. */
export const EVENT_COLUMNS =
	"task_events.id, task_events.task_id AS taskId, task_events.actor_id AS actorId, task_events.changes, task_events.created_at AS createdAt";

/** A row of `EVENT_COLUMNS`; `changes` is JSON text. */
export const EventRow = TaskEvent.extend({ changes: jsonText.pipe(TaskChanges) });

/** `EVENT_COLUMNS` plus the heading fields of the `tasks` row joined as `t`. */
export const ACTIVITY_COLUMNS = `${EVENT_COLUMNS}, t.title AS taskTitle, t.closed_at AS taskClosedAt, ${tagsJson("t.id")} AS taskTags`;

/** A row of `ACTIVITY_COLUMNS` as an `ActivityEntry`. */
export const ActivityRow = EventRow.extend({
	taskTitle: TaskTitle,
	taskClosedAt: Timestamp.nullable(),
	taskTags: jsonText.pipe(z.array(TagName)),
}).transform(
	({ taskTitle, taskClosedAt, taskTags, ...event }): ActivityEntry => ({
		event,
		task: { id: event.taskId, title: taskTitle, closedAt: taskClosedAt, tags: taskTags },
	}),
);
