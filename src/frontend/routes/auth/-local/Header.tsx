import { ActionIcon, Box, Group, Indicator, Menu, Text, UnstyledButton, useMatches } from "@mantine/core";
import {
	IconBell,
	IconChevronDown,
	IconDatabase,
	IconHistory,
	IconKey,
	IconLogout,
	IconPlus,
	IconSearch,
	IconTag,
	IconUser,
	IconUsers,
} from "@tabler/icons-react";
import { Link, useLocation, useSearch } from "@tanstack/react-router";
import type { User } from "#shared/user.ts";
import { api } from "@/api/index.ts";
import { CustomLink } from "@/components/CustomLink.tsx";
import { LinkActionIcon } from "@/components/LinkActionIcon.tsx";
import { LinkButton } from "@/components/LinkButton.tsx";
import { SearchInput } from "@/components/SearchInput.tsx";
import { Username } from "@/components/Username.tsx";
import "./header.css";

/** The header's icon buttons are 34px below `sm` for the thumb, 28px from there. Read synchronously, so desktop never flashes the large size. */
function useHeaderIconSize() {
	return useMatches({ base: "lg", sm: "md" }, { getInitialValueInEffect: false });
}

/**
 * The primary action of the app, on every page. On the task list the form presets the tags the list is filtered by.
 * From `sm` a filled button in the header. Below `sm` the header has no room for it, so it is a filled round button
 * floating in the bottom right corner, in reach of the thumb; the new task page itself has none there.
 */
function NewTaskButton() {
	const pathname = useLocation({ select: (location) => location.pathname });
	const { tag } = useSearch({ strict: false });
	const search = pathname === "/" && tag !== undefined && tag.length > 0 ? { tag } : {};
	return (
		<>
			<LinkButton
				to="/t/new"
				search={search}
				radius="md"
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

/** The only link home: the mark with the wordmark, on a phone too, where the header's icons leave room for it. */
function Logo() {
	return (
		<CustomLink to="/" display="flex" style={{ flexShrink: 0 }}>
			<Box component="svg" width="144" height="32" viewBox="0 0 144 32" fill="none">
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
 * The logo, the search box, then "New task" and the user menu at the right end, across the window. Below `md` the
 * search box is an icon beside New task that opens the search page, which has its own box there. Below `sm` New task
 * floats over the page, the user menu opens from a user icon, with the username as the menu's first label, and a
 * bell before the search icon opens Notifications, with `unread`, the count of tasks with unread notifications, on
 * it. The bell shows even at zero: the push switch is on that page.
 */
export function Header({ user, unread }: { user: User; unread: number }) {
	const logoutMutation = api.mutations.useLogout();
	// On the search page the box keeps the text searched.
	const { q: searchText } = useSearch({ strict: false });
	const iconSize = useHeaderIconSize();
	return (
		<header className="header">
			<div className="header-brand">
				<Logo />
			</div>
			<SearchInput value={searchText ?? ""} visibleFrom="md" flex="1 1 20rem" maw="35rem" />
			<Group gap="sm" wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
				<NewTaskButton />
				<Indicator label={unread} size={18} offset={4} disabled={unread === 0} hiddenFrom="sm">
					<LinkActionIcon to="/notifications" variant="subtle" color="gray" size={iconSize}>
						<IconBell size={18} />
					</LinkActionIcon>
				</Indicator>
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
								<Menu.Item component={Link} to="/admin/users" leftSection={<IconUsers size={16} />}>
									Users
								</Menu.Item>
								<Menu.Item component={Link} to="/admin/tags" leftSection={<IconTag size={16} />}>
									Tags
								</Menu.Item>
								<Menu.Item component={Link} to="/admin/backups" leftSection={<IconDatabase size={16} />}>
									Backups
								</Menu.Item>
								<Menu.Item component={Link} to="/admin/events" leftSection={<IconHistory size={16} />}>
									Events
								</Menu.Item>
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
		</header>
	);
}
