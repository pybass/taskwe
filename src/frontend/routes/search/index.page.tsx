import { Box, Flex, Pagination, Stack, Text } from "@mantine/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, stripSearchParams, useNavigate } from "@tanstack/react-router";
import { SearchQuery } from "#shared/models/search.ts";
import { TASK_PAGE_SIZE } from "#shared/models/task.ts";
import { api } from "@/api/index.ts";
import { SearchInput } from "@/components/search/SearchInput.tsx";
import { TagsField } from "@/components/tag/TagsField.tsx";
import { TaskRow } from "@/components/task/TaskRow.tsx";
import { TabCount, TabLink } from "@/components/ui/TabLink.tsx";
import { today } from "@/utils/format.ts";
import { SearchSnippet } from "./-local/SearchSnippet.tsx";
// The tab bar is written here as `tab-*` classes.
import "@/components/ui/tab-link.css";

export const Route = createFileRoute("/_auth/search")({
	validateSearch: SearchQuery,
	// The defaults stay out of the URL: /search?q=pool is the first page of every match.
	search: { middlewares: [stripSearchParams({ q: "", status: "all", tag: [], page: 1 })] },
	loaderDeps: ({ search }) => search,
	loader: async ({ context, deps }) => {
		if (deps.q !== "") await context.load(api.search.searchTasks(deps));
	},
	component: SearchPage,
});

const STATUS_TABS: { value: SearchQuery["status"]; label: string }[] = [
	{ value: "all", label: "All" },
	{ value: "open", label: "Open" },
	{ value: "closed", label: "Closed" },
];

function SearchPage() {
	const search = Route.useSearch();
	return (
		<>
			{/* Below `md` the header's search is a link that leads here, so the page has its own box, focused while empty. */}
			<SearchInput value={search.q} autoFocus={search.q === ""} hiddenFrom="md" mb="md" />
			{search.q === "" ? (
				<Text c="dimmed" py="md">
					Type a word to search all your tasks.
				</Text>
			) : (
				<SearchResults search={search} />
			)}
		</>
	);
}

/**
 * The tabs by status with their counts and the tag filter, then the results as task rows: a row found by its body or
 * a comment shows the excerpt, and one found by a comment links to it.
 */
function SearchResults({ search }: { search: SearchQuery }) {
	const navigate = useNavigate();
	// The tag list plus a name of the URL it lacks, so the filter shows it.
	const tagNames = [...new Set([...api.tag.useTags().map((tag) => tag.name), ...search.tag])];
	const page = useSuspenseQuery(api.search.searchTasks(search)).data;
	const counts = { all: page.open + page.closed, open: page.open, closed: page.closed };
	const day = today();
	return (
		<>
			{/* The tag filter goes to its own line when the tabs leave no room, as on a phone. */}
			<Flex align="center" columnGap={{ base: "md", sm: "xl" }} rowGap="xs" wrap="wrap" mt="sm" mb="lg">
				<nav className="tab-bar">
					{STATUS_TABS.map(({ value, label }) => (
						<TabLink
							key={value}
							to="/search"
							search={(prev) => ({ ...prev, page: 1, status: value })}
							current={search.status === value}
						>
							{label}
							<TabCount>{counts[value]}</TabCount>
						</TabLink>
					))}
				</nav>
				{tagNames.length > 0 && (
					<Box w="12em" ml="auto">
						<TagsField
							placeholder="Any tags"
							names={tagNames}
							value={search.tag}
							onChange={(values: string[]) => navigate({ to: "/search", search: (prev) => ({ ...prev, page: 1, tag: values }) })}
							clearable
						/>
					</Box>
				)}
			</Flex>
			{page.results.length === 0 ? (
				<Text c="dimmed" py="md">
					Nothing found.
				</Text>
			) : (
				<Stack gap={0}>
					{page.results.map(({ task, found }) => (
						<TaskRow key={task.id} task={task} day={day} hash={found.in === "comment" ? `c${found.number}` : undefined}>
							{found.in === "title" ? undefined : <SearchSnippet found={found} />}
						</TaskRow>
					))}
				</Stack>
			)}
			{/* The pager stays past the first page even when the total shrank under it, so an empty page has a way back. */}
			{(search.page > 1 || counts[search.status] > TASK_PAGE_SIZE) && (
				<Pagination
					total={Math.max(1, Math.ceil(counts[search.status] / TASK_PAGE_SIZE))}
					value={search.page}
					onChange={(value) => navigate({ to: "/search", search: (prev) => ({ ...prev, page: value }) })}
					mt="md"
				/>
			)}
		</>
	);
}
