import { ActionIcon, Box, Divider, Group, Stack, Text } from "@mantine/core";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import { type ReactNode, useState } from "react";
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
 * labelled rows, the members with their roles among them, and the author and the times under a line. On a phone it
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
	const rows = (
		<>
			<Property label="Assignee">{assignee}</Property>
			{dueDate !== undefined && <Property label="Due date">{dueDate}</Property>}
			{task.repeatDones[0] !== undefined && (
				<Property label="Last done">
					{formatShortDate(task.repeatDones[0].doneAt)} by <Username username={task.repeatDones[0].actor} />
				</Property>
			)}
			{task.tags.length > 0 && (
				<Property label="Tags">
					{/* A dot and the name per line, as in My tasks; a name the tag list lacks is grey. */}
					<Stack gap={2}>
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
					</Stack>
				</Property>
			)}
			<Property label="Members">
				<Stack gap={2}>
					{task.members.map((member) => (
						<span key={member.username}>
							<Username username={member.username} />
							<Text span inherit c="dimmed">
								{" "}
								{member.role}
							</Text>
						</span>
					))}
				</Stack>
			</Property>
			{/* The record of the task, who made it and when it changed, sits apart from what it holds. */}
			<Divider />
			<Property label="Author">
				<Username username={task.author} />
			</Property>
			{/* No status row: the title shows it. The times go in the order they happen; closing is an update, so Closed
			    never comes after Updated. */}
			<Property label="Created">{formatShortDate(task.createdAt)}</Property>
			{task.closedAt !== null && <Property label="Closed">{formatShortDate(task.closedAt)}</Property>}
			<Property label="Updated">{formatShortDate(task.updatedAt)}</Property>
		</>
	);
	return (
		<>
			<Stack visibleFrom="sm" w={280} gap="sm">
				{rows}
			</Stack>
			{/* The chevron keeps the right end of the first line in both states, so the toggle never moves. */}
			<Group hiddenFrom="sm" gap="xs" wrap="nowrap" align="flex-start">
				<Box flex={1} style={{ minWidth: 0 }}>
					{expanded ? (
						<Stack gap="xs">{rows}</Stack>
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
