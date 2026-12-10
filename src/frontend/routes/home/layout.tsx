import { Badge } from "@mantine/core";
import { IconActivity, IconBell, IconCircleCheck, IconList } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, useLocation, useSearch } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { AppVersion } from "@/components/AppVersion.tsx";
import { TagDot } from "@/components/TagBadge.tsx";
import "./home-layout.css";

/** Parent of the home pages, My tasks, Notifications, Activity, and the task list: the left column beside the page. */
export const Route = createFileRoute("/_auth/_home")({
	loader: ({ context }) => context.load(api.queries.countUnreadTasks()),
	component: HomeLayout,
});

/**
 * Two columns: the menu and the page. The menu has Notifications, My tasks, All tasks, and Activity, then every tag of
 * the tag list in its order with the open tasks the user reads that carry it, then the version at the bottom.
 * Notifications shows while something is unread or while it is the page open; My tasks while the user has an open
 * task, since /my leads away when there is none. On the task list the item of the page's title is current: All tasks
 * with no tag in the filter, else the first tag's, whatever the other filters.
 */
function HomeLayout() {
	const counts = useSuspenseQuery(api.queries.getTaskCounts()).data;
	const unread = useSuspenseQuery(api.queries.countUnreadTasks()).data.tasks;
	const tags = api.cache.useTags();
	const pathname = useLocation({ select: (location) => location.pathname });
	// Undefined off the task list.
	const taskListTag = useSearch({ from: "/_auth/_home/tasks", shouldThrow: false, select: (search) => search.tag[0] ?? null });
	const current = (on: boolean) => (on ? "" : undefined);
	return (
		<div className="home-layout">
			<nav className="home-menu">
				{(unread > 0 || pathname === "/notifications") && (
					<Link to="/notifications" className="home-menu-item" data-current={current(pathname === "/notifications")}>
						<IconBell size={18} />
						<span className="home-menu-label">Notifications</span>
						{unread > 0 && (
							<Badge size="md" radius="xl" px={7}>
								{unread}
							</Badge>
						)}
					</Link>
				)}
				{counts.mine > 0 && (
					<Link to="/my" className="home-menu-item" data-current={current(pathname === "/my")}>
						<IconCircleCheck size={18} />
						<span className="home-menu-label">My tasks</span>
						<span className="home-menu-count">{counts.mine}</span>
					</Link>
				)}
				<Link to="/tasks" className="home-menu-item" data-current={current(taskListTag === null)}>
					<IconList size={18} />
					<span className="home-menu-label">All tasks</span>
					<span className="home-menu-count" data-dimmed="">
						{counts.open}
					</span>
				</Link>
				<Link to="/activity" className="home-menu-item" data-current={current(pathname === "/activity")}>
					<IconActivity size={18} />
					<span className="home-menu-label">Activity</span>
				</Link>
				{tags.length > 0 && <div className="home-menu-heading">Tags</div>}
				{tags.map((tag) => (
					<Link
						key={tag.name}
						to="/tasks"
						search={{ tag: [tag.name] }}
						className="home-menu-item"
						data-current={current(taskListTag === tag.name)}
					>
						<span className="home-menu-dot">
							<TagDot color={tag.color} />
						</span>
						<span className="home-menu-label">{tag.name}</span>
						<span className="home-menu-count" data-dimmed="">
							{counts.tags.find((entry) => entry.name === tag.name)?.open ?? 0}
						</span>
					</Link>
				))}
				<div className="home-menu-version">
					<AppVersion size="xs" />
				</div>
			</nav>
			<main className="home-main">
				<Outlet />
			</main>
		</div>
	);
}
