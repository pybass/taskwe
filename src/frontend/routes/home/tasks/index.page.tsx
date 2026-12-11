import { CloseButton, Group, Pagination, Text } from "@mantine/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { z } from "zod";
import { TASK_PAGE_SIZE, type Task, TaskListQuery } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { TagDot } from "@/components/TagBadge.tsx";
import { TaskRow } from "@/components/TaskRow.tsx";
import { addDays, today } from "@/utils/format.ts";
import { HomeTitle } from "../-shared/HomeTitle.tsx";
import { TaskFilterButton, TaskFilterPlaques, TaskTabs } from "./-local/TaskFilters.tsx";
import "./tasks-page.css";

/**
 * The URL of the task list: the list query with a tab in place of the status. `my` is the user's open tasks, `open`
 * and `closed` every task the user reads; any other value falls back to `my`.
 */
const TaskListSearch = TaskListQuery.omit({ status: true }).extend({
	tab: z.enum(["my", "open", "closed"]).catch("my").default("my"),
});
type TaskListSearch = z.infer<typeof TaskListSearch>;
type TaskTab = TaskListSearch["tab"];

export const Route = createFileRoute("/_auth/_home/")({
	validateSearch: TaskListSearch,
	// The defaults stay out of the URL: / is My tasks.
	search: { middlewares: [stripSearchParams({ tab: "my", page: 1, tag: [], sort: "updated" })] },
	loaderDeps: ({ search }) => search,
	loader: async ({ context, deps }) => {
		const counts = await context.load(api.queries.getTaskCounts());
		await Promise.all([
			context.load(api.queries.listTasks(apiQuery(deps, shownTab(deps.tab, counts.mine)))),
			context.load(api.queries.listMyTasks()),
		]);
	},
	component: TasksPage,
});

/** The tab the page shows: My only while the user has an open task assigned, as its tab is hidden otherwise; then Open. */
function shownTab(tab: TaskTab, mine: number): TaskTab {
	return tab === "my" && mine === 0 ? "open" : tab;
}

/**
 * The API query of a tab, without the tab, so the query key holds only what the server reads. On My it is the first
 * page of Open as the Open tab shows it after the switch, which drops the assignee and the sort: My shows only its
 * Open and Closed counts, and the rows are cached for that switch.
 */
function apiQuery({ tab: _, ...search }: TaskListSearch, tab: TaskTab): TaskListQuery {
	return tab === "my"
		? { ...search, status: "open", page: 1, assignee: undefined, sort: "updated", order: undefined }
		: { ...search, status: tab };
}

/**
 * The user's open tasks that match the tags and the author of `query`, in the order of My: the overdue and the due
 * within 3 days first, soonest first; the rest by last update, newest first, whatever their due date, so a routine
 * due in months does not sit above the undated for good. The cut is on the browser's day, hence the sort is here and
 * not in the API, and the API's order, by due date, holds among the due soon.
 */
function myTasks(tasks: readonly Task[], query: TaskListQuery, day: string): Task[] {
	const soonDay = addDays(day, 3);
	const dueSoon = ({ dueDate }: Task) => dueDate !== null && dueDate <= soonDay;
	return tasks
		.filter(
			(task) =>
				query.tag.every((name) => task.tags.includes(name)) && (query.author === undefined || task.author === query.author),
		)
		.sort((a, b) => {
			if (dueSoon(a) !== dueSoon(b)) return dueSoon(a) ? -1 : 1;
			return dueSoon(a) ? 0 : b.updatedAt.localeCompare(a.updatedAt);
		});
}

/**
 * The home page: the tasks the user reads, filtered by the URL. The title is the first tag of the filter, as the
 * menu's tag opens it, with a × that drops it; without one it is "Tasks". Beside it the tabs, My, Open, and Closed,
 * and the button of the other filters; below `sm` the tabs go under them, across the page. The filters set show as
 * plaques under it. My is not paged.
 */
function TasksPage() {
	const search = Route.useSearch();
	// Typed from this route, so `prev` below is this page's search and not every page's.
	const navigate = Route.useNavigate();
	const setSearch = (patch: Partial<TaskListQuery>) => navigate({ to: "/", search: (prev) => ({ ...prev, page: 1, ...patch }) });
	const counts = useSuspenseQuery(api.queries.getTaskCounts()).data;
	const tab = shownTab(search.tab, counts.mine);
	const query = apiQuery(search, tab);
	const taskPage = useSuspenseQuery(api.queries.listTasks(query)).data;
	const day = today();
	const mine = myTasks(useSuspenseQuery(api.queries.listMyTasks()).data, query, day);
	const tags = api.cache.useTags();
	const titleTag = search.tag[0];
	const tasks = tab === "my" ? mine : taskPage.tasks;
	const filtered = query.tag.length > 0 || query.author !== undefined || query.assignee !== undefined;
	return (
		<>
			<div className="tasks-page-head">
				<Group gap="sm" wrap="nowrap" miw={0} className="tasks-page-title">
					{titleTag === undefined ? (
						<HomeTitle>Tasks</HomeTitle>
					) : (
						<>
							<HomeTitle>
								<TagDot color={tags.find((tag) => tag.name === titleTag)?.color ?? null} size={12} />
								{titleTag}
							</HomeTitle>
							<CloseButton size="md" c="dimmed" title="Remove this tag" onClick={() => setSearch({ tag: search.tag.slice(1) })} />
						</>
					)}
				</Group>
				<div className="tasks-page-tabs">
					<TaskTabs tab={tab} my={counts.mine > 0 ? mine.length : null} open={taskPage.open} closed={taskPage.closed} />
				</div>
				<div className="tasks-page-filter">
					<TaskFilterButton query={query} mine={tab === "my"} onChange={setSearch} />
				</div>
			</div>
			<TaskFilterPlaques query={query} onChange={setSearch} />
			{tasks.length === 0 ? (
				<Text c="dimmed" py="md">
					{filtered
						? "Nothing matches the filter."
						: tab === "my"
							? "Nothing is assigned to you."
							: tab === "open"
								? "Nothing open."
								: "Nothing closed yet."}
				</Text>
			) : (
				<div className="task-list">
					{tasks.map((task) => (
						<TaskRow key={task.id} task={task} day={day} assignee={tab !== "my"} />
					))}
				</div>
			)}
			{/* The pager stays past the first page even when the total shrank under it, so an empty page has a way back. */}
			{tab !== "my" && (search.page > 1 || taskPage[tab] > TASK_PAGE_SIZE) && (
				<Pagination
					total={Math.max(1, Math.ceil(taskPage[tab] / TASK_PAGE_SIZE))}
					value={search.page}
					onChange={(value) => setSearch({ page: value })}
					mt="md"
				/>
			)}
		</>
	);
}
