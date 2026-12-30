import { isLightColor, useMantineTheme } from "@mantine/core";
import { IconTag } from "@tabler/icons-react";
import { Fragment } from "react";
import type { TagGroup } from "#shared/models/tag.ts";
import { api } from "@/api/index.ts";
import { IconSvg } from "./IconSvg.tsx";
import "./tag-marks.css";

/** Tag names in the order every page shows them: the ones the tag list has, in its order, then the bare names sorted. */
export function useOrderedTags(names: string[]): string[] {
	const known = api.cache
		.useTags()
		.filter((tag) => names.includes(tag.name))
		.map((tag) => tag.name);
	return [...known, ...names.filter((name) => !known.includes(name)).sort()];
}

/**
 * The icon of a group, in a mark or beside the group's name: the plain tag icon with no group, or when the library no
 * longer has the group's icon.
 */
export function GroupIcon({ group, stroke, color }: { group: TagGroup | undefined; stroke: number; color?: string }) {
	const props = { size: "1em", stroke, className: "tag-mark-icon", style: { color } };
	const drawing = group?.drawing ?? null;
	return drawing === null ? <IconTag {...props} /> : <IconSvg drawing={drawing} {...props} />;
}

/**
 * One tag, the one look of a tag on every page, the menu, titles, and pickers included: the icon of its group, or a tag
 * icon with no group, and the name, grey, or in the tag's color and bold; a name the tag list lacks is dimmed with no
 * icon. The icon is not a #, which a task number such as #42 has. Inline, and the size follows the text around. The mark
 * sets its own colors, so a parent's color, such as a current menu item's, does not reach it. `icon` false leaves the
 * icon out, for a list that shows it once beside the group's name; a light color then shows nowhere.
 */
export function TagMark({ name, icon = true }: { name: string; icon?: boolean }) {
	const tag = api.cache.useTags().find((entry) => entry.name === name);
	const group = api.cache.useTagGroups().find((entry) => entry.name === tag?.groupName);
	// Its luminance threshold, the one a Badge's `autoContrast` uses, tells a tag color too light to be text.
	const theme = useMantineTheme();
	if (tag === undefined)
		return (
			<span className="tag-mark" data-unknown="">
				{name}
			</span>
		);
	if (tag.color === null)
		return (
			<span className="tag-mark">
				{icon && <GroupIcon group={group} stroke={1.5} />}
				{name}
			</span>
		);
	return (
		<span
			className="tag-mark"
			data-colored=""
			// A light color, such as yellow, would not read as text: the name is then in the text color, the icon alone in the tag's.
			style={{ color: isLightColor(tag.color, theme.luminanceThreshold) ? "var(--mantine-color-text)" : tag.color }}
		>
			{icon && <GroupIcon group={group} stroke={2} color={tag.color} />}
			{name}
		</span>
	);
}

/**
 * A group of tags, as the admin pages name it: its icon and its name. The bare name when no group has
 * it now, as in an event from before a rename or a delete.
 */
export function TagGroupMark({ name }: { name: string }) {
	const group = api.cache.useTagGroups().find((entry) => entry.name === name);
	if (group === undefined) return name;
	return (
		<span className="tag-mark">
			<GroupIcon group={group} stroke={1.5} />
			{name}
		</span>
	);
}

/**
 * Several tags as `TagMark`s, in the order every page shows them. No wrapper, and a space before each mark: in running
 * text they wrap like words, and in a flex line, where the spaces vanish, the parent sets the gaps.
 */
export function TagMarks({ tags }: { tags: string[] }) {
	return useOrderedTags(tags).map((name) => (
		<Fragment key={name}>
			{" "}
			<TagMark name={name} />
		</Fragment>
	));
}
