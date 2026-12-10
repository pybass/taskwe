import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * `/` is no page: it leads to My tasks, which leads on to the task list while the user has none. Client-side, since
 * sw.js serves the app for every navigation and the installed app starts here.
 */
export const Route = createFileRoute("/")({
	beforeLoad: () => {
		throw redirect({ to: "/my", replace: true });
	},
});
