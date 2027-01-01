import { Box, Button, CloseButton, Group, Menu, Paper, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import {
	IconAlignLeft,
	IconCalendar,
	IconCheck,
	IconChevronDown,
	IconCircle,
	IconCircleCheck,
	IconCircleDot,
	IconListCheck,
	IconMarkdown,
	IconPencil,
	IconRepeat,
	IconTag,
	IconTrash,
	IconUser,
	IconUsers,
	IconX,
} from "@tabler/icons-react";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useReducer, useRef, useState } from "react";
import { z } from "zod";
import { stored } from "#shared/base.ts";
import {
	canBeAssignee,
	hasTaskRole,
	NewTask,
	RepeatDays,
	sameMembers,
	type Task,
	type TaskMember,
	type TaskPatch,
} from "#shared/models/task.ts";
import { api } from "@/api/index.ts";
import { NotifyUsersPicker } from "@/components/notification/NotifyUsersPicker.tsx";
import { TagsField } from "@/components/tag/TagsField.tsx";
import { type ChecklistDraftItem, ChecklistEditor, checklistChange, checklistDraft } from "@/components/task/ChecklistEditor.tsx";
import { DueDateFields, type DueDateValue } from "@/components/task/DueDateEditor.tsx";
import { TaskMembersEditor } from "@/components/task/TaskMembersEditor.tsx";
import { DayInput } from "@/components/ui/DayInput.tsx";
import { ErrorMessage } from "@/components/ui/ErrorMessage.tsx";
import { UserSelect } from "@/components/user/UserSelect.tsx";
import { zodResolver } from "@/lib/form.ts";
import { addDays, formatDay, formatShortDate, localNoon, today } from "@/utils/format.ts";
import { COMMENT_PLACEHOLDER } from "./ComposerFold.tsx";
import { pendingRemovals } from "./DoneRemoval.tsx";
import { MarkdownEditor } from "./MarkdownEditor.tsx";
import { type ChecklistTicks, pendingTicks } from "./TaskChecklist.tsx";

/** A comment a pencil loaded into the box: its number and its text when loaded. */
export type CommentEdit = { number: number; body: string };

// The menu and the rows keep this order whatever the order of the picks: the frequent changes first, the text last.
// The icon is for the menu; the status one depends on the task. `dones` is never in the menu: the trash icons in the
// activity open it.
type TaskField = "status" | "done" | "dones" | "assignee" | "tags" | "dueDate" | "members" | "checklist" | "title" | "body";
const FIELDS: { name: TaskField; label: string; icon: typeof IconPencil }[] = [
	{ name: "status", label: "Status", icon: IconCircleCheck },
	{ name: "done", label: "Done", icon: IconRepeat },
	{ name: "dones", label: "Dones", icon: IconTrash },
	{ name: "assignee", label: "Assignee", icon: IconUser },
	{ name: "tags", label: "Tags", icon: IconTag },
	{ name: "dueDate", label: "Due date", icon: IconCalendar },
	{ name: "members", label: "Members", icon: IconUsers },
	{ name: "checklist", label: "Checklist", icon: IconListCheck },
	{ name: "title", label: "Title", icon: IconPencil },
	{ name: "body", label: "Description", icon: IconAlignLeft },
];
const MENU_ICON_PROPS = { size: 16, color: "var(--mantine-color-dimmed)" };

// The comment may be empty: that means none. The title and the body follow the create rules.
const Values = NewTask.pick({ title: true, body: true }).extend({ comment: z.string().trim().max(10_000) });

/** The form's starting values from the task as the server last answered it. */
function formValues(task: Task) {
	return {
		title: task.title,
		body: task.body,
		assignee: task.assignee,
		tags: task.tags,
		comment: "",
	};
}

