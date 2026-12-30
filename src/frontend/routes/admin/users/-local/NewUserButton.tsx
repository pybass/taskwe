import { Button, Checkbox, Group, Modal, PasswordInput, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { NewUser } from "#shared/models/user.ts";
import { api } from "@/api/index.ts";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
import { zodResolver } from "@/utils/form.ts";

/** Mounted only while the modal is open, so every opening starts fresh. */
function NewUserForm({ onClose }: { onClose: () => void }) {
	const createMutation = api.mutations.useCreateUser();
	const form = useForm({
		mode: "uncontrolled",
		initialValues: { username: "", password: "", isAdmin: false },
		validate: zodResolver(NewUser),
	});
	return (
		<form
			onSubmit={form.onSubmit((input) =>
				createMutation.mutate(input, {
					onSuccess: (user) => {
						notifications.show({ message: `User ${user.username} created`, color: "green" });
						onClose();
					},
				}),
			)}
		>
			<Stack>
				<TextInput
					label="Username"
					description="Cannot be changed later."
					autoComplete="off"
					data-autofocus
					{...form.getInputProps("username")}
				/>
				<PasswordInput label="Password" autoComplete="new-password" {...form.getInputProps("password")} />
				<Checkbox label="Admin" {...form.getInputProps("isAdmin", { type: "checkbox" })} />
				<ErrorMessage error={createMutation.error} />
				<Group justify="flex-end">
					<Button type="submit" loading={createMutation.isPending}>
						Create user
					</Button>
				</Group>
			</Stack>
		</form>
	);
}

export function NewUserButton() {
	const [opened, { open, close }] = useDisclosure(false);
	return (
		<>
			<Button onClick={open}>Add user</Button>
			<Modal opened={opened} onClose={close} title="New user">
				<NewUserForm onClose={close} />
			</Modal>
		</>
	);
}
