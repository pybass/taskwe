import { ActionIcon, Box, Group, Stack, Text } from "@mantine/core";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import { Fragment, type ReactNode, useState } from "react";
import type { Task } from "#shared/task.ts";
import { DueDate } from "@/components/DueDate.tsx";
import { TagDot, TaskTags, useOrderedTags } from "@/components/TagBadge.tsx";
import { Username } from "@/components/Username.tsx";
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
 * labelled rows, the members a row per role, and the author and the times in dimmed lines at the end. On a phone it
 * comes above the body, so it starts as one line of the values that matter to act, each telling what it is by its own
 * mark; a chevron swaps the line for the full rows, which also name what each mark is.
 */
export function TaskProperties({ task }: { task: Task }) {
	const [expanded, setExpanded] = useState(false);
	const tags = useOrderedTags(task.tags);
	// "Unassigned" is a state worth a glance, so it stays on the short line like a name.
	const assignee = <Username username={task.assignee} assignee />;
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
						{/* A dot and the name, in a line that wraps by whole tags; a name the tag list lacks is grey. */}
						<Group style={{ gap: "2px var(--mantine-spacing-sm)" }}>
							{tags.map((tag) =>
								typeof tag === "string" ? (
									<Group key={tag} gap={8} wrap="nowrap" c="dimmed">
										<TagDot color={null} />
										{tag}
									</Group>
								) : (
									<Group key={tag.name} gap={8} wrap="nowrap">
										<TagDot color={tag.color} />
										{tag.name}
									</Group>
								),
							)}
						</Group>
					</Property>
				)}
			</Stack>
			{/* The members by role, highest first, a row per role that has any; the names keep the list's order. */}
			<Stack gap="xs">
				{(
					[
						["manager", "Managers"],
						["editor", "Editors"],
						["viewer", "Viewers"],
					] as const
				).map(([role, label]) => {
					const members = task.members.filter((member) => member.role === role);
					return (
						members.length > 0 && (
							<Property key={role} label={label}>
								{members.map((member, index) => (
									<Fragment key={member.username}>
										{index > 0 && ", "}
										<Username username={member.username} />
									</Fragment>
								))}
							</Property>
						)
					);
				})}
			</Stack>
			{/* A line per time, in the order they happen; closing is an update, so Closed never comes after Updated. No
			    status: the title shows it. */}
			<Stack gap={0} fz="xs" c="dimmed">
				<span>
					Created by <Username username={task.author} />, {formatShortDate(task.createdAt)}
				</span>
				{task.closedAt !== null && <span>Closed {formatShortDate(task.closedAt)}</span>}
				<span>Updated {formatShortDate(task.updatedAt)}</span>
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
						// One gap for all: tight enough that the tag pills read as a group, and each other value carries its own
						// mark, so they stay apart at that distance too.
						<Group gap={8} fz="xs" align="center">
							{assignee}
							{dueDate !== undefined && <span>{dueDate}</span>}
							<TaskTags tags={task.tags} />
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
