import { Fragment, type ReactNode } from "react";
import type { z } from "zod";
import type { AdminEvent, Event, TaskUpdatedData } from "#shared/models/event.ts";
import type { TaskMember } from "#shared/models/task.ts";
import { TagGroupMark, TagMark, TagMarks } from "@/components/tag/TagMarks.tsx";
import { DueDate } from "@/components/task/DueDate.tsx";
import { Username } from "@/components/user/Username.tsx";
import { formatRepeat, formatShortDate } from "@/utils/format.ts";

/** The two edits whose versions a page may be able to show. */
type TextEditKey = "body" | "commentEdited";

type Part = { key: string; node: ReactNode };

function assigned(assignee: string): ReactNode {
	return (
		<>
			assigned it to <Username username={assignee} />
		</>
	);
}

function assigneeChange({ from, to }: { from: string | null; to: string | null }): ReactNode {
	if (to === null) return <>unassigned {from !== null && <Username username={from} />}</>;
	if (from === null) return assigned(to);
	return (
		<>
			reassigned it from <Username username={from} /> to <Username username={to} />
		</>
	);
}

/** "alice as editor, bob as viewer": users with their roles, for a sentence. */
function withRoles(members: TaskMember[]): ReactNode {
	return members.map((member, index) => (
		<Fragment key={member.username}>
			{index > 0 && ", "}
			<Username username={member.username} /> as {member.role}
		</Fragment>
	));
}

/** `"a", "b"`: checklist items quoted, for a sentence. */
function quoted(texts: string[]): ReactNode {
	return texts.map((text, index) => (
		<Fragment key={text}>
			{index > 0 && ", "}
			<q>{text}</q>
		</Fragment>
	));
}

/** The pieces of a checklist change, one per kind: the items ticked, unticked, added, renamed, and removed, and a new order. */
function checklistChange({
	added,
	renamed,
	removed,
	order,
	checked,
	unchecked,
}: NonNullable<z.infer<typeof TaskUpdatedData>["checklist"]>): Part[] {
	const parts: Part[] = [];
	if (checked !== undefined) parts.push({ key: "checklistChecked", node: <>checked {quoted(checked)}</> });
	if (unchecked !== undefined) parts.push({ key: "checklistUnchecked", node: <>unchecked {quoted(unchecked)}</> });
	if (added !== undefined) parts.push({ key: "checklistAdded", node: <>added {quoted(added)} to the checklist</> });
	if (renamed !== undefined) {
		parts.push({
			key: "checklistRenamed",
			node: (
				<>
					renamed{" "}
					{renamed.map(({ from, to }, index) => (
						<Fragment key={from}>
							{index > 0 && ", "}
							<q>{from}</q> to <q>{to}</q>
						</Fragment>
					))}
				</>
			),
		});
	}
	if (removed !== undefined) parts.push({ key: "checklistRemoved", node: <>removed {quoted(removed)} from the checklist</> });
	if (order !== undefined) parts.push({ key: "checklistOrder", node: <>reordered the checklist</> });
	return parts;
}

/** The pieces of a member list change: who was added, who was taken off, and whose role changed. */
function membersChange(from: TaskMember[], to: TaskMember[]): Part[] {
	const parts: Part[] = [];
	const added = to.filter((member) => !from.some((old) => old.username === member.username));
	const removed = from.filter((member) => !to.some((now) => now.username === member.username));
	const changed = to.filter((member) => from.some((old) => old.username === member.username && old.role !== member.role));
	if (added.length > 0) parts.push({ key: "membersAdded", node: <>shared it with {withRoles(added)}</> });
	if (removed.length > 0) {
		parts.push({
			key: "membersRemoved",
			node: (
				<>
					took{" "}
					{removed.map((member, index) => (
						<Fragment key={member.username}>
							{index > 0 && ", "}
							<Username username={member.username} />
						</Fragment>
					))}{" "}
					off it
				</>
			),
		});
	}
	if (changed.length > 0) {
		parts.push({
			key: "membersChanged",
			node: (
				<>
					made{" "}
					{changed.map((member, index) => (
						<Fragment key={member.username}>
							{index > 0 && ", "}
							<Username username={member.username} /> {member.role === "editor" ? "an" : "a"} {member.role}
						</Fragment>
					))}
				</>
			),
		});
	}
	return parts;
}

/** The piece of a tag's event that says which group the tag `name` went to; null is no group. */
function tagGroupChange(name: string, { from, to }: { from: string | null; to: string | null }): ReactNode {
	if (to === null)
		return (
			<>
				took <TagMark name={name} /> out of the group {from !== null && <TagGroupMark name={from} />}
			</>
		);
	if (from === null)
		return (
			<>
				put <TagMark name={name} /> in the group <TagGroupMark name={to} />
			</>
		);
	return (
		<>
			moved <TagMark name={name} /> from the group <TagGroupMark name={from} /> to <TagGroupMark name={to} />
		</>
	);
}

