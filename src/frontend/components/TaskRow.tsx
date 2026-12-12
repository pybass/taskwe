import { Text } from "@mantine/core";
import { IconListCheck, IconMessage, IconRepeat } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { Task } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { dueColor } from "@/components/DueDate.tsx";
import { TagDot, useOrderedTags } from "@/components/TagBadge.tsx";
import { TaskTitle } from "@/components/TaskTitle.tsx";
import { Username } from "@/components/Username.tsx";
import { addDays, formatDueDay } from "@/utils/format.ts";
import "./task-row.css";

/**
 * One row of a task list, a link to the task: the title, after the repeat icon for a repeating task; under it the
 * number, the tags, the author when it is not the user, the checklist's progress, such as 2/3, and the comment count;
 * the due day at the right end. The due day of an open task is red when past and orange today, as everywhere, in the
 * text color within the week, and dimmed after; a closed task's is dimmed. `day` is today.
 *
 * My tasks leaves `assignee` off: every task there is the user's, and a late row is a red block. Every other list sets
 * it: the assignee gets a column after the due day, both columns as wide in every row so they line up, and a late row
 * keeps its red day alone, since a list of everyone's tasks would be patched with red blocks. `children` is a line
 * under all that, such as a search snippet, and `hash` points the link at a place on the task page.
 */
export function TaskRow({
	task,
	day,
	assignee = false,
	hash,
	children,
}: {
	task: Task;
	day: string;
	assignee?: boolean;
	hash?: string;
	children?: ReactNode;
}) {
	const currentUser = api.cache.useCurrentUser();
	const tags = useOrderedTags(task.tags);
	const open = task.closedAt === null;
	const color = task.dueDate === null || !open ? undefined : dueColor(task.dueDate, day);
	return (
		<Link
			to="/t/$taskId"
			params={{ taskId: task.id }}
			hash={hash}
			className="task-row"
			data-assignee={assignee ? "" : undefined}
			data-late={!assignee && open && task.dueDate !== null && task.dueDate < day ? "" : undefined}
		>
			<span className="task-row-title">
				{task.repeatDays !== null && <IconRepeat size="1em" stroke={2.2} className="task-row-repeat" />}
				<TaskTitle task={task} />
			</span>
			<span className="task-row-facts">
				<span className="task-row-number">#{task.id}</span>
				{tags.map((tag) => (
					<span key={typeof tag === "string" ? tag : tag.name} className="task-row-tag">
						<TagDot color={typeof tag === "string" ? null : tag.color} />
						{typeof tag === "string" ? tag : tag.name}
					</span>
				))}
				{task.author !== currentUser.username && (
					<span>
						by <Username username={task.author} />
					</span>
				)}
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
			{task.dueDate !== null && (
				<Text
					span
					className="task-row-due"
					fw={color === undefined ? 500 : 600}
					c={color ?? (open && task.dueDate <= addDays(day, 7) ? undefined : "dimmed")}
				>
					{formatDueDay(task.dueDate, open, day)}
				</Text>
			)}
			{assignee && task.assignee !== null && (
				<span className="task-row-assignee">
					<Username username={task.assignee === currentUser.username ? "me" : task.assignee} assignee />
				</span>
			)}
			{children !== undefined && <span className="task-row-extra">{children}</span>}
		</Link>
	);
}
