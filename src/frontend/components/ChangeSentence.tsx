import { Fragment, type ReactNode } from "react";
import type { AdminEvent, Event } from "#shared/event.ts";
import type { TaskMember } from "#shared/task.ts";
import { formatRepeat, formatShortDate } from "@/utils/format.ts";
import { DueDate } from "./DueDate.tsx";
import { TagMarks } from "./TagMarks.tsx";
import { Username } from "./Username.tsx";

/** The two edits whose versions a page may be able to show. */
type TextEditKey = "body" | "commentEdited";

type Part = { key: string; node: ReactNode };

function assigned(assignee: string): ReactNode {
	return (
		<>
			assigned it to <Username username={assignee} assignee />
		</>
	);
}

function assigneeChange({ from, to }: { from: string | null; to: string | null }): ReactNode {
	if (to === null) return <>unassigned {from !== null && <Username username={from} />}</>;
	if (from === null) return assigned(to);
	return (
		<>
			reassigned it from <Username username={from} /> to <Username username={to} assignee />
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
	edited,
	removed,
	order,
	checked,
	unchecked,
}: {
	added: string[];
	edited: { from: string; to: string }[];
	removed: string[];
	order?: string[];
	checked?: string[];
	unchecked?: string[];
}): Part[] {
	const parts: Part[] = [];
	if (checked !== undefined) parts.push({ key: "checklistChecked", node: <>checked {quoted(checked)}</> });
	if (unchecked !== undefined) parts.push({ key: "checklistUnchecked", node: <>unchecked {quoted(unchecked)}</> });
	if (added.length > 0) parts.push({ key: "checklistAdded", node: <>added {quoted(added)} to the checklist</> });
	if (edited.length > 0) {
		parts.push({
			key: "checklistEdited",
			node: (
				<>
					renamed{" "}
					{edited.map(({ from, to }, index) => (
						<Fragment key={from}>
							{index > 0 && ", "}
							<q>{from}</q> to <q>{to}</q>
						</Fragment>
					))}
				</>
			),
		});
	}
	if (removed.length > 0) parts.push({ key: "checklistRemoved", node: <>removed {quoted(removed)} from the checklist</> });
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

/** "#name", a tag as every page shows it, for a sentence. */
function tagMark(name: string): ReactNode {
	return <TagMarks tags={[name]} />;
}

/** The pieces of an event of a tag, a user, or a restore. */
function describeAdmin(event: AdminEvent): Part[] {
	switch (event.kind) {
		case "tag.created":
			return [{ key: "tag", node: <>created the tag {tagMark(event.changes.name)}</> }];
		case "tag.updated": {
			const { tag, name, color, position } = event.changes;
			const current = name?.to ?? tag;
			const parts: Part[] = [];
			if (name !== undefined)
				parts.push({
					key: "name",
					node: (
						<>
							renamed the tag {name.from} to {tagMark(name.to)}
						</>
					),
				});
			if (color !== undefined) {
				parts.push({
					key: "color",
					node: color.to === null ? <>took the color off {tagMark(current)}</> : <>recolored {tagMark(current)}</>,
				});
			}
			if (position !== undefined) {
				parts.push({
					key: "position",
					node: (
						<>
							moved {tagMark(current)} from position {position.from} to {position.to}
						</>
					),
				});
			}
			return parts;
		}
		case "tag.deleted":
			return [{ key: "tag", node: <>deleted the tag {event.changes.tag}</> }];
		case "user.created":
			return [
				{
					key: "user",
					node:
						event.changes.username === event.actor ? (
							"set up the app as its first admin"
						) : (
							<>
								added the user <Username username={event.changes.username} />
								{event.changes.isAdmin && " as an admin"}
							</>
						),
				},
			];
		case "user.updated":
			return [
				{
					key: "user",
					node: event.changes.isAdmin.to ? (
						<>
							made <Username username={event.changes.username} /> an admin
						</>
					) : (
						<>
							took the admin flag from <Username username={event.changes.username} />
						</>
					),
				},
			];
		case "user.passwordChanged":
			return [
				{
					key: "user",
					node:
						event.changes.username === event.actor ? (
							"changed their password"
						) : (
							<>
								set the password of <Username username={event.changes.username} />
							</>
						),
				},
			];
		case "backup.restored":
			return [{ key: "backup", node: <>restored the backup {event.changes.file}</> }];
	}
}

/**
 * The pieces of the sentence, one per change, in the order of the keys in the event's `changes`. A comment is
 * "commented" unless `comment` is false, where the page shows the text itself. With `brief` a creation is only
 * "created the task", without what was set with it.
 */
function describe(event: Event, link: (key: TextEditKey, text: string) => ReactNode, comment: boolean, brief: boolean): Part[] {
	const parts: Part[] = [];
	switch (event.kind) {
		case "task.created": {
			const { changes } = event;
			parts.push({ key: "created", node: "created the task" });
			if (brief) break;
			// The author is always a member of a new task: only the others are news.
			const others = changes.members.filter((member) => member.username !== event.actor);
			if (others.length > 0) parts.push({ key: "members", node: <>shared it with {withRoles(others)}</> });
			if (changes.assignee !== null) parts.push({ key: "assignee", node: assigned(changes.assignee) });
			if (changes.tags.length > 0) {
				parts.push({
					key: "tags",
					node: (
						<>
							tagged it <TagMarks tags={changes.tags} />
						</>
					),
				});
			}
			if (changes.dueDate !== null) {
				parts.push({
					key: "dueDate",
					node: (
						<>
							set the due date to <DueDate day={changes.dueDate} />
						</>
					),
				});
			}
			if (changes.repeatDays !== null) {
				parts.push({ key: "repeatDays", node: `set it to repeat ${formatRepeat(changes.repeatDays)}` });
			}
			if (changes.checklist.length > 0) {
				parts.push({ key: "checklist", node: <>made a checklist of {quoted(changes.checklist)}</> });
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
			} = event.changes;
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
				if (tags.added.length > 0) {
					parts.push({
						key: "tagsAdded",
						node: (
							<>
								added <TagMarks tags={tags.added} />
							</>
						),
					});
				}
				if (tags.removed.length > 0) {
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
			if (repeatDoneRecorded !== undefined) parts.push({ key: "repeatDoneRecorded", node: "marked it done" });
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
 * Nothing for a write whose only change is a comment left out. An event of a tag, a user, or a restore reads the same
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
