import { Group, Paper, Table, Text } from "@mantine/core";
import { createFileRoute } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { PageHeader } from "@/components/ui/PageHeader.tsx";
import { AdminSwitch } from "./-local/AdminSwitch.tsx";
import { NewUserButton } from "./-local/NewUserButton.tsx";
import { SetPasswordButton } from "./-local/SetPasswordButton.tsx";

export const Route = createFileRoute("/_auth/_admin/admin/users")({ component: UsersPage });

/** Every user with the admin flag, each to give a new password. A username never changes. */
function UsersPage() {
	const users = api.user.useUsers();
	return (
		<>
			<PageHeader title="Users" bottomActions={<NewUserButton />} />
			<Paper withBorder>
				<Table highlightOnHover>
					<Table.Thead>
						<Table.Tr>
							<Table.Th>Username</Table.Th>
							<Table.Th>Admin</Table.Th>
							<Table.Th />
						</Table.Tr>
					</Table.Thead>
					<Table.Tbody>
						{users.map((user) => (
							<Table.Tr key={user.username}>
								<Table.Td>
									<Text span fw={500}>
										{user.username}
									</Text>
								</Table.Td>
								<Table.Td>
									<AdminSwitch user={user} />
								</Table.Td>
								<Table.Td>
									<Group justify="flex-end" gap="xs">
										<SetPasswordButton user={user} />
									</Group>
								</Table.Td>
							</Table.Tr>
						))}
					</Table.Tbody>
				</Table>
			</Paper>
		</>
	);
}
