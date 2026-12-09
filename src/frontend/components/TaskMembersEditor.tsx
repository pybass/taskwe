import { CloseButton, Group, Select, Stack, Text } from "@mantine/core";
import { TASK_ROLES, type TaskMember, TaskRole } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { Username } from "./Username.tsx";
import { UserSelect } from "./UserSelect.tsx";

const ROLE_OPTIONS = TASK_ROLES.map((role) => ({ value: role, label: role }));

type Props = {
	value: TaskMember[];
	onChange: (members: TaskMember[]) => void;
	/** A user whose row has no role picker and no remove button: the author of a new task, always its manager. */
	lockedUserId?: number;
	size?: "xs" | "sm";
};

/**
 * A task's member list being edited: one row per member with a role picker and a remove button, then a picker that
 * adds any other user as an editor, whose role the new row then changes. A controlled list: nothing is sent until the
 * form is.
 */
export function TaskMembersEditor({ value, onChange, lockedUserId, size = "sm" }: Props) {
	const users = api.cache.useUsers();
	const currentUser = api.cache.useCurrentUser();
	const others = users.filter((user) => !value.some((member) => member.userId === user.id));
	return (
		<Stack gap={6}>
			{value.map(({ userId, role }) => (
				<Group key={userId} gap="sm" wrap="nowrap">
					<Text size={size} flex={1} miw={0} truncate>
						<Username userId={userId} />
						{userId === currentUser.id && (
							<Text span c="dimmed" inherit>
								{" "}
								(you)
							</Text>
						)}
					</Text>
					{userId === lockedUserId ? (
						<Text size={size} c="dimmed" w={110}>
							{role}
						</Text>
					) : (
						<Select
							data={ROLE_OPTIONS}
							value={role}
							onChange={(next) =>
								onChange(value.map((member) => (member.userId === userId ? { userId, role: TaskRole.parse(next) } : member)))
							}
							allowDeselect={false}
							size={size}
							w={110}
						/>
					)}
					<CloseButton
						size={size}
						disabled={userId === lockedUserId}
						style={{ visibility: userId === lockedUserId ? "hidden" : undefined }}
						onClick={() => onChange(value.filter((member) => member.userId !== userId))}
					/>
				</Group>
			))}
			{others.length > 0 && (
				// Picking adds the user at once, so the field stays empty and ready for the next one.
				<UserSelect
					placeholder="Add a person"
					users={others}
					value={null}
					onChange={(userId) => {
						if (userId !== null) onChange([...value, { userId: Number(userId), role: "editor" }]);
					}}
					size={size}
				/>
			)}
		</Stack>
	);
}
