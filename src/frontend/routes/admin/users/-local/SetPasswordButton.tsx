import { ActionIcon, Button, Group, Modal, PasswordInput, Stack, Text } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconKey } from "@tabler/icons-react";
import { PasswordSet, type User } from "#shared/models/user.ts";
import { api } from "@/api/index.ts";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
import { zodResolver } from "@/utils/form.ts";

/** Mounted only while the modal is open, so every opening starts fresh. */
function SetPasswordForm({ user, onClose }: { user: User; onClose: () => void }) {
	const setMutation = api.mutations.useSetPassword(user.username);
	const form = useForm({ mode: "uncontrolled", initialValues: { password: "" }, validate: zodResolver(PasswordSet) });
	return (
		<form
			onSubmit={form.onSubmit((input) =>
				setMutation.mutate(input, {
					onSuccess: () => {
						notifications.show({ message: `Password of ${user.username} set`, color: "green" });
						onClose();
					},
				}),
			)}
		>
			<Stack>
				<PasswordInput label="New password" autoComplete="new-password" data-autofocus {...form.getInputProps("password")} />
				<Text size="sm" c="dimmed">
					The user is logged out everywhere.
				</Text>
				<ErrorMessage error={setMutation.error} />
				<Group justify="flex-end">
					<Button type="submit" loading={setMutation.isPending}>
						Set password
					</Button>
				</Group>
			</Stack>
		</form>
	);
}

/** A key icon that opens a modal to set the user's password without the current one. */
export function SetPasswordButton({ user }: { user: User }) {
	const [opened, { open, close }] = useDisclosure(false);
	return (
		<>
			<ActionIcon variant="subtle" color="gray" onClick={open}>
				<IconKey size={18} />
			</ActionIcon>
			<Modal opened={opened} onClose={close} title={`Set password for ${user.username}`}>
				<SetPasswordForm user={user} onClose={close} />
			</Modal>
		</>
	);
}
