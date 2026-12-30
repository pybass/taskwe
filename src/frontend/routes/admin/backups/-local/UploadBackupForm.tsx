import { Button, FileInput, Group, Stack, Text, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { useState } from "react";
import { BackupUpload } from "#shared/models/backup.ts";
import { api } from "@/api/index.ts";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
import { zodResolver } from "@/utils/form.ts";

/** A file and the name to save it under, prefilled from the file's name so a `(1)` or a space can be fixed before sending. */
export function UploadBackupForm() {
	const uploadMutation = api.mutations.useUploadBackup();
	const [file, setFile] = useState<File | null>(null);
	const form = useForm({
		mode: "uncontrolled",
		initialValues: { name: "" },
		validate: zodResolver(BackupUpload),
	});
	return (
		<form
			onSubmit={form.onSubmit((input) => {
				// The button is off until a file is chosen, and a form with its button off does not submit on Enter.
				if (file === null) return;
				uploadMutation.mutate(
					{ ...input, file },
					{
						onSuccess: (backup) => {
							notifications.show({ message: `Backup ${backup.name} uploaded`, color: "green" });
							setFile(null);
							form.reset();
						},
					},
				);
			})}
		>
			<Stack>
				<FileInput
					label="Backup file"
					accept=".db"
					value={file}
					onChange={(chosen) => {
						setFile(chosen);
						if (chosen !== null) form.setFieldValue("name", chosen.name);
					}}
					clearable
				/>
				<TextInput key={form.key("name")} label="Save as" autoComplete="off" {...form.getInputProps("name")} />
				<Text size="sm" c="dimmed">
					Letters, digits, dots, hyphens, and underscores, ending in .db. The file is checked and listed; nothing is restored.
				</Text>
				<ErrorMessage error={uploadMutation.error} />
				<Group justify="flex-end">
					<Button type="submit" disabled={file === null} loading={uploadMutation.isPending}>
						Upload
					</Button>
				</Group>
			</Stack>
		</form>
	);
}
