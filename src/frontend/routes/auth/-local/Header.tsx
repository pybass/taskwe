import { ActionIcon, Box, Group, Indicator, Menu, useMatches } from "@mantine/core";
import {
	IconBell,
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
import { useState } from "react";
import type { User } from "#shared/user.ts";
import { api } from "@/api/index.ts";
import { CustomLink } from "@/components/CustomLink.tsx";
import { LinkActionIcon } from "@/components/LinkActionIcon.tsx";
import { LinkButton } from "@/components/LinkButton.tsx";
import { SearchInput } from "@/components/SearchInput.tsx";
import { Username } from "@/components/Username.tsx";
import "./header.css";

/**
 * The header's icon buttons are 34px below `sm` for the thumb, and from there 36px, the height of New task beside them.
 * Read synchronously, so a page never flashes the other size.
 */
function useHeaderIconSize() {
	return useMatches({ base: "lg", sm: "input-sm" }, { getInitialValueInEffect: false });
}

/**
 * The search from `md`: an icon that opens the search box in its place, focused. The box closes as `SearchInput` says,
 * and on a move to another page, since the header keys it by the path. On the search page it is open with the text
 * searched and has no ×. Below `md` the header has a link to the search page instead, which has its own box there.
 */
function HeaderSearch() {
	const { q } = useSearch({ strict: false });
	const [open, setOpen] = useState(false);
	const iconSize = useHeaderIconSize();
	if (q !== undefined) return <SearchInput value={q} visibleFrom="md" w="27.5rem" />;
	if (open) return <SearchInput value="" autoFocus visibleFrom="md" w="27.5rem" onClose={() => setOpen(false)} />;
	return (
		<ActionIcon variant="subtle" color="gray" size={iconSize} visibleFrom="md" onClick={() => setOpen(true)}>
			<IconSearch size={18} />
		</ActionIcon>
	);
}

/**
 * The primary action of the app, on every page. On the task list the form presets the tags the list is filtered by.
 * From `sm` a filled button in the header. Below `sm` the header has no room for it, so it is a filled round button
 * floating in the bottom right corner, in reach of the thumb; the new task page itself has none there, nor the chat,
 * whose Send it would cover.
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
			{pathname !== "/t/new" && pathname !== "/chat" && (
				// 56px: the size a phone's floating action button has everywhere else.
				<LinkActionIcon to="/t/new" search={search} radius="xl" size={56} hiddenFrom="sm" className="header-fab">
					<IconPlus size={26} stroke={2.5} />
				</LinkActionIcon>
			)}
		</>
	);
}

/**
 * The only link home, on a phone too, where the header's icons leave room for it: the mark, a lowercase w drawn as two
 * ticks on a green tile, as in `favicon.svg`, then the name in the app's font.
 */
function Logo() {
	return (
		<CustomLink
			to="/"
			display="flex"
			fz={21}
			fw={600}
			lh={1}
			style={{ flexShrink: 0, alignItems: "center", gap: 10, letterSpacing: "-0.02em" }}
		>
			<Box component="svg" width="28" height="28" viewBox="0 0 32 32">
				<rect width="32" height="32" rx="9" fill="var(--mantine-primary-color-filled)" />
				<path
					d="M6.5 12.5l4.5 9 5-8 5 8 5-12"
					fill="none"
					stroke="var(--mantine-color-white)"
					strokeWidth="3"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</Box>
			taskwe
		</CustomLink>
	);
}

/**
 * The logo at the left; at the right a row of quiet icon buttons, the same on every width, with "New task" the one
 * filled control: the search, New task, and the user menu, which opens from a user icon with the username as its first
 * label. The row ends where the home pages' content ends. Below `sm` New task floats over the page and a bell before
 * the search icon opens Notifications, with `unread`, the count of tasks with unread notifications, on it. The bell
 * shows even at zero: the push switch is on that page.
 */
export function Header({ user, unread }: { user: User; unread: number }) {
	const logoutMutation = api.mutations.useLogout();
	const pathname = useLocation({ select: (location) => location.pathname });
	const iconSize = useHeaderIconSize();
	return (
		<header className="header">
			<Logo />
			<Group gap="xs" wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
				<Indicator label={unread} size={18} offset={4} disabled={unread === 0} hiddenFrom="sm">
					<LinkActionIcon to="/notifications" variant="subtle" color="gray" size={iconSize}>
						<IconBell size={18} />
					</LinkActionIcon>
				</Indicator>
				<HeaderSearch key={pathname} />
				<LinkActionIcon to="/search" variant="subtle" color="gray" size={iconSize} hiddenFrom="md">
					<IconSearch size={18} />
				</LinkActionIcon>
				<NewTaskButton />
				<Menu position="bottom-end">
					<Menu.Target>
						{/* A twin of the search icon beside it: the app has no avatars to show. */}
						<ActionIcon variant="subtle" color="gray" size={iconSize}>
							<IconUser size={18} />
						</ActionIcon>
					</Menu.Target>
					<Menu.Dropdown>
						<Menu.Label>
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
