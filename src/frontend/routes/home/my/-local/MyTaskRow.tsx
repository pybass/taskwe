import { Text } from "@mantine/core";
import { IconMessage, IconRepeat } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import type { Task } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { dueColor } from "@/components/DueDate.tsx";
import { TagDot, useOrderedTags } from "@/components/TagBadge.tsx";
import { TaskTitle } from "@/components/TaskTitle.tsx";
import { Username } from "@/components/Username.tsx";
import { addDays, formatDueDay } from "@/utils/format.ts";
import "./my-task-row.css";

/**
 * One row of My tasks, a link to the task: the title, after the repeat icon for a repeating task; under it the
 * number, the tags, the author when it is not the user, and the comment count; the due day at the right end. No
 * assignee, since every task of the list is the user's. An overdue row has a red background. The due day is red when
 * past and orange today, as everywhere, in the text color within the week, and dimmed after. `day` is today.
 */
export function MyTaskRow({ task, day }: { task: Task; day: string }) {
	const currentUser = api.cache.useCurrentUser();
	const tags = useOrderedTags(task.tags);
	const color = task.dueDate === null ? undefined : dueColor(task.dueDate, day);
	return (
		<Link
			to="/t/$taskId"
			params={{ taskId: task.id }}
			className="my-task-row"
			data-late={task.dueDate !== null && task.dueDate < day ? "" : undefined}
		>
			<span className="my-task-row-title">
				{task.repeatDays !== null && <IconRepeat size="1em" stroke={2.2} className="my-task-row-repeat" />}
				<TaskTitle task={task} />
			</span>
			<span className="my-task-row-facts">
				<span className="my-task-row-number">#{task.id}</span>
				{tags.map((tag) => (
					<span key={typeof tag === "string" ? tag : tag.name} className="my-task-row-tag">
						<TagDot color={typeof tag === "string" ? null : tag.color} />
						{typeof tag === "string" ? tag : tag.name}
					</span>
				))}
				{task.author !== currentUser.username && (
					<span>
						by <Username username={task.author} />
					</span>
				)}
				{task.commentCount > 0 && (
					<span>
						<IconMessage size="1em" className="my-task-row-icon" />
						{task.commentCount}
					</span>
				)}
			</span>
			{task.dueDate !== null && (
				<Text
					span
					className="my-task-row-due"
					fw={color === undefined ? 500 : 600}
					c={color ?? (task.dueDate <= addDays(day, 7) ? undefined : "dimmed")}
				>
					{formatDueDay(task.dueDate, true, day)}
				</Text>
			)}
		</Link>
	);
}
