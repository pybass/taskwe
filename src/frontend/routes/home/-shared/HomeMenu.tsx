import { Badge } from "@mantine/core";
import { IconActivity, IconBell, IconList, IconMessageCircle, IconNotes } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { AppVersion } from "@/components/AppVersion.tsx";
import { TagMark } from "@/components/TagMarks.tsx";
import "./home-menu.css";

/**
 * The menu of the home pages: Notifications, Tasks, Drafts, Activity, and Chat, then the tags of the tag list in its
 * order with the open tasks the user reads that carry each, then the version at the bottom. Each tag is a `TagMark`
 * from the start of the icon column, in rows denser than the items above, a list of filters under the pages. A tag
 * shows while it has an open task or is the current item. Notifications shows while something is unread or while it is
 * the page open, and Drafts, with the number of the user's drafts, while there is a draft or while it is the page open.
 * On the task list the item of the page's title is current: Tasks with no tag in the filter, else the first tag's,
 * whatever the other filters. Tasks and a tag keep the tab of the task list open, so a tag on Mine shows the user's
 * tasks with it, or Open when none of them carry it. On a task no item is current.
 *
 * `sheet` is the phone's sheet: Notifications is left to the header's bell there, and the rows are taller for the
 * thumb. `onNavigate` runs on the click of any item, so the sheet closes.
 */
export function HomeMenu({ sheet = false, onNavigate }: { sheet?: boolean; onNavigate?: () => void }) {
	const counts = useSuspenseQuery(api.queries.getTaskCounts()).data;
	const unread = useSuspenseQuery(api.queries.countUnreadTasks()).data.tasks;
	const drafts = useSuspenseQuery(api.queries.listDrafts()).data.length;
	const tags = api.cache.useTags();
	const pathname = useLocation({ select: (location) => location.pathname });
	// Undefined off the task list.
	const taskList = useSearch({
		from: "/_auth/_home/",
		shouldThrow: false,
		select: (search) => ({ tag: search.tag[0] ?? null, tab: search.tab }),
	});
	const taskListTag = taskList?.tag;
	const current = (on: boolean) => (on ? "" : undefined);
	// The current tag stays at 0, so closing its last task does not take away the item the user is on.
	const menuTags = tags
		.map((tag) => ({ ...tag, open: counts.tags.find((entry) => entry.name === tag.name)?.open ?? 0 }))
		.filter((tag) => tag.open > 0 || tag.name === taskListTag);
	return (
		<nav className="home-menu" data-sheet={current(sheet)}>
			{!sheet && (unread > 0 || pathname === "/notifications") && (
				<Link
					to="/notifications"
					className="home-menu-item"
					data-current={current(pathname === "/notifications")}
					onClick={onNavigate}
				>
					<IconBell size={18} />
					<span className="home-menu-label">Notifications</span>
					{unread > 0 && (
						<Badge size="md" radius="xl" px={7}>
							{unread}
						</Badge>
					)}
				</Link>
			)}
			<Link
				to="/"
				search={{ tab: taskList?.tab }}
				className="home-menu-item"
				data-current={current(taskListTag === null)}
				onClick={onNavigate}
			>
				<IconList size={18} />
				<span className="home-menu-label">Tasks</span>
			</Link>
			{(drafts > 0 || pathname === "/drafts") && (
				<Link to="/drafts" className="home-menu-item" data-current={current(pathname === "/drafts")} onClick={onNavigate}>
					<IconNotes size={18} />
					<span className="home-menu-label">Drafts</span>
					{drafts > 0 && (
						<span className="home-menu-count" data-dimmed="">
							{drafts}
						</span>
					)}
				</Link>
			)}
			<Link to="/activity" className="home-menu-item" data-current={current(pathname === "/activity")} onClick={onNavigate}>
				<IconActivity size={18} />
				<span className="home-menu-label">Activity</span>
			</Link>
			<Link to="/chat" className="home-menu-item" data-current={current(pathname === "/chat")} onClick={onNavigate}>
				<IconMessageCircle size={18} />
				<span className="home-menu-label">Chat</span>
			</Link>
			{menuTags.length > 0 && <div className="home-menu-heading">Tags</div>}
			{menuTags.map((tag) => (
				<Link
					key={tag.name}
					to="/"
					search={{ tag: [tag.name], tab: taskList?.tab }}
					className="home-menu-item home-menu-tag"
					data-current={current(taskListTag === tag.name)}
					onClick={onNavigate}
				>
					<span className="home-menu-label">
						<TagMark name={tag.name} />
					</span>
					<span className="home-menu-count" data-dimmed="">
						{tag.open}
					</span>
				</Link>
			))}
			<div className="home-menu-version">
				<AppVersion size="xs" />
			</div>
		</nav>
	);
}
