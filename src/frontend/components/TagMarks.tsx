import { isLightColor, useMantineTheme } from "@mantine/core";
import { IconTag } from "@tabler/icons-react";
import { Fragment } from "react";
import { api } from "@/api/index.ts";
import "./tag-marks.css";

/** Tag names in the order every page shows them: the ones the tag list has, in its order, then the bare names sorted. */
function useOrderedTags(names: string[]): string[] {
	const known = api.cache
		.useTags()
		.filter((tag) => names.includes(tag.name))
		.map((tag) => tag.name);
	return [...known, ...names.filter((name) => !known.includes(name)).sort()];
}

/**
 * One tag, the one look of a tag on every page, the menu, titles, and pickers included: a tag icon and the name, grey,
 * or in the tag's color and bold; a name the tag list lacks is dimmed with no icon. The icon is not a #, which a task
 * number such as #42 has. Inline, and the size follows the text around. The mark sets its own colors, so a parent's
 * color, such as a current menu item's, does not reach it.
 */
export function TagMark({ name }: { name: string }) {
	const tag = api.cache.useTags().find((entry) => entry.name === name);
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
				<IconTag size="1em" stroke={1.5} className="tag-mark-icon" />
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
			<IconTag size="1em" stroke={2} className="tag-mark-icon" style={{ color: tag.color }} />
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
