import { isLightColor, Text, useMantineTheme } from "@mantine/core";
import { IconAlignLeft, IconArrowRight, IconHash, IconListCheck, IconMessage, IconRepeat } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { Task } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { dueColor } from "@/components/DueDate.tsx";
import { useOrderedTags } from "@/components/TagBadge.tsx";
import { TaskTitle } from "@/components/TaskTitle.tsx";
import { Username } from "@/components/Username.tsx";
import { addDays, formatDueDay } from "@/utils/format.ts";
import "./task-row.css";

/**
 * One row of a task list, a link to the task, in three columns of two lines. The task: the title on one line, cut
 * short when long, with a mark when it has a description, and the tags under it, each a # icon and the name, as in the
 * menu: grey, or in the tag's color and bold; a name the tag list lacks has no #. The people: the author, an arrow,
 * and the assignee, or the assignee alone when the author holds the task, "Unassigned" when nobody does, the user
 * named "me"; under them the checklist's progress, such as 2/3, and the comment count. The due day, after the repeat
 * icon for a repeating task, over the number. The due day of an open task is red when past and orange today, as
 * everywhere, in the text color within the week, and dimmed after; a closed task's is dimmed. `day` is today. On a
 * phone, two lines: the title, wrapped, and the due day; under them one grey line of the number, the tags, the people,
 * and the counts.
 *
 * `lateRow`, for My tasks, makes a late row a red block; a list of everyone's tasks keeps the red day alone, since it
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
	const currentUser = api.cache.useCurrentUser();
	// Its luminance threshold, the one a Badge's `autoContrast` uses, tells a tag color too light to be text.
	const theme = useMantineTheme();
	const tags = useOrderedTags(task.tags);
	const open = task.closedAt === null;
	const color = task.dueDate === null || !open ? undefined : dueColor(task.dueDate, day);
	const shown = (username: string) => (username === currentUser.username ? "me" : username);
	return (
		<Link
			to="/t/$taskId"
			params={{ taskId: task.id }}
			hash={hash}
			className="task-row"
			data-late={lateRow && open && task.dueDate !== null && task.dueDate < day ? "" : undefined}
		>
			<span className="task-row-title" title={task.title}>
				<span className="task-row-title-text">
					<TaskTitle task={task} />
				</span>
				{task.body !== "" && <IconAlignLeft size="0.85em" className="task-row-body" />}
			</span>
			{/* In the order of the phone's grey line; wider, each part takes its own place in the grid. */}
			<span className="task-row-facts">
				<span className="task-row-number">#{task.id}</span>
				<span className="task-row-tags">
					{tags.map((tag) =>
						typeof tag === "string" ? (
							<span key={tag} className="task-row-tag" data-unknown="">
								{tag}
							</span>
						) : tag.color === null ? (
							<span key={tag.name} className="task-row-tag">
								<IconHash size="1em" stroke={2} className="task-row-hash" />
								{tag.name}
							</span>
						) : (
							<span
								key={tag.name}
								className="task-row-tag"
								data-colored=""
								// A light color, such as yellow, would not read as text: the name is then in the text color, the # alone in the tag's.
								style={{ color: isLightColor(tag.color, theme.luminanceThreshold) ? "var(--mantine-color-text)" : tag.color }}
							>
								<IconHash size="1em" stroke={2.75} className="task-row-hash" style={{ color: tag.color }} />
								{tag.name}
							</span>
						),
					)}
				</span>
				<span className="task-row-people">
					{task.author !== task.assignee && (
						<>
							<span className="task-row-author">
								<Username username={shown(task.author)} />
							</span>
							<IconArrowRight size="0.85em" className="task-row-arrow" />
						</>
					)}
					<Username username={task.assignee === null ? null : shown(task.assignee)} assignee />
				</span>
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
			</span>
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
			{children !== undefined && <span className="task-row-extra">{children}</span>}
		</Link>
	);
}
