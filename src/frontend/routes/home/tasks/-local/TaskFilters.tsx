import { ActionIcon, Anchor, CloseButton, Popover, Text, UnstyledButton } from "@mantine/core";
import { IconAdjustmentsHorizontal, IconCheck } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { defaultTaskOrder, type TaskListQuery, type TaskSort } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { TagMark, useOrderedTags } from "@/components/TagMarks.tsx";
import "./task-filters.css";

// The sort control's entries: a sort and an order as one choice, the default order of each sort first.
const SORTS: { label: string; sort: TaskSort; order: "asc" | "desc" }[] = [
	{ label: "Last update, newest first", sort: "updated", order: "desc" },
	{ label: "Last update, oldest first", sort: "updated", order: "asc" },
	{ label: "Created, newest first", sort: "created", order: "desc" },
	{ label: "Created, oldest first", sort: "created", order: "asc" },
	{ label: "Due date, soonest first", sort: "due", order: "asc" },
	{ label: "Due date, latest first", sort: "due", order: "desc" },
];

/** The entry of `SORTS` the query names; its order may be absent, meaning the sort's default. */
function currentSort(query: TaskListQuery) {
	const order = query.order ?? defaultTaskOrder(query.sort);
	return SORTS.find((entry) => entry.sort === query.sort && entry.order === order);
}

/** The text a filter shows for a username: "me" for the caller. */
function useUserLabel(): (username: string) => string {
	const currentUser = api.cache.useCurrentUser();
	return (username) => (username === currentUser.username ? "me" : username);
}

/**
 * Mine, Open, and Closed with their counts as pills, the current one filled. Mine is left out while its count is 0.
 * Each keeps the tags and the author; Mine drops the assignee and the sort, which it fixes.
 */
export function TaskTabs({
	tab,
	mine,
	open,
	closed,
}: {
	tab: "mine" | "open" | "closed";
	mine: number;
	open: number;
	closed: number;
}) {
	const tabs: { value: typeof tab; label: string; count: number }[] = [
		{ value: "open", label: "Open", count: open },
		{ value: "closed", label: "Closed", count: closed },
	];
	if (mine > 0) tabs.unshift({ value: "mine", label: "Mine", count: mine });
	return (
		<span className="task-filters-status">
			{tabs.map(({ value, label, count }) => (
				<Link
					key={value}
					to="/"
					search={(prev) =>
						value === "mine"
							? { ...prev, page: 1, tab: value, assignee: undefined, sort: "updated", order: undefined }
							: { ...prev, page: 1, tab: value }
					}
					className="task-filters-status-link"
					data-current={tab === value ? "" : undefined}
				>
					{label}
					<span className="task-filters-status-count">{count}</span>
				</Link>
			))}
		</span>
	);
}

/**
 * The button that opens every filter but the tab: the assignee, the author, the tags, and the sort, each a set of
 * chips or a list that writes the URL on click and stays open for the next choice. `mine`, on the Mine tab, leaves
 * out the assignee and the sort, which Mine fixes. A tag picked here joins the filter after the ones there, so the
 * first stays the page's title.
 */
