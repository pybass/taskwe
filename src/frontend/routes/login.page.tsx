import { Button, Center, Paper, PasswordInput, Stack, TextInput, Title } from "@mantine/core";
import { useForm } from "@mantine/form";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { api } from "@/api/index.ts";
import { ErrorMessage } from "@/components/ui/ErrorMessage.tsx";
import { NetworkError } from "@/lib/httpClient.ts";

export const Route = createFileRoute("/login")({
	// Where to go after login. A path within the site only, so a crafted URL cannot name another host, and never the
	// login page itself, which would show the form again after a login. Any other value is dropped, and the login goes
	// to the home page.
	validateSearch: z.object({
		redirect: z
			.string()
			.regex(/^\/(?!\/|login(?:[/?#]|$))/)
			.optional()
			.catch(undefined),
	}),
	// A database with no user has no one to log in: its first admin is made at /setup. Offline the login shows anyway.
	beforeLoad: async ({ context }) => {
		const state = await context.queryClient.fetchQuery(api.auth.getSetupState()).catch((e: unknown) => {
			if (e instanceof NetworkError) return { needed: false };
			throw e;
		});
		if (state.needed) throw redirect({ to: "/setup" });
	},
	component: LoginPage,
});

function LoginPage() {
	const { redirect } = Route.useSearch();
	const navigate = useNavigate();
	const loginMutation = api.auth.useLogin();
	const form = useForm({ mode: "uncontrolled", initialValues: { username: "", password: "" } });

	return (
		<Center mih="100vh">
			<Paper
				component="form"
				onSubmit={form.onSubmit((values) => loginMutation.mutate(values, { onSuccess: () => navigate({ to: redirect ?? "/" }) }))}
				withBorder
				p="xl"
				w={360}
			>
				<Stack>
					<Title order={2}>taskwe</Title>
					<TextInput label="Username" autoComplete="username" autoFocus required {...form.getInputProps("username")} />
					<PasswordInput label="Password" autoComplete="current-password" required {...form.getInputProps("password")} />
					<ErrorMessage error={loginMutation.error} />
					<Button type="submit" loading={loginMutation.isPending}>
						Log in
					</Button>
				</Stack>
			</Paper>
		</Center>
	);
}
