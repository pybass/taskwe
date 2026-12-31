import { ActionIcon, Box, Group, Stack, Text } from "@mantine/core";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import { type ReactNode, useState } from "react";
import { TASK_ROLES, type Task } from "#shared/models/task.ts";
import { TagMarks } from "@/components/tag/TagMarks.tsx";
import { DueDate } from "@/components/task/DueDate.tsx";
import { Username } from "@/components/user/Username.tsx";
import { formatRepeat, formatShortDate } from "@/utils/format.ts";

function Property({ label, children }: { label: string; children: ReactNode }) {
	return (
		<Group gap="sm" wrap="nowrap" align="baseline">
			<Text size="xs" c="dimmed" w="6.25em" style={{ flexShrink: 0 }}>
				{label}
			</Text>
			<Box fz="sm">{children}</Box>
		</Group>
	);
}

/**
 * The sidebar of a task, read-only: every change goes through the update form. Wider than a phone it is a column of
 * labelled rows, the tags in one wrapping line, a member per line, and the author and the times as rows of their own at
 * the end. On a phone it comes above the body, so it starts as one line of the values that matter to act, each telling
 * what it is by its own mark; a chevron swaps the line for the full rows, which also name what each mark is.
 */
export function TaskProperties({ task }: { task: Task }) {
	const [expanded, setExpanded] = useState(false);
	// "Unassigned" is a state worth a glance, so it stays on the short line like a name.
	const assignee = <Username username={task.assignee} />;
	const dueDate =
		task.dueDate === null && task.repeatDays === null ? undefined : (
			<>
				{task.dueDate === null ? (
					<Text span inherit c="dimmed">
						None
					</Text>
				) : (
					<DueDate day={task.dueDate} repeats={task.repeatDays !== null} current={task.closedAt === null} />
				)}
				{task.repeatDays !== null && (
					<Text span inherit c="dimmed">
						{" · "}
						{formatRepeat(task.repeatDays)}
					</Text>
				)}
			</>
		);
	// Three groups set apart by space alone: what to act on, who is in the task, and the task's record.
	const rows = (
		<Stack gap="lg">
			<Stack gap="xs">
				<Property label="Assignee">{assignee}</Property>
				{dueDate !== undefined && <Property label="Due date">{dueDate}</Property>}
				{task.repeatDones[0] !== undefined && (
					<Property label="Last done">
						{formatShortDate(task.repeatDones[0].doneAt)} by <Username username={task.repeatDones[0].actor} />
					</Property>
				)}
				{task.tags.length > 0 && (
					<Property label="Tags">
						<TagMarks tags={task.tags} />
					</Property>
				)}
			</Stack>
			{/* One list, a name per line with its role after it, highest role first; the sort is stable, so the names keep
			    the list's order within a role. */}
			<Property label="Members">
				<Stack gap={0}>
					{[...task.members]
						.sort((a, b) => TASK_ROLES.indexOf(b.role) - TASK_ROLES.indexOf(a.role))
						.map((member) => (
							<span key={member.username}>
								<Username username={member.username} />
								<Text span size="xs" c="dimmed" ml="xs">
									{member.role}
								</Text>
							</span>
						))}
				</Stack>
			</Property>
			{/* The author, then a row per time in the order they happen; closing is an update, so Closed never comes after
			    Updated. No status: the title shows it. */}
			<Stack gap="xs">
				<Property label="Author">
					<Username username={task.author} />
				</Property>
				<Property label="Created">{formatShortDate(task.createdAt)}</Property>
				{task.closedAt !== null && <Property label="Closed">{formatShortDate(task.closedAt)}</Property>}
				<Property label="Updated">{formatShortDate(task.updatedAt)}</Property>
			</Stack>
		</Stack>
	);
	return (
		<>
			<Box visibleFrom="sm" w={280}>
				{rows}
			</Box>
			{/* The chevron keeps the right end of the first line in both states, so the toggle never moves. */}
			<Group hiddenFrom="sm" gap="xs" wrap="nowrap" align="flex-start">
				<Box flex={1} style={{ minWidth: 0 }}>
					{expanded ? (
						rows
					) : (
						// One gap for all: each value carries its own mark, the tags their #, so they stay apart at that distance.
						<Group gap={8} fz="xs" align="center">
							{assignee}
							{dueDate !== undefined && <span>{dueDate}</span>}
							<TagMarks tags={task.tags} />
						</Group>
					)}
				</Box>
				<ActionIcon variant="subtle" color="gray" size="sm" onClick={() => setExpanded((value) => !value)}>
					{expanded ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
				</ActionIcon>
			</Group>
		</>
	);
}
