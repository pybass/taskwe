import { ActionIcon, Box, Divider, Group, Menu, Text, UnstyledButton, useMatches } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import {
	IconChevronDown,
	IconDatabase,
	IconKey,
	IconListCheck,
	IconLogout,
	IconPlus,
	IconSearch,
	IconTag,
	IconUser,
	IconUsers,
} from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { User } from "#shared/user.ts";
import { api } from "@/api/index.ts";
import { CustomLink } from "@/components/CustomLink.tsx";
import { LinkActionIcon } from "@/components/LinkActionIcon.tsx";
import { LinkButton } from "@/components/LinkButton.tsx";
import { SearchInput } from "@/components/SearchInput.tsx";
import { TagDot } from "@/components/TagBadge.tsx";
import { Username } from "@/components/Username.tsx";
import "./header.css";

/** The header's icon buttons are 34px below `sm` for the thumb, 28px from there. Read synchronously, so desktop never flashes the large size. */
function useHeaderIconSize() {
	return useMatches({ base: "lg", sm: "md" }, { getInitialValueInEffect: false });
}

/** A count pair for a menu entry: the open tasks assigned to the user over all the open tasks. */
function MenuCounts({ mine, open }: { mine: number; open: number }) {
	return (
		<Text span size="xs" c="dimmed" ml="md" style={{ whiteSpace: "nowrap" }}>
			{mine} / {open}
		</Text>
	);
}

/**
 * "Tasks" as a link to the task list, or the tag's name while the list is filtered by that one tag, and a chevron
 * that opens the menu of the list: all tasks, then every tag of the tag list in its order, each opening the list
 * filtered by it. Each entry has the user's open tasks over all the open tasks the user reads.
 */
function TasksMenu() {
	const counts = useSuspenseQuery(api.queries.getTaskCounts()).data;
	const tags = api.cache.useTags();
	const iconSize = useHeaderIconSize();
	const onList = useLocation({ select: (location) => location.pathname === "/tasks" });
	const { tag: listTags } = useSearch({ strict: false });
	const currentTag = onList && listTags?.length === 1 ? listTags[0] : undefined;
	// The dropdown hangs from the chevron; shifted left by the name it starts under the name's left edge instead.
	const name = useElementSize();
	// A name no open task carries is missing from the counts: it counts zero.
	const item = (tag: string | undefined, left: ReactNode, label: string, current: boolean) => {
		const entry = tag === undefined ? counts : counts.tags.find((candidate) => candidate.name === tag);
		return (
			<Menu.Item
				key={tag ?? ""}
				renderRoot={(props) => <Link to="/tasks" search={tag === undefined ? {} : { tag: [tag] }} {...props} />}
				leftSection={left}
				rightSection={<MenuCounts mine={entry?.mine ?? 0} open={entry?.open ?? 0} />}
				// The label section is flex: 1 with the default min-width, so without this a long name cannot shrink.
				styles={{ itemLabel: { minWidth: 0 } }}
			>
				<Text size="sm" fw={current ? 600 : undefined} truncate>
					{label}
				</Text>
			</Menu.Item>
		);
	};
	return (
		<Group gap={0} wrap="nowrap" miw={0}>
			<Menu position="bottom-start" width={260} offset={{ mainAxis: 8, crossAxis: -name.width }}>
				<Text component="div" ref={name.ref} px="xs" miw={0} truncate>
					<CustomLink
						to="/tasks"
						search={currentTag === undefined ? {} : { tag: [currentTag] }}
						fw={500}
						underline="hover"
						c="var(--mantine-color-text)"
					>
						{currentTag ?? "Tasks"}
					</CustomLink>
				</Text>
				<Menu.Target>
					<ActionIcon variant="subtle" color="gray" size={iconSize}>
						<IconChevronDown size={16} />
					</ActionIcon>
				</Menu.Target>
				<Menu.Dropdown>
					{item(undefined, <IconListCheck size={16} />, "All tasks", onList && listTags?.length === 0)}
					{tags.length > 0 && <Menu.Divider />}
					{tags.map((tag) => item(tag.name, <TagDot color={tag.color} />, tag.name, currentTag === tag.name))}
				</Menu.Dropdown>
			</Menu>
		</Group>
	);
}

/**
 * The primary action of the app, on every page. On the task list the form presets the tags the list is filtered by.
 * From `sm` a pill in the header, a pine tint, not a filled block: the logo tile stays the only solid green in the
 * header, and the pill sits at the header's icon-button height instead of towering over it. Below `sm` the header
 * has no room for it, so it is a filled round button floating in the bottom right corner, in reach of the thumb; the
 * new task page itself has none there.
 */
function NewTaskButton() {
	const pathname = useLocation({ select: (location) => location.pathname });
	const { tag } = useSearch({ strict: false });
	const search = pathname === "/tasks" && tag !== undefined && tag.length > 0 ? { tag } : {};
	return (
		<>
			<LinkButton
				to="/t/new"
				search={search}
				variant="light"
				radius="xl"
				size="sm"
				leftSection={<IconPlus size={16} stroke={2.5} />}
				visibleFrom="sm"
			>
				New task
			</LinkButton>
			{pathname !== "/t/new" && (
				// 56px: the size a phone's floating action button has everywhere else.
				<LinkActionIcon to="/t/new" search={search} radius="xl" size={56} hiddenFrom="sm" className="header-fab">
					<IconPlus size={26} stroke={2.5} />
				</LinkActionIcon>
			)}
		</>
	);
}

