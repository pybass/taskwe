import { Badge, Box, Group } from "@mantine/core";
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

/** The dot of a tag's color; grey for a bare name (`null`). */
export function TagDot({ color }: { color: string | null }) {
	return (
		<Box
			component="span"
			display="inline-block"
			w={8}
			h={8}
			bdrs="50%"
			flex="0 0 auto"
			bg={color ?? "var(--mantine-color-gray-4)"}
		/>
	);
}

/**
 * The badges of a task: the ones the tag list has in its order, then the other names sorted in grey; nothing when
 * none. With `inline` they come without a wrapper, so they flow in the parent's line like words, a space before each,
 * and wrap one by one.
 */
export function TaskTags({ tags, inline = false }: { tags: string[]; inline?: boolean }) {
	const known = api.cache.useTags().filter((tag) => tags.includes(tag.name));
	if (tags.length === 0) return null;
	const others = tags.filter((name) => !known.some((tag) => tag.name === name)).sort();
	// The space is what separates the badges in running text; a flex container drops whitespace-only text, so the
	// Group below is unaffected by it.
	const badges = (
		<>
			{known.map((tag) => (
				<Fragment key={tag.name}>
					{" "}
					<TagBadge tag={tag} />
				</Fragment>
			))}
			{others.map((name) => (
				<Fragment key={name}>
					{" "}
					<TagBadge tag={name} />
				</Fragment>
			))}
		</>
	);
	return inline ? badges : <Group gap={4}>{badges}</Group>;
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
