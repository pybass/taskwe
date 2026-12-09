import { Button, Group, Input, Paper, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useState } from "react";
import { NewTask, RepeatDays, type TaskMember } from "#shared/task.ts";
import { api } from "@/api/index.ts";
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
	submitLabel: string;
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
export function TaskForm({ initialTags, submitLabel, pending, error, onSubmit }: Props) {
	const users = api.cache.useUsers();
	const currentUser = api.cache.useCurrentUser();
	const tagNames = api.cache.useTags().map((tag) => tag.name);
	// The assignee id is a string here and a number on submit. The schema check skips it, the members, and the due
	// date, which live outside the form: their editors are controlled.
	const form = useForm({
		mode: "uncontrolled",
		initialValues: { title: "", body: "", assigneeId: String(currentUser.id) as string | null, tags: initialTags },
		validate: zodResolver(NewTask.omit({ dueDate: true, assigneeId: true, repeatDays: true, members: true })),
	});
	const [members, setMembers] = useState<TaskMember[]>([{ userId: currentUser.id, role: "manager" }]);
	const [dueDate, setDueDate] = useState<DueDateValue>({ dueDate: null, invalidDay: false, repeatDays: null });
	const [dueDateError, setDueDateError] = useState<string | undefined>(undefined);
	// Picking an assignee or adding a person ticks them; the user may untick. Never the user: the picker does not show them.
	const [notifyUserIds, setNotifyUserIds] = useState<number[]>([]);
	const tick = (userId: number) => {
		if (userId !== currentUser.id) setNotifyUserIds((userIds) => (userIds.includes(userId) ? userIds : [...userIds, userId]));
	};
	form.watch("assigneeId", ({ value }) => {
		if (value !== null) tick(Number(value));
	});
	const assignable = (list: TaskMember[]) => list.filter((member) => member.role !== "viewer").map((member) => member.userId);
	const changeMembers = (next: TaskMember[]) => {
		for (const member of next) if (!members.some((old) => old.userId === member.userId)) tick(member.userId);
		const assigneeId = form.getValues().assigneeId;
		if (assigneeId !== null && !assignable(next).includes(Number(assigneeId))) form.setFieldValue("assigneeId", null);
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
						assigneeId: values.assigneeId === null ? null : Number(values.assigneeId),
						// The server makes the author a manager whatever the list says, so the list carries the others.
						members: members.filter((member) => member.userId !== currentUser.id),
						repeatDays: repeatDays === null ? null : repeatDays.data,
						notifyUserIds: notifyUserIds.filter((userId) => members.some((member) => member.userId === userId)),
					});
				})}
			>
				<Stack>
					<TextInput label="Title" autoComplete="off" autoFocus {...form.getInputProps("title")} />
					<MarkdownEditor label="Description" {...form.getInputProps("body")} />
					{tagNames.length > 0 && (
						<TagMultiSelect key={form.key("tags")} label="Tags" names={tagNames} {...form.getInputProps("tags")} />
					)}
					<Input.Wrapper label="Members" description="Who sees the task. Only they find it, in lists and in search.">
						<TaskMembersEditor value={members} onChange={changeMembers} lockedUserId={currentUser.id} />
					</Input.Wrapper>
					<UserSelect
						key={form.key("assigneeId")}
						label="Assignee"
						placeholder="Nobody"
						users={users.filter((user) => assignable(members).includes(user.id))}
						clearable
						{...form.getInputProps("assigneeId")}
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
						<NotifyUsersPicker members={members} value={notifyUserIds} onChange={setNotifyUserIds} />
						<Button type="submit" loading={pending} ml="auto" style={{ flexShrink: 0 }}>
							{submitLabel}
						</Button>
					</Group>
				</Stack>
			</form>
		</Paper>
	);
}
