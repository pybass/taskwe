import { Button, Center, Paper, PasswordInput, Stack, Text, TextInput, Title } from "@mantine/core";
import { useForm } from "@mantine/form";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Setup } from "#shared/models/auth.ts";
import { api } from "../api/index.ts";
import { ErrorMessage } from "../components/ErrorMessage.tsx";
import { zodResolver } from "../utils/form.ts";

/** The first page of a new server: it makes the first admin. Once any user exists, it leads to the login. */
export const Route = createFileRoute("/setup")({
	beforeLoad: async ({ context }) => {
		const { needed } = await context.queryClient.fetchQuery(api.queries.getSetupState());
		if (!needed) throw redirect({ to: "/login" });
	},
	component: SetupPage,
});

/** The form of the first admin's username and password; on success the admin is logged in and lands on the home page. */
function SetupPage() {
	const navigate = useNavigate();
	const setupMutation = api.mutations.useSetup();
	const form = useForm({ mode: "uncontrolled", initialValues: { username: "", password: "" }, validate: zodResolver(Setup) });

	return (
		<Center mih="100vh">
			<Paper
				component="form"
				onSubmit={form.onSubmit((values) => setupMutation.mutate(values, { onSuccess: () => navigate({ to: "/" }) }))}
				withBorder
				p="xl"
				w={360}
			>
				<Stack>
					<Title order={2}>taskwe</Title>
					<Text size="sm">Create the first user. It is an admin, and adds the other users.</Text>
					<TextInput
						label="Username"
						description="Cannot be changed later."
						autoComplete="username"
						autoFocus
						{...form.getInputProps("username")}
					/>
					<PasswordInput label="Password" autoComplete="new-password" {...form.getInputProps("password")} />
					<ErrorMessage error={setupMutation.error} />
					<Button type="submit" loading={setupMutation.isPending}>
						Create admin
					</Button>
				</Stack>
			</Paper>
		</Center>
	);
}
