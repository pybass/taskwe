import { CloseButton, Group, Select, Stack, Text } from "@mantine/core";
import { TASK_ROLES, type TaskMember, TaskRole } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { Username } from "./Username.tsx";
import { UserSelect } from "./UserSelect.tsx";

const ROLE_OPTIONS = TASK_ROLES.map((role) => ({ value: role, label: role }));

type Props = {
	value: TaskMember[];
	onChange: (members: TaskMember[]) => void;
	/** The username whose row has no role picker and no remove button: the author of a new task, always its manager. */
	locked?: string;
	size?: "xs" | "sm";
	/**
	 * Whether the role and person dropdowns open in a portal. False inside a popover: a click in a dropdown portaled
	 * outside it counts as a click outside and closes the popover.
	 */
	withinPortal?: boolean;
};

/**
 * A task's member list being edited: one row per member with a role picker and a remove button, then a picker that
 * adds any other user as an editor, whose role the new row then changes. A controlled list: nothing is sent until the
 * form is.
 */
export function TaskMembersEditor({ value, onChange, locked, size = "sm", withinPortal = true }: Props) {
	const users = api.cache.useUsers();
	const currentUser = api.cache.useCurrentUser();
	const others = users.filter((user) => !value.some((member) => member.username === user.username));
	return (
		<Stack gap={6}>
			{value.map(({ username, role }) => (
				<Group key={username} gap="sm" wrap="nowrap">
					<Text size={size} flex={1} miw={0} truncate>
						<Username username={username} />
						{username === currentUser.username && (
							<Text span c="dimmed" inherit>
								{" "}
								(you)
							</Text>
						)}
					</Text>
					{username === locked ? (
						<Text size={size} c="dimmed" w={110}>
							{role}
						</Text>
					) : (
						<Select
							data={ROLE_OPTIONS}
							value={role}
							onChange={(next) =>
								onChange(
									value.map((member) => (member.username === username ? { username, role: TaskRole.parse(next) } : member)),
								)
							}
							allowDeselect={false}
							comboboxProps={{ withinPortal }}
							size={size}
							w={110}
						/>
					)}
					<CloseButton
						size={size}
						disabled={username === locked}
						style={{ visibility: username === locked ? "hidden" : undefined }}
						onClick={() => onChange(value.filter((member) => member.username !== username))}
					/>
				</Group>
			))}
			{others.length > 0 && (
				// Picking adds the user at once, so the field stays empty and ready for the next one.
				<UserSelect
					placeholder="Add a person"
					users={others}
					value={null}
					comboboxProps={{ withinPortal }}
					onChange={(username) => {
						if (username !== null) onChange([...value, { username, role: "editor" }]);
					}}
					size={size}
				/>
			)}
		</Stack>
	);
}
