import { Badge } from "@mantine/core";
import { IconActivity, IconBell, IconList } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, useLocation, useMatch, useSearch } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { AppVersion } from "@/components/AppVersion.tsx";
import { TagDot } from "@/components/TagBadge.tsx";
import "./home-layout.css";

/** Parent of the home pages, the task list, Notifications, Activity, and a task: the left column beside the page. */
export const Route = createFileRoute("/_auth/_home")({
	loader: ({ context }) => context.load(api.queries.countUnreadTasks()),
	component: HomeLayout,
});

/**
 * Two columns: the menu and the page. The menu has Notifications, Tasks, and Activity, then the tags of the tag list
 * in its order with the open tasks the user reads that carry each, then the version at the bottom. A tag shows while
 * it has an open task or is the current item. Notifications shows while something is unread or while it is the page
 * open. On the task list the item of the page's title is current: Tasks with no tag in the filter, else the first
 * tag's, whatever the other filters. Tasks and a tag keep the tab of the task list open, so a tag on My shows the
 * user's tasks with it. On a task no item is current, and the menu shows only in a wide window.
 */
function HomeLayout() {
	const counts = useSuspenseQuery(api.queries.getTaskCounts()).data;
	const unread = useSuspenseQuery(api.queries.countUnreadTasks()).data.tasks;
	const tags = api.cache.useTags();
	const pathname = useLocation({ select: (location) => location.pathname });
	// Undefined off the task list.
	const taskList = useSearch({
		from: "/_auth/_home/",
		shouldThrow: false,
		select: (search) => ({ tag: search.tag[0] ?? null, tab: search.tab }),
	});
	const taskListTag = taskList?.tag;
	const inTask = useMatch({ from: "/_auth/_home/t/$taskId", shouldThrow: false }) !== undefined;
	const current = (on: boolean) => (on ? "" : undefined);
	// The current tag stays at 0, so closing its last task does not take away the item the user is on.
	const menuTags = tags
		.map((tag) => ({ ...tag, open: counts.tags.find((entry) => entry.name === tag.name)?.open ?? 0 }))
		.filter((tag) => tag.open > 0 || tag.name === taskListTag);
	return (
		<div className="home-layout" data-menu={inTask ? "wide" : undefined}>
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
				<Link to="/" search={{ tab: taskList?.tab }} className="home-menu-item" data-current={current(taskListTag === null)}>
					<IconList size={18} />
					<span className="home-menu-label">Tasks</span>
				</Link>
				<Link to="/activity" className="home-menu-item" data-current={current(pathname === "/activity")}>
					<IconActivity size={18} />
					<span className="home-menu-label">Activity</span>
				</Link>
				{menuTags.length > 0 && <div className="home-menu-heading">Tags</div>}
				{menuTags.map((tag) => (
					<Link
						key={tag.name}
						to="/"
						search={{ tag: [tag.name], tab: taskList?.tab }}
						className="home-menu-item"
						data-current={current(taskListTag === tag.name)}
					>
						<span className="home-menu-dot">
							<TagDot color={tag.color} />
						</span>
						<span className="home-menu-label">{tag.name}</span>
						<span className="home-menu-count" data-dimmed="">
							{tag.open}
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
