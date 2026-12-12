import { isLightColor, useMantineTheme } from "@mantine/core";
import { IconHash } from "@tabler/icons-react";
import { Fragment } from "react";
import type { Tag } from "#shared/tag.ts";
import { api } from "@/api/index.ts";
import "./tag-marks.css";

/** Tag names in the order every page shows them: the ones the tag list has, in its order, then the bare names sorted. */
function useOrderedTags(names: string[]): (Tag | string)[] {
	const known = api.cache.useTags().filter((tag) => names.includes(tag.name));
	return [...known, ...names.filter((name) => !known.some((tag) => tag.name === name)).sort()];
}

/**
 * Tags as in the menu, the one look of a tag outside the pickers, in the order every page shows them: each a # icon and the name, grey, or in the tag's
 * color and bold; a name the tag list lacks is dimmed with no #. No wrapper, and a space before each mark: in running
 * text they wrap like words, and in a flex line, where the spaces vanish, the parent sets the gaps. The size follows
 * the text around.
 */
export function TagMarks({ tags }: { tags: string[] }) {
	// Its luminance threshold, the one a Badge's `autoContrast` uses, tells a tag color too light to be text.
	const theme = useMantineTheme();
	return useOrderedTags(tags).map((tag) => (
		<Fragment key={typeof tag === "string" ? tag : tag.name}>
			{" "}
			{typeof tag === "string" ? (
				<span className="tag-mark" data-unknown="">
					{tag}
				</span>
			) : tag.color === null ? (
				<span className="tag-mark">
					<IconHash size="1em" stroke={2} className="tag-mark-hash" />
					{tag.name}
				</span>
			) : (
				<span
					className="tag-mark"
					data-colored=""
					// A light color, such as yellow, would not read as text: the name is then in the text color, the # alone in the tag's.
					style={{ color: isLightColor(tag.color, theme.luminanceThreshold) ? "var(--mantine-color-text)" : tag.color }}
				>
					<IconHash size="1em" stroke={2.75} className="tag-mark-hash" style={{ color: tag.color }} />
					{tag.name}
				</span>
			)}
		</Fragment>
	));
}
