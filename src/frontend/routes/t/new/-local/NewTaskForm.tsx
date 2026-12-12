import { Button, Group, Input, Paper, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useState } from "react";
import { canBeAssignee, NewTask, RepeatDays, type TaskMember } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { type ChecklistDraftItem, ChecklistEditor, checklistTexts } from "@/components/ChecklistEditor.tsx";
import { DueDateField, type DueDateValue } from "@/components/DueDateEditor.tsx";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
import { MarkdownEditor } from "@/components/MarkdownEditor.tsx";
import { NotifyUsersPicker } from "@/components/NotifyUsersPicker.tsx";
import { TagMultiSelect } from "@/components/TagMultiSelect.tsx";
import { TaskMembersEditor } from "@/components/TaskMembersEditor.tsx";
import { UserSelect } from "@/components/UserSelect.tsx";
import { zodResolver } from "@/utils/form.ts";

type Props = {
	/** The tags the form starts with, names of the tag list. */
	initialTags: string[];
	pending: boolean;
	error: Error | null;
	onSubmit: (input: NewTask) => void;
};

/**
 * The fields of a new task. The author starts as its only member, a manager, and as its assignee; people added get
 * `editor` until picked otherwise, and are ticked for a notification. The assignee picker offers the editors and the
 * managers of the list, and a change of the list that demotes or drops the assignee clears it. The page owns the
 * write: it gets the values and does the navigation and the toast.
 */
export function NewTaskForm({ initialTags, pending, error, onSubmit }: Props) {
	const users = api.cache.useUsers();
	const currentUser = api.cache.useCurrentUser();
	const tagNames = api.cache.useTags().map((tag) => tag.name);
	// The schema check skips the assignee, the members, and the due date, which live outside the form or are checked
	// against the members: their editors are controlled.
	const form = useForm({
		mode: "uncontrolled",
		initialValues: { title: "", body: "", assignee: currentUser.username as string | null, tags: initialTags },
		validate: zodResolver(NewTask.omit({ dueDate: true, assignee: true, repeatDays: true, members: true, checklist: true })),
	});
	const [checklist, setChecklist] = useState<ChecklistDraftItem[]>([]);
	const [members, setMembers] = useState<TaskMember[]>([{ username: currentUser.username, role: "manager" }]);
	const [dueDate, setDueDate] = useState<DueDateValue>({ dueDate: null, invalidDay: false, repeatDays: null });
	const [dueDateError, setDueDateError] = useState<string | undefined>(undefined);
	// Picking an assignee or adding a person ticks them; the user may untick. Never the user: the picker does not show them.
	const [notify, setNotify] = useState<string[]>([]);
	const tick = (username: string) => {
		if (username !== currentUser.username)
			setNotify((usernames) => (usernames.includes(username) ? usernames : [...usernames, username]));
	};
	form.watch("assignee", ({ value }) => {
		if (value !== null) tick(value);
	});
	const changeMembers = (next: TaskMember[]) => {
		for (const member of next) if (!members.some((old) => old.username === member.username)) tick(member.username);
		const assignee = form.getValues().assignee;
		if (assignee !== null && !canBeAssignee(next, assignee)) form.setFieldValue("assignee", null);
		setMembers(next);
	};
	return (
		<Paper withBorder p="md">
			<form
				onSubmit={form.onSubmit((values) => {
					if (dueDate.invalidDay) {
						setDueDateError("Use dd.mm.yyyy for the due date");
						return;
					}
					const repeatDays = dueDate.repeatDays === null ? null : RepeatDays.safeParse(dueDate.repeatDays);
					if (repeatDays !== null && !repeatDays.success) {
						setDueDateError("Repeat every a whole number of days, 1 or more");
						return;
					}
					onSubmit({
						...values,
						dueDate: dueDate.dueDate,
						// The server makes the author a manager whatever the list says, so the list carries the others.
						members: members.filter((member) => member.username !== currentUser.username),
						repeatDays: repeatDays === null ? null : repeatDays.data,
						checklist: checklistTexts(checklist),
						notify: notify.filter((username) => members.some((member) => member.username === username)),
					});
				})}
			>
				<Stack>
					<TextInput label="Title" autoComplete="off" autoFocus {...form.getInputProps("title")} />
					<MarkdownEditor label="Description" {...form.getInputProps("body")} />
					<Input.Wrapper label="Checklist">
						<ChecklistEditor value={checklist} onChange={setChecklist} />
					</Input.Wrapper>
					{tagNames.length > 0 && (
						<TagMultiSelect key={form.key("tags")} label="Tags" names={tagNames} {...form.getInputProps("tags")} />
					)}
					<Input.Wrapper label="Members" description="Who sees the task. Only they find it, in lists and in search.">
						<TaskMembersEditor value={members} onChange={changeMembers} locked={currentUser.username} />
					</Input.Wrapper>
					<UserSelect
						key={form.key("assignee")}
						label="Assignee"
						placeholder="Nobody"
						users={users.filter((user) => canBeAssignee(members, user.username))}
						clearable
						{...form.getInputProps("assignee")}
					/>
					<DueDateField
						value={dueDate}
						onChange={(value) => {
							setDueDate(value);
							setDueDateError(undefined);
						}}
						error={dueDateError}
					/>
					<ErrorMessage error={error} />
					<Group gap="xs" wrap="nowrap">
						<NotifyUsersPicker members={members} value={notify} onChange={setNotify} />
						<Button type="submit" loading={pending} ml="auto" style={{ flexShrink: 0 }}>
							Create task
						</Button>
					</Group>
				</Stack>
			</form>
		</Paper>
	);
}