export function TaskFilterButton({
	query,
	mine,
	onChange,
}: {
	query: TaskListQuery;
	mine: boolean;
	onChange: (patch: Partial<TaskListQuery>) => void;
}) {
	const users = api.cache.useUsers();
	const currentUser = api.cache.useCurrentUser();
	const tags = api.cache.useTags();
	const userLabel = useUserLabel();
	// The caller first, as "me", then the others.
	const people = [currentUser.username, ...users.map((user) => user.username).filter((name) => name !== currentUser.username)];
	// The tag list plus a name of the URL it lacks, such as one deleted since the link was made, in grey.
	const tagNames = [...new Set([...tags.map((tag) => tag.name), ...query.tag])];
	const sort = currentSort(query);
	return (
		<Popover position="bottom-end" width={440} shadow="md" radius="md">
			<Popover.Target>
				<ActionIcon variant="subtle" color="gray" size="lg" title="Filters">
					<IconAdjustmentsHorizontal size={20} stroke={2} />
				</ActionIcon>
			</Popover.Target>
			<Popover.Dropdown p="md">
				{!mine && (
					<FilterSection label="Assignee">
						<FilterChip selected={query.assignee === undefined} onClick={() => onChange({ assignee: undefined })}>
							anyone
						</FilterChip>
						{people.map((name) => (
							<FilterChip key={name} selected={query.assignee === name} onClick={() => onChange({ assignee: name })}>
								{userLabel(name)}
							</FilterChip>
						))}
						<FilterChip selected={query.assignee === "none"} onClick={() => onChange({ assignee: "none" })}>
							unassigned
						</FilterChip>
					</FilterSection>
				)}
				<FilterSection label="Author">
					<FilterChip selected={query.author === undefined} onClick={() => onChange({ author: undefined })}>
						anyone
					</FilterChip>
					{people.map((name) => (
						<FilterChip key={name} selected={query.author === name} onClick={() => onChange({ author: name })}>
							{userLabel(name)}
						</FilterChip>
					))}
				</FilterSection>
				<FilterSection label="Tagged">
					{tagNames.map((name) => {
						const selected = query.tag.includes(name);
						return (
							<FilterChip
								key={name}
								selected={selected}
								onClick={() => onChange({ tag: selected ? query.tag.filter((tag) => tag !== name) : [...query.tag, name] })}
							>
								<TagMark name={name} />
							</FilterChip>
						);
					})}
				</FilterSection>
				{!mine && (
					<>
						<Text size="xs" fw={600} c="dimmed" mb={4}>
							Sort
						</Text>
						{SORTS.map((entry) => (
							<UnstyledButton
								key={entry.label}
								className="task-filters-sort"
								onClick={() =>
									// The default order stays out of the URL.
									onChange({ sort: entry.sort, order: entry.order === defaultTaskOrder(entry.sort) ? undefined : entry.order })
								}
							>
								<span className="task-filters-sort-check">{entry === sort && <IconCheck size={16} stroke={2.6} />}</span>
								{entry.label}
							</UnstyledButton>
						))}
					</>
				)}
			</Popover.Dropdown>
		</Popover>
	);
}

/** A titled group of chips in the filter window. */
function FilterSection({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="task-filters-section">
			<Text size="xs" fw={600} c="dimmed" mb={6}>
				{label}
			</Text>
			<div className="task-filters-chips">{children}</div>
		</div>
	);
}

/** One choice of the filter window, a pill filled while it is the one in the URL. */
function FilterChip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
	return (
		<UnstyledButton className="task-filters-chip" data-selected={selected ? "" : undefined} onClick={onClick}>
			{children}
		</UnstyledButton>
	);
}

/**
 * The filters the URL sets beyond the title's tag, each a plaque whose × drops it, and a Clear that drops them all but
 * the title's tag. Nothing when there is none, so an unfiltered list starts under the title.
 */
export function TaskFilterPlaques({
	query,
	onChange,
}: {
	query: TaskListQuery;
	onChange: (patch: Partial<TaskListQuery>) => void;
}) {
	const userLabel = useUserLabel();
	const sort = currentSort(query);
	// Only the plaques are ordered: the first tag of the URL is the title's.
	const otherTags = useOrderedTags(query.tag.slice(1));
	const plaques: { key: string; label: ReactNode; patch: Partial<TaskListQuery> }[] = [];
	if (query.assignee !== undefined) {
		const label = query.assignee === "none" ? "unassigned" : userLabel(query.assignee);
		plaques.push({ key: "assignee", label: `assignee: ${label}`, patch: { assignee: undefined } });
	}
	if (query.author !== undefined)
		plaques.push({ key: "author", label: `author: ${userLabel(query.author)}`, patch: { author: undefined } });
	for (const name of otherTags) {
		const label = (
			<>
				tag: <TagMark name={name} />
			</>
		);
		plaques.push({ key: `tag-${name}`, label, patch: { tag: query.tag.filter((tag) => tag !== name) } });
	}
	if (sort !== undefined && sort !== SORTS[0])
		plaques.push({ key: "sort", label: `sort: ${sort.label.toLowerCase()}`, patch: { sort: "updated", order: undefined } });
	if (plaques.length === 0) return null;
	return (
		<div className="task-filters-plaques">
			{plaques.map(({ key, label, patch }) => (
				<span key={key} className="task-filters-plaque">
					{label}
					<CloseButton
						size="sm"
						radius="xl"
						variant="transparent"
						c="inherit"
						title="Remove this filter"
						onClick={() => onChange(patch)}
					/>
				</span>
			))}
			<Anchor
				component="button"
				type="button"
				size="sm"
				ml="xs"
				onClick={() =>
					onChange({ assignee: undefined, author: undefined, tag: query.tag.slice(0, 1), sort: "updated", order: undefined })
				}
			>
				Clear
			</Anchor>
		</div>
	);
}
