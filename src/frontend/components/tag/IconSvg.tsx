import type { CSSProperties } from "react";
import type { IconDrawing } from "#shared/models/tag.ts";

type Props = {
	drawing: IconDrawing;
	/** A length, such as `1em`, or pixels. */
	size: number | string;
	/** The width of the lines, in the units of the 24 by 24 box. */
	stroke: number;
	className?: string;
	style?: CSSProperties;
};

/** An icon the server gave as a drawing, with the look of a component of `@tabler/icons-react`. */
export function IconSvg({ drawing, size, stroke, className, style }: Props) {
	return (
		// biome-ignore lint/a11y/noSvgWithoutTitle: the app has no screen reader support, and a title would add a tooltip.
		<svg
			viewBox="0 0 24 24"
			width={size}
			height={size}
			fill="none"
			stroke="currentColor"
			strokeWidth={stroke}
			strokeLinecap="round"
			strokeLinejoin="round"
			className={className}
			style={style}
		>
			{drawing.map((path) => (
				<path key={path.d} {...path} />
			))}
		</svg>
	);
}
