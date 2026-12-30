import { ActionIcon, Button, Group, Modal, Stack, Text, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconPencil } from "@tabler/icons-react";
import { type Backup, BackupRename } from "#shared/models/backup.ts";
import { api } from "@/api/index.ts";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
import { zodResolver } from "@/utils/form.ts";

/** Mounted only while the modal is open, so every opening starts fresh. */
function RenameBackupForm({ backup, onClose }: { backup: Backup; onClose: () => void }) {
	const renameMutation = api.mutations.useRenameBackup(backup.name);
	const form = useForm({ mode: "uncontrolled", initialValues: { name: backup.name }, validate: zodResolver(BackupRename) });
	return (
		<form
			onSubmit={form.onSubmit((input) =>
				renameMutation.mutate(input, {
					onSuccess: (renamed) => {
						notifications.show({ message: `Renamed to ${renamed.name}`, color: "green" });
						onClose();
					},
				}),
			)}
		>
			<Stack>
				<TextInput label="New name" autoComplete="off" data-autofocus {...form.getInputProps("name")} />
				<Text size="sm" c="dimmed">
					Letters, digits, dots, hyphens, and underscores, ending in .db.
				</Text>
				<ErrorMessage error={renameMutation.error} />
				<Group justify="flex-end">
					<Button type="submit" loading={renameMutation.isPending}>
						Rename
					</Button>
				</Group>
			</Stack>
		</form>
	);
}

/** A pencil icon that opens a modal to rename the backup. */
export function RenameBackupButton({ backup }: { backup: Backup }) {
	const [opened, { open, close }] = useDisclosure(false);
	return (
		<>
			<ActionIcon variant="subtle" color="gray" onClick={open}>
				<IconPencil size={18} />
			</ActionIcon>
			<Modal opened={opened} onClose={close} title={`Rename ${backup.name}`}>
				<RenameBackupForm backup={backup} onClose={close} />
			</Modal>
		</>
	);
}