/** The pieces of an event of a tag, a group of tags, a user, or a restore. */
function describeAdmin(event: AdminEvent): Part[] {
	switch (event.kind) {
		case "tag.created":
			return [
				{
					key: "tag",
					node: (
						<>
							created the tag <TagMark name={event.data.name} />
							{event.data.groupName !== null && (
								<>
									{" "}
									in the group <TagGroupMark name={event.data.groupName} />
								</>
							)}
						</>
					),
				},
			];
		case "tag.updated": {
			const { name, renamedTo, groupName, color, position } = event.data;
			const current = renamedTo ?? name;
			const parts: Part[] = [];
			if (renamedTo !== undefined)
				parts.push({
					key: "name",
					node: (
						<>
							renamed the tag {name} to <TagMark name={renamedTo} />
						</>
					),
				});
			if (groupName !== undefined) parts.push({ key: "group", node: tagGroupChange(current, groupName) });
			if (color !== undefined) {
				parts.push({
					key: "color",
					node:
						color.to === null ? (
							<>
								took the color off <TagMark name={current} />
							</>
						) : (
							<>
								recolored <TagMark name={current} />
							</>
						),
				});
			}
			if (position !== undefined) {
				parts.push({
					key: "position",
					node: (
						<>
							moved <TagMark name={current} /> from position {position.from} to {position.to}
						</>
					),
				});
			}
			return parts;
		}
		case "tag.deleted":
			return [{ key: "tag", node: <>deleted the tag {event.data.name}</> }];
		case "tagGroup.created":
			return [
				{
					key: "group",
					node: (
						<>
							created the tag group <TagGroupMark name={event.data.name} />
							{event.data.onePerTask && ", one tag per task"}
							{event.data.clearOnClose && ", cleared on close"}
						</>
					),
				},
			];
		case "tagGroup.updated": {
			const { name, renamedTo, icon, position, onePerTask, clearOnClose } = event.data;
			const mark = <TagGroupMark name={renamedTo ?? name} />;
			const parts: Part[] = [];
			if (renamedTo !== undefined) {
				parts.push({
					key: "name",
					node: (
						<>
							renamed the tag group {name} to {mark}
						</>
					),
				});
			}
			if (icon !== undefined)
				parts.push({
					key: "icon",
					node: (
						<>
							changed the icon of the tag group {mark} from {icon.from} to {icon.to}
						</>
					),
				});
			if (position !== undefined) {
				parts.push({
					key: "position",
					node: (
						<>
							moved the tag group {mark} from position {position.from} to {position.to}
						</>
					),
				});
			}
			if (onePerTask !== undefined) {
				parts.push({
					key: "onePerTask",
					node: (
						<>
							turned {onePerTask.to ? "on" : "off"} "one tag per task" for the tag group {mark}
						</>
					),
				});
			}
			if (clearOnClose !== undefined) {
				parts.push({
					key: "clearOnClose",
					node: (
						<>
							turned {clearOnClose.to ? "on" : "off"} "clear on close" for the tag group {mark}
						</>
					),
				});
			}
			return parts;
		}
		case "tagGroup.deleted":
			return [{ key: "group", node: <>deleted the tag group {event.data.name}</> }];
		case "user.created":
			return [
				{
					key: "user",
					node:
						event.data.username === event.actor ? (
							"set up the app as its first admin"
						) : (
							<>
								added the user <Username username={event.data.username} />
								{event.data.isAdmin && " as an admin"}
							</>
						),
				},
			];
		case "user.updated":
			return [
				{
					key: "user",
					node: event.data.isAdmin.to ? (
						<>
							made <Username username={event.data.username} /> an admin
						</>
					) : (
						<>
							took the admin flag from <Username username={event.data.username} />
						</>
					),
				},
			];
		case "user.passwordChanged":
			return [
				{
					key: "user",
					node:
						event.data.username === event.actor ? (
							"changed their password"
						) : (
							<>
								set the password of <Username username={event.data.username} />
							</>
						),
				},
			];
		case "backup.restored":
			return [{ key: "backup", node: <>restored the backup {event.data.name}</> }];
	}
}

/**
 * The pieces of the sentence, one per change, in the order of the keys in the event's `data`. A comment is
 * "commented" unless `comment` is false, where the page shows the text itself. With `brief` a creation is only
 * "created the task", without what was set with it.
 */