/** The admin pages, one menu item each: the admin switcher's list and the admin part of the user menu. */
function AdminMenuItems() {
	return (
		<>
			<Menu.Item component={Link} to="/admin/users" leftSection={<IconUsers size={16} />}>
				Users
			</Menu.Item>
			<Menu.Item component={Link} to="/admin/tags" leftSection={<IconTag size={16} />}>
				Tags
			</Menu.Item>
			<Menu.Item component={Link} to="/admin/backups" leftSection={<IconDatabase size={16} />}>
				Backups
			</Menu.Item>
		</>
	);
}

/** The admin section's counterpart of the tasks menu: "Admin" where "Tasks" goes, and a menu of its pages. */
function AdminSwitcher() {
	const iconSize = useHeaderIconSize();
	return (
		<Group gap={0} wrap="nowrap">
			<Text fw={500} px="xs" style={{ whiteSpace: "nowrap" }}>
				Admin
			</Text>
			<Menu position="bottom-start" width={200}>
				<Menu.Target>
					<ActionIcon variant="subtle" color="gray" size={iconSize}>
						<IconChevronDown size={16} />
					</ActionIcon>
				</Menu.Target>
				<Menu.Dropdown>
					<AdminMenuItems />
				</Menu.Dropdown>
			</Menu>
		</Group>
	);
}

/** The mark's check on its green tile; the wordmark's `currentColor` comes from the link. */
function LogoMark() {
	return (
		<>
			<rect width="32" height="32" rx="9" fill="var(--mantine-primary-color-filled)" />
			<path
				d="m8 16 5.5 5.5L24 11"
				stroke="var(--mantine-color-white)"
				strokeWidth="3"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<path d="M8 10h7" stroke="var(--mantine-color-white)" strokeOpacity="0.5" strokeWidth="3" strokeLinecap="round" />
		</>
	);
}

/** The only link home: the mark alone below `sm`, the mark with the wordmark from there. */
function Logo() {
	return (
		<CustomLink to="/" display="flex" style={{ flexShrink: 0 }}>
			<Box component="svg" hiddenFrom="sm" width="32" height="32" viewBox="0 0 32 32" fill="none">
				<LogoMark />
			</Box>
			<Box component="svg" visibleFrom="sm" width="144" height="32" viewBox="0 0 144 32" fill="none">
				<LogoMark />
				<g stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
					<path d="M46 8v13q0 4 5 3M42 13h10" />
					<path d="M68 13v11m0-5.5a5.5 5.5 0 1 0-11 0 5.5 5.5 0 1 0 11 0" />
					<path d="M83 14q-2-2-5-1t-3 3q0 2 4 2.5t4 3q-1 4-9 1.5" />
					<path d="M90 7v17m9-11-9 7m4-3 6 7" />
					<path d="m105 13 3.5 11 4.5-9 4.5 9 3.5-11" />
					<path d="M127 18h12q0-5-5.5-5t-6 5.5q0 5.5 6 5.5 3 0 5-2" />
				</g>
			</Box>
		</CustomLink>
	);
}

/**
 * The logo, the tasks menu (or the admin switcher on admin pages), "New task", then the search box and the user
 * menu. Below `sm` the separator goes, New task floats over the page, and the user menu opens from a user icon, with
 * the username as the menu's first label. Below `md` the search box is an icon that opens the search page, which has
 * its own box there.
 */
export function Header({ user }: { user: User }) {
	const logoutMutation = api.mutations.useLogout();
	const inAdmin = useLocation({ select: (location) => location.pathname.startsWith("/admin") });
	// On the search page the box keeps the text searched.
	const { q: searchText } = useSearch({ strict: false });
	const iconSize = useHeaderIconSize();
	return (
		<header>
			<Group justify="space-between" py="sm" wrap="nowrap">
				<Group gap="sm" wrap="nowrap" miw={0}>
					<Logo />
					<Text c="dimmed" fw={300} fz="lg" visibleFrom="sm">
						/
					</Text>
					{inAdmin ? <AdminSwitcher /> : <TasksMenu />}
					<NewTaskButton />
				</Group>
				<Group gap="sm" wrap="nowrap" style={{ flexShrink: 0 }}>
					<SearchInput value={searchText ?? ""} visibleFrom="md" w="14em" />
					<LinkActionIcon to="/search" variant="subtle" color="gray" size={iconSize} hiddenFrom="md">
						<IconSearch size={18} />
					</LinkActionIcon>
					<Menu>
						<Menu.Target>
							<UnstyledButton style={{ flexShrink: 0 }}>
								<Group gap="xs" wrap="nowrap" mih={34}>
									<Text fw={500} visibleFrom="sm">
										<Username username={user.username} />
									</Text>
									<Box visibleFrom="sm" display="flex">
										<IconChevronDown size={16} />
									</Box>
									{/* A twin of the search icon beside it: the app has no avatars to show. */}
									<ActionIcon component="span" variant="subtle" color="gray" size={iconSize} hiddenFrom="sm">
										<IconUser size={18} />
									</ActionIcon>
								</Group>
							</UnstyledButton>
						</Menu.Target>
						<Menu.Dropdown>
							<Menu.Label hiddenFrom="sm">
								<Username username={user.username} />
							</Menu.Label>
							{user.isAdmin && (
								<>
									<Menu.Label>Admin</Menu.Label>
									<AdminMenuItems />
									<Menu.Divider />
								</>
							)}
							<Menu.Item component={Link} to="/password" leftSection={<IconKey size={16} />}>
								Change password
							</Menu.Item>
							<Menu.Item leftSection={<IconLogout size={16} />} onClick={() => logoutMutation.mutate()}>
								Log out
							</Menu.Item>
						</Menu.Dropdown>
					</Menu>
				</Group>
			</Group>
			<Divider />
		</header>
	);
}
