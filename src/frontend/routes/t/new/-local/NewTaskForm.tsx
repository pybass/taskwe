import {
	Box,
	Button,
	type ButtonProps,
	type ElementProps,
	Group,
	Menu,
	Paper,
	Popover,
	Text,
	Textarea,
	TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { IconCalendar, IconCheck, IconListCheck, IconLock, IconRepeat, IconTag, IconUser, IconUsers } from "@tabler/icons-react";
import { type Ref, useState } from "react";
import type { DraftFields } from "#shared/models/draft.ts";
import { canBeAssignee, NewTask, RepeatDays, type TaskMember } from "#shared/models/task.ts";
import { api } from "@/api/index.ts";
import { NotifyUsersPicker } from "@/components/notification/NotifyUsersPicker.tsx";
import { TagChecklist } from "@/components/tag/TagChecklist.tsx";
import { TagMarks } from "@/components/tag/TagMarks.tsx";
import { type ChecklistDraftItem, ChecklistEditor, checklistDraft, checklistTexts } from "@/components/task/ChecklistEditor.tsx";
import { DueDateFields, type DueDateValue } from "@/components/task/DueDateEditor.tsx";
import { TaskMembersEditor } from "@/components/task/TaskMembersEditor.tsx";
import { ErrorMessage } from "@/components/ui/ErrorMessage.tsx";
import { Username } from "@/components/user/Username.tsx";
import { zodResolver } from "@/lib/form.ts";
import { formatDueDay, formatRepeat } from "@/utils/format.ts";
import "./new-task-form.css";

type Props = {
	/** The tags the form starts with; a draft's tags replace them. A name the tag list lacks is dropped. */
	initialTags: string[];
	/** A draft the form starts from: every field, its people ticked for a notification. */
	draft?: DraftFields;
	/** Create is on its way. */
	pending: boolean;
	/** Save draft is on its way. */
	savingDraft: boolean;
	error: Error | null;
	onSubmit: (input: NewTask) => void;
	/** Save draft: the form's fields without the notify list, which a draft does not keep. */
	onSaveDraft: (fields: DraftFields) => void;
};

type ChipProps = ButtonProps & ElementProps<"button", keyof ButtonProps> & { empty: boolean; ref?: Ref<HTMLButtonElement> };

/**
 * A property of the new task as a button in the row under the text: its value, or its name dimmed while it is unset.
 * A popover or a menu target passes its ref and handlers through.
 */
function PropertyChip({ empty, ...props }: ChipProps) {
	return <Button variant="default" className="new-task-form-chip" data-empty={empty || undefined} {...props} />;
}

/** The due date button's text: "Due date" while unset, else "Due Sat 19", with ", every 30 days" for a repeat. */
function dueLabel(day: string | null, repeatDays: number | null): string {
	const repeat = repeatDays === null ? null : formatRepeat(repeatDays);
	if (day === null) return repeat === null ? "Due date" : `Repeats ${repeat}`;
	return repeat === null ? `Due ${formatDueDay(day)}` : `Due ${formatDueDay(day)}, ${repeat}`;
}

/**
 * A new task as a title and a body, then one row of buttons for the rest: the assignee, the due date, the tags, and who
 * sees the task, each opening its picker; a checklist only on request. The author starts as the only member, a
 * manager, and as the assignee. Picking an assignee who may not hold the task makes them an editor: a non-member joins,
 * a viewer is promoted. People added get `editor` until picked otherwise, and a new assignee or a person added is
 * ticked for a notification. A change of the members that demotes or drops the assignee clears it. Cmd or Ctrl+Enter
 * sends the form from any field. Save draft beside Create gives the same fields to keep as a draft; a title is enough
 * for either. While one of them is on its way the form takes no input: its success leaves the page. The page owns the writes: it gets the values and does the navigation and the toast.
 * A draft fills every field once; its assignee and its people come ticked, as if picked here, and a tag the tag list
 * no longer has is dropped.
 */
export function NewTaskForm({ initialTags, draft, pending, savingDraft, error, onSubmit, onSaveDraft }: Props) {
	const users = api.user.useUsers();
	const currentUser = api.auth.useCurrentUser();
	const tagList = api.tag.useTags();
	const form = useForm({
		mode: "uncontrolled",
		initialValues: { title: draft?.title ?? "", body: draft?.body ?? "" },
		validate: zodResolver(NewTask.pick({ title: true, body: true })),
	});
	const [assignee, setAssignee] = useState<string | null>(draft === undefined ? currentUser.username : draft.assignee);
	const [tags, setTags] = useState((draft?.tags ?? initialTags).filter((name) => tagList.some((tag) => tag.name === name)));
	const [checklistShown, setChecklistShown] = useState((draft?.checklist.length ?? 0) > 0);
	const [checklist, setChecklist] = useState<ChecklistDraftItem[]>(() => checklistDraft(draft?.checklist ?? []));
	const [members, setMembers] = useState<TaskMember[]>([
		{ username: currentUser.username, role: "manager" },
		...(draft?.members.filter((member) => member.username !== currentUser.username) ?? []),
	]);
	const [dueDate, setDueDate] = useState<DueDateValue>({
		dueDate: draft?.dueDate ?? null,
		invalidDay: false,
		repeatDays: draft?.repeatDays ?? null,
	});
	const [dueOpened, setDueOpened] = useState(false);
	const [dueDateError, setDueDateError] = useState<string | undefined>(undefined);
	// Picking an assignee or adding a person ticks them; the user may untick. Never the user: the picker does not show them.
	const [notify, setNotify] = useState<string[]>(() =>
		[...new Set([draft?.assignee ?? null, ...(draft?.members.map((member) => member.username) ?? [])])].filter(
			(username): username is string => username !== null && username !== currentUser.username,
		),
	);
	const tick = (username: string) => {
		if (username !== currentUser.username)
			setNotify((usernames) => (usernames.includes(username) ? usernames : [...usernames, username]));
	};
	const changeMembers = (next: TaskMember[]) => {
		for (const member of next) if (!members.some((old) => old.username === member.username)) tick(member.username);
		if (assignee !== null && !canBeAssignee(next, assignee)) setAssignee(null);
		setMembers(next);
	};
	const assign = (username: string | null) => {
		if (username !== null && !canBeAssignee(members, username)) {
			const editor: TaskMember = { username, role: "editor" };
			changeMembers(
				members.some((member) => member.username === username)
					? members.map((member) => (member.username === username ? editor : member))
					: [...members, editor],
			);
		}
		if (username !== null) tick(username);
		setAssignee(username);
	};
	const assigneeItem = (username: string | null) => (
		<Menu.Item
			key={username ?? ""}
			onClick={() => assign(username)}
			rightSection={username === assignee ? <IconCheck size={16} /> : undefined}
		>
			<Username username={username} />
			{username === currentUser.username && (
				<Text span c="dimmed" inherit>
					{" "}
					(you)
				</Text>
			)}
		</Menu.Item>
	);
	const repeatDays = dueDate.repeatDays === null ? null : RepeatDays.safeParse(dueDate.repeatDays);
	const others = members.filter((member) => member.username !== currentUser.username);
	// The fields for Create and Save draft alike, or null with the error shown while the due date row does not hold.
	const collect = (values: { title: string; body: string }): DraftFields | null => {
		if (dueDate.invalidDay) {
			setDueDateError("Use dd.mm.yyyy for the due date");
			return null;
		}
		if (repeatDays !== null && !repeatDays.success) {
			setDueDateError("Repeat every a whole number of days, 1 or more");
			return null;
		}
		return {
			...values,
			assignee,
			tags,
			dueDate: dueDate.dueDate,
			// The server makes the author a manager whatever the list says, so the list carries the others.
			members: others,
			repeatDays: repeatDays === null ? null : repeatDays.data,
			checklist: checklistTexts(checklist),
		};
	};
	// The dropdowns render in portals, which the form's `inert` does not reach: each is hidden with it. The shortcut sends
	// the form with one still open.
	const sending = pending || savingDraft;
	const outsiders = users.some((user) => !canBeAssignee(members, user.username));
	return (
		<Box
			component="form"
			maw={760}
			className="new-task-form"
			inert={sending}
			onKeyDown={(event) => {
				if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
				event.preventDefault();
				event.currentTarget.requestSubmit();
			}}
			onSubmit={form.onSubmit((values) => {
				// Enter and the shortcut submit the form past a disabled button.
				if (sending) return;
				const fields = collect(values);
				if (fields === null) return;
				onSubmit({ ...fields, notify: notify.filter((username) => members.some((member) => member.username === username)) });
			})}
		>
			<Paper withBorder radius="md" p="md">
				<TextInput
					variant="unstyled"
					placeholder="Task title"
					autoComplete="off"
					autoFocus
					classNames={{ input: "new-task-form-title" }}
					{...form.getInputProps("title")}
				/>
				{/* A plain box, not the markdown editor: its toolbar would appear on focus and shift the form. The body is
				    markdown all the same. */}
				<Textarea variant="unstyled" placeholder="Add details" autosize minRows={3} mt={6} {...form.getInputProps("body")} />
				{checklistShown ? (
					<Box mt="sm" pt="sm" style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}>
						<ChecklistEditor value={checklist} onChange={setChecklist} />
						<Button
							variant="subtle"
							color="gray"
							size="xs"
							mt={6}
							onClick={() => {
								setChecklistShown(false);
								setChecklist([]);
							}}
						>
							Remove checklist
						</Button>
					</Box>
				) : (
					<Button
						variant="subtle"
						color="gray"
						size="xs"
						mt={6}
						ml={-8}
						leftSection={<IconListCheck size={16} />}
						onClick={() => setChecklistShown(true)}
					>
						Add checklist
					</Button>
				)}
			</Paper>

			<Group gap="xs" mt="sm">
				<Menu position="bottom-start" width={280} shadow="md" disabled={sending}>
					<Menu.Target>
						<PropertyChip empty={assignee === null} leftSection={<IconUser size={16} />}>
							{assignee === null ? "Unassigned" : `Assigned to ${assignee === currentUser.username ? "me" : assignee}`}
						</PropertyChip>
					</Menu.Target>
					<Menu.Dropdown>
						{/* The two picks most tasks need come first, the author and nobody; the other users follow. */}
						{[currentUser.username, null].map(assigneeItem)}
						{users.length > 1 && <Menu.Divider />}
						{users.filter((user) => user.username !== currentUser.username).map((user) => assigneeItem(user.username))}
						{outsiders && (
							<Text size="xs" c="dimmed" px="sm" py={6}>
								Picking someone also shares the task with them.
							</Text>
						)}
					</Menu.Dropdown>
				</Menu>

				{/* hideDetached off: on Android the keyboard shrinks the viewport, the target reads as clipped, and the
				    dropdown with the focused input would get display: none, which closes the keyboard at once. */}
				<Popover
					opened={dueOpened}
					onChange={setDueOpened}
					position="bottom-start"
					width={280}
					shadow="md"
					trapFocus
					hideDetached={false}
					disabled={sending}
				>
					<Popover.Target>
						<PropertyChip
							empty={dueDate.dueDate === null && dueDate.repeatDays === null}
							leftSection={dueDate.repeatDays === null ? <IconCalendar size={16} /> : <IconRepeat size={16} />}
							onClick={() => setDueOpened((open) => !open)}
						>
							{dueLabel(dueDate.dueDate, repeatDays?.success ? repeatDays.data : null)}
						</PropertyChip>
					</Popover.Target>
					<Popover.Dropdown>
						<DueDateFields
							value={dueDate}
							onChange={(value) => {
								setDueDate(value);
								setDueDateError(undefined);
							}}
							autoFocus
						/>
					</Popover.Dropdown>
				</Popover>

				{tagList.length > 0 && (
					<Popover position="bottom-start" shadow="md" trapFocus disabled={sending}>
						<Popover.Target>
							<PropertyChip empty={tags.length === 0} leftSection={tags.length === 0 ? <IconTag size={16} /> : undefined}>
								{tags.length === 0 ? "Tags" : <TagMarks tags={tags} />}
							</PropertyChip>
						</Popover.Target>
						<Popover.Dropdown>
							<TagChecklist names={tagList.map((tag) => tag.name)} value={tags} onChange={setTags} onePerTask />
						</Popover.Dropdown>
					</Popover>
				)}

				<Popover position="bottom-start" width={340} shadow="md" disabled={sending}>
					<Popover.Target>
						<PropertyChip
							empty={others.length === 0}
							leftSection={others.length === 0 ? <IconLock size={16} /> : <IconUsers size={16} />}
						>
							{others.length === 0
								? "Private"
								: others.length <= 2
									? `Shared with ${others.map((member) => member.username).join(", ")}`
									: `Shared with ${others.length} people`}
						</PropertyChip>
					</Popover.Target>
					<Popover.Dropdown>
						<Text size="sm" c="dimmed" mb="xs">
							Only these people see the task.
						</Text>
						<TaskMembersEditor value={members} onChange={changeMembers} locked={currentUser.username} withinPortal={false} />
					</Popover.Dropdown>
				</Popover>
			</Group>
			{dueDateError !== undefined && (
				<Text size="sm" c="red" mt={6}>
					{dueDateError}
				</Text>
			)}

			<ErrorMessage error={error} />
			<Group gap="xs" wrap="nowrap" mt="lg">
				<NotifyUsersPicker members={members} value={notify} onChange={setNotify} disabled={sending} />
				<Group gap="sm" wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
					<Button
						variant="default"
						loading={savingDraft}
						disabled={pending}
						onClick={() =>
							form.onSubmit((values) => {
								const fields = collect(values);
								if (fields !== null) onSaveDraft(fields);
							})()
						}
					>
						Save draft
					</Button>
					<Text size="xs" c="dimmed" visibleFrom="sm">
						{/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘ Enter" : "Ctrl Enter"}
					</Text>
					<Button type="submit" loading={pending} disabled={savingDraft}>
						Create task
					</Button>
				</Group>
			</Group>
		</Box>
	);
}
