import { Badge, Box } from "@mantine/core";
import { Fragment } from "react";
import type { Tag } from "#shared/tag.ts";
import { api } from "@/api/index.ts";

/**
 * A dot in the tag's color before its name in a thin gray pill, so any color stays readable and quiet. A span: it
 * sits in running text. A bare name, one the tag list does not have, is the same pill in grey.
 */
export function TagBadge({ tag }: { tag: Pick<Tag, "name" | "color"> | string }) {
	const unknown = typeof tag === "string";
	return (
		<Badge
			component="span"
			variant="default"
			size="sm"
			radius="xl"
			tt="none"
			fw={500}
			c={unknown ? "dimmed" : undefined}
			leftSection={<TagDot color={unknown ? null : tag.color} />}
		>
			{unknown ? tag : tag.name}
		</Badge>
	);
}

/** The dot of a tag's color, `size` px wide; grey for a bare name (`null`). */
export function TagDot({ color, size = 8 }: { color: string | null; size?: number }) {
	return (
		<Box
			component="span"
			display="inline-block"
			w={size}
			h={size}
			bdrs="50%"
			flex="0 0 auto"
			bg={color ?? "var(--mantine-color-gray-4)"}
		/>
	);
}

/**
 * The badges of a task: the ones the tag list has in its order, then the other names sorted in grey; nothing when
 * none. They come without a wrapper, so they flow in the parent's line like words, a space before each, and wrap one
 * by one.
 */
export function TaskTags({ tags }: { tags: string[] }) {
	const ordered = useOrderedTags(tags);
	return (
		<>
			{ordered.map((tag) => (
				<Fragment key={typeof tag === "string" ? tag : tag.name}>
					{" "}
					<TagBadge tag={tag} />
				</Fragment>
			))}
		</>
	);
}

/** A task's tag names in the order every page shows them: the ones the tag list has, in its order, then the bare names sorted. */
export function useOrderedTags(names: string[]): (Tag | string)[] {
	const known = api.cache.useTags().filter((tag) => names.includes(tag.name));
	return [...known, ...names.filter((name) => !known.some((tag) => tag.name === name)).sort()];
}

/** Tag names from an event, in running text: a name the tag list has gets its badge, any other the grey one, since an event keeps the name of the moment. */
export function TagNames({ names }: { names: string[] }) {
	const tags = api.cache.useTags();
	return (
		<>
			{names.map((name, index) => (
				<span key={name}>
					{index > 0 && ", "}
					<TagBadge tag={tags.find((tag) => tag.name === name) ?? name} />
				</span>
			))}
		</>
	);
}
