import { Button, Checkbox, Popover, Stack } from "@mantine/core";
import { IconBell } from "@tabler/icons-react";
import type { TaskMember } from "#shared/models/task.ts";
import { api } from "@/api/index.ts";
import "./notify-users-picker.css";

type Props = {
	/** The member list the task will have after the write. */
	members: TaskMember[];
	/** Usernames of members other than the current user; a name outside `members` is not shown, and the form drops it on send. */
	value: string[];
	onChange: (usernames: string[]) => void;
	/** Hides the open popover: it renders in a portal, so the form's `inert` does not reach it. */
	disabled: boolean;
};

/**
 * Who gets a notification of the write, as one subtle control for the form's button row: the bell with "Notify" while
 * nobody is ticked, else the bell with the ticked names, cut with an ellipsis when the row is short, so the sender sees
 * them next to the submit button. It opens a popover with a checkbox per member but the current user, in the order of
 * the user list. Renders nothing when there is nobody to tell. The form ticks a new assignee and a user added to the members;
 * the user unticks or adds, rarely.
 */
export function NotifyUsersPicker({ members, value, onChange, disabled }: Props) {
	const currentUser = api.auth.useCurrentUser();
	const users = api.user
		.useUsers()
		.filter((user) => user.username !== currentUser.username && members.some((member) => member.username === user.username));
	if (users.length === 0) return null;
	const picked = users.filter((user) => value.includes(user.username));
	return (
		<Popover position="top-start" shadow="md" disabled={disabled}>
			<Popover.Target>
				<Button variant="subtle" color="gray" px="xs" leftSection={<IconBell size={16} />} className="notify-users-picker">
					<span className="notify-users-picker-names">
						{picked.length === 0 ? "Notify" : picked.map((user) => user.username).join(", ")}
					</span>
				</Button>
			</Popover.Target>
			<Popover.Dropdown>
				<Checkbox.Group value={value} onChange={onChange}>
					<Stack gap="xs">
						{users.map((user) => (
							<Checkbox key={user.username} size="sm" value={user.username} label={user.username} />
						))}
					</Stack>
				</Checkbox.Group>
			</Popover.Dropdown>
		</Popover>
	);
}
