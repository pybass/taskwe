import { Box } from "@mantine/core";

/** The dot of a tag's color in a picker, `size` px wide; nothing for a tag without a color or a bare name (`null`). */
export function TagDot({ color, size = 8 }: { color: string | null; size?: number }) {
	if (color === null) return null;
	return <Box component="span" display="inline-block" w={size} h={size} bdrs="50%" flex="0 0 auto" bg={color} />;
}
