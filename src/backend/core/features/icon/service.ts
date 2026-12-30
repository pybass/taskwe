import ICONS from "@tabler/icons/icons.json";
import OUTLINES from "@tabler/icons/tabler-nodes-outline.json";
import { z } from "zod";
import { COMMON_ICONS, type Icon, IconDrawing } from "#shared/models/tag.ts";

/** An icon ready for a search. */
type Entry = Icon & { nameWords: string[]; keywords: string[] };

/**
 * The outline icons of Tabler, the library the web app's own icons come from, embedded in the binary. The browser gets
 * only the drawings it shows, since the whole library is some megabytes. It owns no record and touches no database.
 */
export class IconService {
	/** Every outline icon by its name. */
	private readonly icons: Map<string, Entry>;

	constructor() {
		// The library's keywords hold a few numbers and nulls among the texts.
		const keywords = z.record(z.string(), z.object({ tags: z.array(z.union([z.string(), z.number(), z.null()])) })).parse(ICONS);
		const outlines = z.record(z.string(), z.array(z.tuple([z.literal("path"), IconDrawing.element]))).parse(OUTLINES);
		this.icons = new Map(
			Object.entries(outlines).map(([name, paths]) => [
				name,
				{
					name,
					drawing: paths.map(([, path]) => path),
					nameWords: name.split("-"),
					keywords: (keywords[name]?.tags ?? []).flatMap((tag) =>
						String(tag ?? "")
							.toLowerCase()
							.split(/[\s-]+/),
					),
				},
			]),
		);
	}

	/** The drawing of the icon `name`; null when the library does not have it. */
	getDrawing(name: string): IconDrawing | null {
		return this.icons.get(name)?.drawing ?? null;
	}

	/**
	 * The icons where each word of `query` starts a word of the name or a keyword, at most 60, what a person looks through
	 * before typing another word: whole words before beginnings, the name before the keywords, then the shorter name. An
	 * empty query gives `COMMON_ICONS`.
	 */
	searchIcons(query: string): Icon[] {
		const words = query
			.toLowerCase()
			.split(/[\s-]+/)
			.filter((word) => word !== "");
		if (words.length === 0) return COMMON_ICONS.flatMap((name) => this.icons.get(name) ?? []).map(toIcon);
		// How far a word is from the icon: 0 a word of the name, 1 a keyword, 2 the start of the first, 3 of the second.
		const distance = (entry: Entry, word: string): number => {
			if (entry.nameWords.includes(word)) return 0;
			if (entry.keywords.includes(word)) return 1;
			if (entry.nameWords.some((part) => part.startsWith(word))) return 2;
			return entry.keywords.some((keyword) => keyword.startsWith(word)) ? 3 : Number.POSITIVE_INFINITY;
		};
		return [...this.icons.values()]
			.map((entry) => ({ entry, score: words.reduce((sum, word) => sum + distance(entry, word), 0) }))
			.filter(({ score }) => score !== Number.POSITIVE_INFINITY)
			.sort((a, b) => a.score - b.score || a.entry.name.length - b.entry.name.length || (a.entry.name < b.entry.name ? -1 : 1))
			.slice(0, 60)
			.map(({ entry }) => toIcon(entry));
	}
}

/** What a client gets of an entry. */
function toIcon({ name, drawing }: Entry): Icon {
	return { name, drawing };
}
