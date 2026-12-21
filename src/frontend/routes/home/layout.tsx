import { createFileRoute, Outlet, useMatch } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { HomeMenu } from "./-shared/HomeMenu.tsx";
import "./home-layout.css";

/** Parent of the home pages, the task list, Notifications, Drafts, Activity, Chat, and a task: the left column beside the page. */
export const Route = createFileRoute("/_auth/_home")({
	// What the menu shows beside the auth layout's data: the unread count and the drafts, for their number.
	loader: ({ context }) => Promise.all([context.load(api.queries.countUnreadTasks()), context.load(api.queries.listDrafts())]),
	component: HomeLayout,
});

/**
 * Two columns: the menu and the page. Below `sm` the column is gone and the page's title opens the menu, see
 * `HomeTitle`; on a task the column shows only in a wide window.
 */
function HomeLayout() {
	const inTask = useMatch({ from: "/_auth/_home/t/$taskId", shouldThrow: false }) !== undefined;
	return (
		<div className="home-layout" data-menu={inTask ? "wide" : undefined}>
			<aside className="home-layout-menu">
				<HomeMenu />
			</aside>
			<main className="home-main">
				<Outlet />
			</main>
		</div>
	);
}