function describe(event: Event, link: (key: TextEditKey, text: string) => ReactNode, comment: boolean, brief: boolean): Part[] {
	const parts: Part[] = [];
	switch (event.kind) {
		case "task.created": {
			const { data } = event;
			parts.push({ key: "created", node: "created the task" });
			if (brief) break;
			// The author is always a member of a new task: only the others are news.
			const others = data.members.filter((member) => member.username !== event.actor);
			if (others.length > 0) parts.push({ key: "members", node: <>shared it with {withRoles(others)}</> });
			if (data.assignee !== null) parts.push({ key: "assignee", node: assigned(data.assignee) });
			if (data.tags.length > 0) {
				parts.push({
					key: "tags",
					node: (
						<>
							tagged it <TagMarks tags={data.tags} />
						</>
					),
				});
			}
			if (data.dueDate !== null) {
				parts.push({
					key: "dueDate",
					node: (
						<>
							set the due date to <DueDate day={data.dueDate} />
						</>
					),
				});
			}
			if (data.repeatDays !== null) {
				parts.push({ key: "repeatDays", node: `set it to repeat ${formatRepeat(data.repeatDays)}` });
			}
			if (data.checklist.length > 0) {
				parts.push({ key: "checklist", node: <>made a checklist of {quoted(data.checklist)}</> });
			}
			break;
		}
		case "task.updated": {
			const {
				closedAt,
				title,
				body,
				members,
				assignee,
				dueDate,
				tags,
				repeatDays,
				checklist,
				repeatDonesRemoved,
				repeatDoneRecorded,
				commentAdded,
				commentEdited,
			} = event.data;
			if (closedAt !== undefined)
				parts.push({ key: "closedAt", node: closedAt.to !== null ? "closed the task" : "reopened the task" });
			if (title !== undefined) {
				parts.push({
					key: "title",
					node: (
						<>
							changed the title from <q>{title.from}</q> to <q>{title.to}</q>
						</>
					),
				});
			}
			if (body !== undefined) parts.push({ key: "body", node: link("body", "edited the description") });
			if (members !== undefined) parts.push(...membersChange(members.from, members.to));
			if (assignee !== undefined) parts.push({ key: "assignee", node: assigneeChange(assignee) });
			if (dueDate !== undefined) {
				if (dueDate.to === null) parts.push({ key: "dueDate", node: "removed the due date" });
				else if (dueDate.from === null) {
					parts.push({
						key: "dueDate",
						node: (
							<>
								set the due date to <DueDate day={dueDate.to} />
							</>
						),
					});
				} else {
					parts.push({
						key: "dueDate",
						node: (
							<>
								changed the due date from <DueDate day={dueDate.from} /> to <DueDate day={dueDate.to} />
							</>
						),
					});
				}
			}
			if (tags !== undefined) {
				if (tags.added !== undefined) {
					parts.push({
						key: "tagsAdded",
						node: (
							<>
								added <TagMarks tags={tags.added} />
							</>
						),
					});
				}
				if (tags.removed !== undefined) {
					parts.push({
						key: "tagsRemoved",
						node: (
							<>
								removed <TagMarks tags={tags.removed} />
							</>
						),
					});
				}
			}
			if (repeatDays !== undefined) {
				if (repeatDays.to === null) parts.push({ key: "repeatDays", node: "removed the repeat" });
				else if (repeatDays.from === null) {
					parts.push({ key: "repeatDays", node: `set it to repeat ${formatRepeat(repeatDays.to)}` });
				} else {
					parts.push({
						key: "repeatDays",
						node: `changed the repeat from ${formatRepeat(repeatDays.from)} to ${formatRepeat(repeatDays.to)}`,
					});
				}
			}
			if (checklist !== undefined) parts.push(...checklistChange(checklist));
			if (repeatDonesRemoved !== undefined) {
				parts.push({
					key: "repeatDonesRemoved",
					node: (
						<>
							removed the{" "}
							{repeatDonesRemoved.map((done, index) => (
								<Fragment key={done.eventId}>
									{index > 0 && ", "}
									done of {formatShortDate(done.doneAt)} by <Username username={done.actor} />
								</Fragment>
							))}
						</>
					),
				});
			}
			if (repeatDoneRecorded !== undefined) {
				// The done's day only when it is not the line's own day. Then it is before today, so `formatShortDate` shows a
				// date, never a time.
				const doneAt = event.data.repeatDoneAt;
				const earlier = doneAt !== undefined && new Date(doneAt).toDateString() !== new Date(event.createdAt).toDateString();
				parts.push({
					key: "repeatDoneRecorded",
					node: earlier ? `marked it done on ${formatShortDate(doneAt)}` : "marked it done",
				});
			}
			if (commentAdded !== undefined && comment) parts.push({ key: "commentAdded", node: "commented" });
			if (commentEdited !== undefined) parts.push({ key: "commentEdited", node: link("commentEdited", "edited a comment") });
			break;
		}
		default:
			parts.push(...describeAdmin(event));
	}
	return parts;
}

type Props = {
	event: Event;
	/** Wraps the words of an edit whose versions the page can show; plain text without it. */
	link?: (key: TextEditKey, text: string) => ReactNode;
	/** Whether a comment the write added is named as "commented"; false where the comment itself follows. */
	comment?: boolean;
	/** A creation as "created the task" alone, for a feed whose title line shows the task as it is. */
	brief?: boolean;
};

/**
 * What an event changed, as the words after the actor's name: one piece per change, joined with commas and "and".
 * Nothing for a write whose only change is a comment left out. An event of a tag, a group, a user, or a restore reads the same
 * way, for the admin's events page.
 */
export function ChangeSentence({ event, link = (_key, text) => text, comment = true, brief = false }: Props) {
	const parts = describe(event, link, comment, brief);
	return parts.map((part, index) => (
		<Fragment key={part.key}>
			{index > 0 && (index === parts.length - 1 ? " and " : ", ")}
			{part.node}
		</Fragment>
	));
}
