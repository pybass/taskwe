import { Text } from "@mantine/core";
import { IconAlignLeft, IconListCheck, IconMessage, IconRepeat } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { Task } from "#shared/task.ts";
import { dueColor } from "@/components/DueDate.tsx";
import { TagMarks } from "@/components/TagMarks.tsx";
import { TaskTitle } from "@/components/TaskTitle.tsx";
import { Username } from "@/components/Username.tsx";
import { addDays, formatDueDay } from "@/utils/format.ts";
import "./task-row.css";

/**
 * One row of a task list, a link to the task, in two lines. The number and the title on one line, the title cut short
 * when long, with a mark when it has a description, and the tags under them as `TagMarks`. Right of the title the
 * checklist's progress, such as 2/3, and the comment count. At the right edge the assignee, not the author, so with the
 * plain icon, nothing when nobody holds the task, the user too by name; under it the due day, after the repeat icon
 * for a repeating task. The due day of an open task is red when past and orange today, as everywhere, in the text color
 * within the week, and dimmed after; a closed task's is dimmed. `day` is today. On a phone the number and the title wrap
 * as one text over the whole width, and under them one grey line that never wraps: the assignee, the due day in its
 * color, the counts, and the tags, cut at the edge.
 *
 * `lateRow`, for Mine, makes a late row a red block; a list of everyone's tasks keeps the red day alone, since it
 * would be patched with red blocks. `children` is a line under all that, such as a search snippet, and `hash` points
 * the link at a place on the task page.
 */
export function TaskRow({
	task,
	day,
	lateRow = false,
	hash,
	children,
}: {
	task: Task;
	day: string;
	lateRow?: boolean;
	hash?: string;
	children?: ReactNode;
}) {
	const open = task.closedAt === null;
	const color = task.dueDate === null || !open ? undefined : dueColor(task.dueDate, day);
	return (
		<Link
			to="/t/$taskId"
			params={{ taskId: task.id }}
			hash={hash}
			className="task-row"
			data-late={lateRow && open && task.dueDate !== null && task.dueDate < day ? "" : undefined}
		>
			<span className="task-row-title" title={task.title}>
				<span className="task-row-number">#{task.id}</span>
				<span className="task-row-title-text">
					<TaskTitle task={task} />
				</span>
				{task.body !== "" && <IconAlignLeft size="0.85em" className="task-row-body" />}
			</span>
			{/* The facts in the phone's order of importance; wider, each takes its place in the grid. */}
			<span className="task-row-people">{task.assignee !== null && <Username username={task.assignee} />}</span>
			<Text
				span
				inherit
				className="task-row-due"
				fw={color === undefined ? 500 : 600}
				c={color ?? (open && task.dueDate !== null && task.dueDate <= addDays(day, 7) ? undefined : "dimmed")}
			>
				{task.repeatDays !== null && <IconRepeat size="1em" stroke={2.2} className="task-row-repeat" />}
				{task.dueDate !== null && formatDueDay(task.dueDate, open, day)}
			</Text>
			<span className="task-row-counts">
				{task.checklist.length > 0 && (
					<span>
						<IconListCheck size="1em" className="task-row-icon" />
						{task.checklist.filter((item) => item.checked).length}/{task.checklist.length}
					</span>
				)}
				{task.commentCount > 0 && (
					<span>
						<IconMessage size="1em" className="task-row-icon" />
						{task.commentCount}
					</span>
				)}
			</span>
			<span className="task-row-tags">
				<TagMarks tags={task.tags} />
			</span>
			{children !== undefined && <span className="task-row-extra">{children}</span>}
		</Link>
	);
}