/**
 * The one write of the task page. By default a plain comment box and two buttons. "Change" is the constructor: each
 * item adds one row, the close or reopen, the assignee, the due date, the tags, the members for a manager, the
 * checklist, the title, the description, and the Done of a repeating task. Three drafts of this form start on the
 * page, which owns them: a tick, `ticks`, shows in the checklist row; a done marked by its trash icon,
 * `removedDones`, shows in the dones row; each without the menu, and the row's close drops it. A comment's pencil,
 * `commentEdit`, loads the comment into the box, marked "Editing comment #3", whose close drops the edit and empties
 * the box; while it edits, the write adds no new comment. "Update" sends the rows, the drafts, and the comment as one
 * patch, so one press is one change; it is disabled while the form is empty. Until the write ends the page takes no
 * input, since its success clears the form and the drafts. "Update" is the only submit button,
 * always: a close, a reopen, or a done is a row, never a second button that sends. "Change" also holds "Formatting",
 * which swaps the comment box for the markdown editor. The notify picker sits next to "Change"; an edit ticks nobody.
 * `onTouched` reports whether anything is typed, picked, or opened, so a fold knows what a fold would lose;
 * `onBoxDirty` whether the box holds text a pencil would replace; `onSent` fires after a successful write, so the fold
 * can close.
 */
