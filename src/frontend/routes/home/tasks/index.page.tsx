import { CloseButton, Group, Pagination, Text, Title } from "@mantine/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { TASK_PAGE_SIZE, TaskListQuery } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { TagDot } from "@/components/TagBadge.tsx";
import { today } from "@/utils/format.ts";
import { HomeTaskRow } from "../-shared/HomeTaskRow.tsx";
import { TaskFilterButton, TaskFilterPlaques, TaskStatusSwitch } from "./-local/TaskFilters.tsx";

export const Route = createFileRoute("/_auth/_home/tasks")({
	validateSearch: TaskListQuery,
	// The defaults stay out of the URL: /tasks is the first page of the open tasks.
	search: { middlewares: [stripSearchParams({ status: "open", page: 1, tag: [], sort: "updated" })] },
	loaderDeps: ({ search }) => search,
	loader: ({ context, deps }) => context.load(api.queries.listTasks(deps)),
	component: TasksPage,
});

/**
 * Every task the user reads, filtered and sorted by the URL. The title is the first tag of the filter, as the menu's
 * tag opens it, with a × that drops it; without one it is "All tasks". Beside it the status and the button of the other
 * filters; the filters set show as plaques under it.
 */
function TasksPage() {
	const search = Route.useSearch();
	const { status, page } = search;
	// Typed from this route, so `prev` below is this page's search and not every page's: `status` means other things
	// elsewhere.
	const navigate = Route.useNavigate();
	const setSearch = (patch: Partial<TaskListQuery>) =>
		navigate({ to: "/tasks", search: (prev) => ({ ...prev, page: 1, ...patch }) });
	const taskPage = useSuspenseQuery(api.queries.listTasks(search)).data;
	const tags = api.cache.useTags();
	const titleTag = search.tag[0];
	const total = taskPage[status];
	const filtered = search.tag.length > 0 || search.author !== undefined || search.assignee !== undefined;
	const day = today();
	return (
		<>
			<Group gap="sm" mb="md" wrap="wrap">
				{titleTag === undefined ? (
					<Title order={2}>All tasks</Title>
				) : (
					<Group gap="sm" wrap="nowrap" miw={0}>
						<TagDot color={tags.find((tag) => tag.name === titleTag)?.color ?? null} size={12} />
						<Title order={2}>{titleTag}</Title>
						<CloseButton size="md" c="dimmed" title="Remove this tag" onClick={() => setSearch({ tag: search.tag.slice(1) })} />
					</Group>
				)}
				<Group gap="xs" ml="auto" wrap="nowrap">
					<TaskStatusSwitch status={status} open={taskPage.open} closed={taskPage.closed} />
					<TaskFilterButton query={search} onChange={setSearch} />
				</Group>
			</Group>
			<TaskFilterPlaques query={search} onChange={setSearch} />
			{taskPage.tasks.length === 0 ? (
				<Text c="dimmed" py="md">
					{filtered ? "Nothing matches the filter." : status === "open" ? "Nothing open." : "Nothing closed yet."}
				</Text>
			) : (
				<div className="task-list">
					{taskPage.tasks.map((task) => (
						<HomeTaskRow key={task.id} task={task} day={day} assignee />
					))}
				</div>
			)}
			{/* The pager stays past the first page even when the total shrank under it, so an empty page has a way back. */}
			{(page > 1 || total > TASK_PAGE_SIZE) && (
				<Pagination
					total={Math.max(1, Math.ceil(total / TASK_PAGE_SIZE))}
					value={page}
					onChange={(value) => setSearch({ page: value })}
					mt="md"
				/>
			)}
		</>
	);
}