export function TaskUpdateForm({
	task,
	ticks,
	onTicks,
	removedDones,
	onRemovedDones,
	commentEdit,
	onCommentEdit,
	onBoxDirty,
	onTouched,
	onSent,
}: {
	task: Task;
	ticks: ChecklistTicks;
	onTicks: (ticks: ChecklistTicks) => void;
	removedDones: number[];
	onRemovedDones: (eventIds: number[]) => void;
	commentEdit: CommentEdit | null;
	onCommentEdit: (edit: CommentEdit | null) => void;
	onBoxDirty: (dirty: boolean) => void;
	onTouched: (touched: boolean) => void;
	onSent: () => void;
}) {
	const users = api.user.useUsers();
	const tagNames = api.tag.useTags().map((tag) => tag.name);
	const currentUser = api.auth.useCurrentUser();
	const navigate = useNavigate();
	const manages = hasTaskRole(currentUser, task, "manager");
	const updateMutation = api.task.useUpdateTask(task, currentUser.username);
	// A comment is a short message, so the box starts plain; the editor is a pick, for this form's life.
	const [formatting, setFormatting] = useState(false);
	// The form is uncontrolled, so a change does not render; the buttons need the values, hence the tick.
	const [, tick] = useReducer((n: number) => n + 1, 0);
	const form = useForm({
		mode: "uncontrolled",
		initialValues: formValues(task),
		// An untouched title or body is not sent, so one that breaks today's rules must not stop the write: its row may be
		// closed, and the error would not show.
		validate: (values): Record<string, string> => {
			const initial = form.getInitialValues();
			const untouched = [values.title === initial.title && "title", values.body === initial.body && "body"];
			return Object.fromEntries(Object.entries(zodResolver(Values)(values)).filter(([field]) => !untouched.includes(field)));
		},
		onValuesChange: tick,
	});
	const paperRef = useRef<HTMLDivElement>(null);
	// A pencil loads its comment into the box, at once or when the fold opens with it, once per pencil click: the
	// effect runs on every render, since `setFieldValue` changes with the inline `validate`. After the render: the box
	// remounts with the value set.
	const loadedEdit = useRef<CommentEdit | null>(null);
	useEffect(() => {
		if (commentEdit === loadedEdit.current) return;
		loadedEdit.current = commentEdit;
		if (commentEdit === null) return;
		form.setFieldValue("comment", commentEdit.body);
		setTimeout(() => paperRef.current?.querySelector("textarea")?.focus());
	}, [commentEdit, form.setFieldValue]);
	// The due date, the done, and the members live outside the form: their editors are controlled. `saved` is the
	// value of the last save.
	const [saved, setSaved] = useState<DueDateValue>({ dueDate: task.dueDate, invalidDay: false, repeatDays: task.repeatDays });
	const [dueDate, setDueDate] = useState(saved);
	const [dueDateError, setDueDateError] = useState<string | undefined>(undefined);
	const [nextDue, setNextDue] = useState<string | null>(null);
	// Text in the next due field that is not a day: the null must not pass as "not picked yet" only.
	const [nextDueInvalid, setNextDueInvalid] = useState(false);
	const [nextDueError, setNextDueError] = useState<string | undefined>(undefined);
	// The day the work was done; null while the field is empty or not a day. Until the user types a next due day, it
	// follows this day plus the repeat days.
	const [doneDay, setDoneDay] = useState<string | null>(null);
	const [doneError, setDoneError] = useState<string | undefined>(undefined);
	const [nextDueTyped, setNextDueTyped] = useState(false);
	const [savedMembers, setSavedMembers] = useState(task.members);
	const [members, setMembers] = useState(task.members);
	const [shown, setShown] = useState<TaskField[]>([]);
	// The items when the checklist row opened, and the rows that edit them. The patch is the difference between the two,
	// so an item another user adds or ticks in the meantime stays.
	const [checklistBase, setChecklistBase] = useState<string[]>([]);
	const [checklist, setChecklist] = useState<ChecklistDraftItem[]>([]);
	// Fixed when the status row opens: a refetch after another user's close must not turn a Close into a Reopen.
	const [closing, setClosing] = useState(false);
	// Picking a new assignee or adding a member ticks them; the user may untick. Never the user: the picker does not show
	// them. Not part of `changes`: a pick alone does not make the form dirty.
	const [notify, setNotify] = useState<string[]>([]);
	const tickNotify = (username: string) => {
		if (username !== currentUser.username)
			setNotify((usernames) => (usernames.includes(username) ? usernames : [...usernames, username]));
	};
	form.watch("assignee", ({ value }) => {
		if (value !== null && value !== form.getInitialValues().assignee) tickNotify(value);
	});
	// The pick the list cleared, until the user picks in the assignee row: closing the members row puts it back.
	const listCleared = useRef<string | null>(null);
	// A list that drops the assignee picked, or makes them a viewer, clears the pick: the server would refuse it, or
	// clear the current assignee on its own.
	const changeMembers = (next: TaskMember[]) => {
		for (const member of next) if (!members.some((old) => old.username === member.username)) tickNotify(member.username);
		const assignee = form.getValues().assignee;
		if (assignee !== null && !canBeAssignee(next, assignee)) {
			listCleared.current = assignee;
			form.setFieldValue("assignee", null);
		}
		setMembers(next);
	};
	// While the members row is closed, the list follows the task as the server last sent it, so a later edit starts
	// from another manager's change instead of undoing it.
	const membersOpen = shown.includes("members");
	useEffect(() => {
		if (membersOpen) return;
		setSavedMembers(task.members);
		setMembers(task.members);
	}, [task.members, membersOpen]);
	const rowRefs = useRef<Partial<Record<TaskField, HTMLDivElement | null>>>({});
	/** Add the row and put the cursor in it. */
	const show = (field: TaskField) => {
		// The next due day the days suggest, computed here in the user's own day; the server never computes a date.
		if (field === "done" && task.repeatDays !== null) {
			setNextDue(addDays(today(), task.repeatDays));
			setDoneDay(today());
		}
		if (field === "status") setClosing(task.closedAt === null);
		if (field === "checklist") {
			const texts = task.checklist.map((item) => item.text);
			setChecklistBase(texts);
			setChecklist(checklistDraft(texts));
		}
		setShown((fields) => [...fields, field]);
		setTimeout(() => rowRefs.current[field]?.querySelector<HTMLElement>("input, textarea")?.focus());
	};
	/** Take the row away and put its value back. */
	const hide = (field: TaskField) => {
		setShown((fields) => fields.filter((name) => name !== field));
		if (field === "checklist") onTicks(new Map());
		if (field === "dones") onRemovedDones([]);
		if (field === "title") form.setFieldValue("title", form.getInitialValues().title);
		if (field === "body") form.setFieldValue("body", form.getInitialValues().body);
		if (field === "assignee") {
			form.setFieldValue("assignee", form.getInitialValues().assignee);
			listCleared.current = null;
		}
		if (field === "tags") form.setFieldValue("tags", form.getInitialValues().tags);
		if (field === "members") {
			setMembers(savedMembers);
			// The assignee the list cleared comes back with the list, unless the user picked one in its own row.
			const assignee = form.getValues().assignee;
			if (!shown.includes("assignee")) form.setFieldValue("assignee", form.getInitialValues().assignee);
			else if (assignee === null && listCleared.current !== null && canBeAssignee(savedMembers, listCleared.current))
				form.setFieldValue("assignee", listCleared.current);
			else if (assignee !== null && !canBeAssignee(savedMembers, assignee)) form.setFieldValue("assignee", null);
			listCleared.current = null;
		}
		if (field === "dueDate") {
			setDueDate(saved);
			setDueDateError(undefined);
		}
		if (field === "done") {
			setNextDue(null);
			setNextDueInvalid(false);
			setNextDueError(undefined);
			setDoneError(undefined);
			setNextDueTyped(false);
		}
	};

	const values = form.getValues();
	const initial = form.getInitialValues();
	// Untouched repeat days are not sent either, so days that break today's rule must not stop the write.
	const repeatRule = dueDate.repeatDays === saved.repeatDays ? stored(RepeatDays) : RepeatDays;
	const repeatDays = dueDate.repeatDays === null ? null : repeatRule.safeParse(dueDate.repeatDays);
	// What the user changed since the last save; an untouched field is not sent, so it cannot undo another's edit.
	const changes: Omit<TaskPatch, "notify"> = {};
	if (values.title !== initial.title) changes.title = values.title;
	if (values.body !== initial.body) changes.body = values.body;
	if (values.assignee !== initial.assignee) changes.assignee = values.assignee;
	const tagsAdded = values.tags.filter((name) => !initial.tags.includes(name));
	const tagsRemoved = initial.tags.filter((name) => !values.tags.includes(name));
	if (tagsAdded.length > 0 || tagsRemoved.length > 0) changes.tags = { added: tagsAdded, removed: tagsRemoved };
	if (!sameMembers(members, savedMembers)) changes.members = members;
	if (dueDate.dueDate !== saved.dueDate) changes.dueDate = dueDate.dueDate;
	const ticked = pendingTicks(task, ticks);
	const checklistPatch = shown.includes("checklist") ? checklistChange(checklistBase, checklist) : undefined;
	// The server rejects a tick on an item the same patch removes.
	const sentTicks = ticked.filter((item) => !checklistPatch?.removed.includes(item.text));
	if (checklistPatch !== undefined || sentTicks.length > 0) {
		changes.checklist = {
			added: [],
			renamed: [],
			removed: [],
			...checklistPatch,
			checked: sentTicks.filter((item) => item.checked).map((item) => item.text),
			unchecked: sentTicks.filter((item) => !item.checked).map((item) => item.text),
		};
	}
	const removing = pendingRemovals(task, removedDones);
	if (removing.length > 0) changes.removeRepeatDones = removing.map((done) => done.eventId);
	const days = repeatDays?.success ? repeatDays.data : null;
	if (days !== saved.repeatDays) changes.repeatDays = days;
	const open = task.closedAt === null;
	const done = shown.includes("done");
	if (shown.includes("status")) changes.closed = closing;
	const comment = values.comment.trim();
	const commentChanged = commentEdit === null ? comment !== "" : comment !== commentEdit.body;
	const dirty = Object.keys(changes).length > 0 || done || commentChanged;
	const boxDirty = comment !== "" && commentChanged;
	useEffect(() => onBoxDirty(boxDirty), [onBoxDirty, boxDirty]);
	useBlocker({
		shouldBlockFn: () => dirty && !window.confirm("Leave the page? Your changes are not saved."),
		enableBeforeUnload: () => dirty,
	});
	// An open row or a notify pick is not dirty, but it is work the user would lose with the form.
	const touched = dirty || shown.length > 0 || notify.length > 0 || commentEdit !== null;
	useEffect(() => onTouched(touched), [onTouched, touched]);

	/** Validate, then send the rows and the comment as one patch. */
	const send = () => {
		if (form.validate().hasErrors) return;
		if (commentEdit !== null && comment === "") {
			form.setFieldError("comment", "A comment cannot be empty");
			return;
		}
		if (dueDate.invalidDay) {
			setDueDateError("Use dd.mm.yyyy for the due date");
			return;
		}
		if (repeatDays !== null && !repeatDays.success) {
			setDueDateError("Repeat every a whole number of days, 1 or more");
			return;
		}
		const day = today();
		if (done) {
			if (doneDay === null) {
				setDoneError("Use dd.mm.yyyy for the done day");
				return;
			}
			if (doneDay > day) {
				setDoneError("A done cannot be after today");
				return;
			}
			if (nextDueInvalid) {
				setNextDueError("Use dd.mm.yyyy for the next due day");
				return;
			}
		}
		// Only members after the write may be told: a tick on someone taken off the list is dropped.
		const patch: TaskPatch = {
			...changes,
			notify: notify.filter((username) => members.some((member) => member.username === username)),
		};
		let message = "Task updated";
		if (commentEdit !== null && commentChanged) {
			patch.editComment = { number: commentEdit.number, body: comment };
			message = "Comment updated";
		}
		if (patch.closed !== undefined) message = patch.closed ? "Task closed" : "Task reopened";
		if (done) {
			// An empty next due day leaves the task with none.
			patch.recordRepeatDone = true;
			// Today is now, the server's: nothing to send. A past day is its noon, which keeps the day for a reader a few
			// zones away.
			if (doneDay !== null && doneDay !== day) patch.repeatDoneAt = localNoon(doneDay);
			patch.dueDate = nextDue;
			message = nextDue === null ? "Done" : `Done. Next due ${formatDay(nextDue)}`;
		}
		if (commentEdit === null && comment !== "") patch.addComment = comment;
		updateMutation.mutate(patch, {
			onSuccess: (updated) => {
				// The task as saved is the base of the next diff, an assignee the member list cleared included; the
				// comment box empties and the rows go.
				form.setInitialValues(formValues(updated));
				form.reset();
				const nextDueDate = { dueDate: updated.dueDate, invalidDay: false, repeatDays: updated.repeatDays };
				setSaved(nextDueDate);
				setDueDate(nextDueDate);
				setSavedMembers(updated.members);
				setMembers(updated.members);
				setNextDue(null);
				setNextDueInvalid(false);
				setNextDueTyped(false);
				setShown([]);
				setNotify([]);
				onTicks(new Map());
				onRemovedDones([]);
				onCommentEdit(null);
				// Now, not from the effect: the fold may unmount the form before it renders the empty box.
				onBoxDirty(false);
				listCleared.current = null;
				// Taken off the list by their own write, the user no longer reads the task: its page would only fail. The
				// blocker still holds this render's dirty state, and nothing is left unsaved, so it is skipped. Once the
				// page is gone, the task's cached copy goes too.
				if (!updated.members.some((member) => member.username === currentUser.username)) {
					notifications.show({ message: `You left task #${updated.id}`, color: "green" });
					navigate({ to: "/", ignoreBlocker: true }).then(() => api.task.forgetTask(updated.id));
					return;
				}
				notifications.show({ message, color: "green" });
				onSent();
			},
		});
	};
	// The assignee is an editor or a manager of the list being edited. The tags row needs a tag to offer or one to
	// drop; the members row is a manager's. Done is for an open repeating task. A done keeps the task open, and the
	// done row carries the next due day, so the done row excludes the status row and the due date row.
	const pickable = (name: TaskField): boolean =>
		name !== "dones" &&
		!shown.includes(name) &&
		(name !== "tags" || tagNames.length > 0 || task.tags.length > 0) &&
		(name !== "members" || manages) &&
		(name !== "done" || (open && task.repeatDays !== null && !shown.includes("status") && !shown.includes("dueDate"))) &&
		((name !== "status" && name !== "dueDate") || !done);
	// "Yesterday" or "3 days ago" beside a past done day. Both days parse as UTC midnights, so the difference is whole.
	const daysAgo = doneDay !== null && doneDay < today() ? (Date.parse(today()) - Date.parse(doneDay)) / 86_400_000 : 0;
	const doneAgo = daysAgo === 0 ? null : daysAgo === 1 ? "Yesterday" : `${daysAgo} days ago`;
	const inputs: Record<TaskField, ReactNode> = {
		status: (
			<Text size="sm" pt={6}>
				{closing ? "Closed" : "Open"}
			</Text>
		),
		title: <TextInput key={form.key("title")} size="sm" autoComplete="off" {...form.getInputProps("title")} />,
		body: <MarkdownEditor key={form.key("body")} {...form.getInputProps("body")} />,
		assignee: (
			<UserSelect
				key={form.key("assignee")}
				size="sm"
				placeholder="Nobody"
				users={users.filter((user) => canBeAssignee(members, user.username))}
				clearable
				{...form.getInputProps("assignee")}
				onChange={(value) => {
					listCleared.current = null;
					form.setFieldValue("assignee", value);
				}}
			/>
		),
		tags: (
			// The tag list plus the names the task carries in grey, so those can be kept or removed, not added. The row is
			// there only after its pick in the menu, so the picker opens with it.
			<TagsField
				key={form.key("tags")}
				defaultOpened
				onePerTask
				names={[...new Set([...tagNames, ...task.tags])]}
				{...form.getInputProps("tags")}
			/>
		),
		members: <TaskMembersEditor value={members} onChange={changeMembers} />,
		checklist: (
			<Stack gap="xs">
				{ticked.length > 0 && (
					// The page's ticks, each a button that takes it back; the editor below is there only when picked in the menu.
					<Group gap={6} pt={4}>
						{ticked.map((item) => (
							<Button
								key={item.text}
								size="compact-sm"
								variant="light"
								color="orange"
								radius="xl"
								leftSection={item.checked ? <IconCheck size={14} /> : <IconCircle size={14} />}
								rightSection={<IconX size={12} />}
								onClick={() => {
									const next = new Map(ticks);
									next.delete(item.text);
									onTicks(next);
								}}
							>
								{item.text}
							</Button>
						))}
					</Group>
				)}
				{shown.includes("checklist") && <ChecklistEditor value={checklist} onChange={setChecklist} />}
			</Stack>
		),
		dones: (
			// The marked dones, each a button that takes it back.
			<Group gap={6} pt={4}>
				{removing.map((done) => (
					<Button
						key={done.eventId}
						size="compact-sm"
						variant="light"
						color="orange"
						radius="xl"
						leftSection={<IconTrash size={14} />}
						rightSection={<IconX size={12} />}
						onClick={() => onRemovedDones(removedDones.filter((eventId) => eventId !== done.eventId))}
					>
						Remove done of {formatShortDate(done.doneAt)}
					</Button>
				))}
			</Group>
		),
		dueDate: (
			<Stack gap={4}>
				<DueDateFields
					size="sm"
					value={dueDate}
					onChange={(value) => {
						setDueDate(value);
						setDueDateError(undefined);
					}}
				/>
				{dueDateError !== undefined && (
					<Text size="xs" c="red">
						{dueDateError}
					</Text>
				)}
			</Stack>
		),
		done: (
			<Stack gap={6}>
				<Group gap="xs" wrap="nowrap">
					<Text size="sm" w="4.5em" style={{ flexShrink: 0 }}>
						On
					</Text>
					<DayInput
						size="sm"
						w={140}
						value={doneDay}
						onChange={(day) => {
							setDoneDay(day);
							setDoneError(undefined);
							if (day !== null && !nextDueTyped && task.repeatDays !== null) {
								setNextDue(addDays(day, task.repeatDays));
								setNextDueInvalid(false);
								setNextDueError(undefined);
							}
						}}
					/>
					{doneAgo !== null && (
						<Text size="sm" c="dimmed">
							{doneAgo}
						</Text>
					)}
				</Group>
				{doneError !== undefined && (
					<Text size="xs" c="red">
						{doneError}
					</Text>
				)}
				<Group gap="xs" wrap="nowrap">
					<Text size="sm" w="4.5em" style={{ flexShrink: 0 }}>
						Next due
					</Text>
					<DayInput
						size="sm"
						w={140}
						value={nextDue}
						onChange={(day, invalid) => {
							setNextDue(day);
							setNextDueInvalid(invalid);
							setNextDueError(undefined);
							setNextDueTyped(true);
						}}
					/>
				</Group>
				{nextDueError !== undefined && (
					<Text size="xs" c="red">
						{nextDueError}
					</Text>
				)}
			</Stack>
		),
	};
	return (
		<Paper ref={paperRef} withBorder p="md">
			<form
				onSubmit={(event) => {
					event.preventDefault();
					send();
				}}
			>
				<Stack>
					{commentEdit !== null && (
						<Group gap="xs" justify="space-between" wrap="nowrap">
							<Text size="xs" c="orange.8">
								Editing comment #{commentEdit.number}
							</Text>
							<CloseButton
								size="sm"
								onClick={() => {
									onCommentEdit(null);
									form.setFieldValue("comment", "");
								}}
							/>
						</Group>
					)}
					{/* The same key on both: the form holds the text, so a swap remounts the box with the current text. */}
					{formatting ? (
						<MarkdownEditor
							key={form.key("comment")}
							placeholder={COMMENT_PLACEHOLDER}
							minRows={3}
							{...form.getInputProps("comment")}
						/>
					) : (
						<Textarea
							key={form.key("comment")}
							placeholder={COMMENT_PLACEHOLDER}
							autosize
							minRows={3}
							{...form.getInputProps("comment")}
						/>
					)}
					{FIELDS.filter(
						({ name }) =>
							shown.includes(name) || (name === "checklist" && ticked.length > 0) || (name === "dones" && removing.length > 0),
					).map(({ name, label }) => (
						<Group
							key={name}
							ref={(element) => {
								rowRefs.current[name] = element;
							}}
							gap="sm"
							wrap="nowrap"
							align="flex-start"
						>
							<Text size="xs" c="dimmed" w="5em" pt={8} style={{ flexShrink: 0 }}>
								{label}
							</Text>
							<Box flex={1} style={{ minWidth: 0 }}>
								{inputs[name]}
							</Box>
							<CloseButton mt={4} onClick={() => hide(name)} />
						</Group>
					))}
					<ErrorMessage error={updateMutation.error} />
					{/* One line whatever the width: "Update" keeps its size, and the notify names give way first. */}
					<Group justify="space-between" gap="xs" wrap="nowrap">
						{/* The menu and the notify picker look like actions, not buttons: only "Update" is solid, so the eye lands
						    on the one control that sends. */}
						<Group gap={4} miw={0} wrap="nowrap">
							<Menu position="top-start">
								<Menu.Target>
									<Button variant="subtle" color="gray" px="xs" rightSection={<IconChevronDown size={14} />}>
										Change
									</Button>
								</Menu.Target>
								<Menu.Dropdown>
									{FIELDS.filter(({ name }) => pickable(name)).map(({ name, label, icon: Icon }) => (
										<Menu.Item
											key={name}
											leftSection={
												name === "status" && !open ? <IconCircleDot {...MENU_ICON_PROPS} /> : <Icon {...MENU_ICON_PROPS} />
											}
											onClick={() => show(name)}
										>
											{name === "status" ? (open ? "Close" : "Reopen") : label}
										</Menu.Item>
									))}
									{FIELDS.some(({ name }) => pickable(name)) && <Menu.Divider />}
									<Menu.Item
										leftSection={<IconMarkdown {...MENU_ICON_PROPS} />}
										rightSection={formatting ? <IconCheck size={14} /> : undefined}
										onClick={() => setFormatting((value) => !value)}
									>
										Formatting
									</Menu.Item>
								</Menu.Dropdown>
							</Menu>
							<NotifyUsersPicker members={members} value={notify} onChange={setNotify} disabled={updateMutation.isPending} />
						</Group>
						<Button type="submit" disabled={!dirty} loading={updateMutation.isPending} style={{ flexShrink: 0 }}>
							Update
						</Button>
					</Group>
				</Stack>
			</form>
		</Paper>
	);
}
