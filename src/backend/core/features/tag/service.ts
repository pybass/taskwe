import { z } from "zod";
import { type NewTag, sortTags, Tag, type TagPatch } from "#shared/tag.ts";
import type { Core } from "../../core.ts";
import { InvalidOperationError, NotFoundError } from "../../errors.ts";

const COLUMNS = "id, name, color, position, created_at AS createdAt";

/**
 * Owner of the `tags` table and of the names in `task_tags`: a rename rewrites them. Reads come from `tags`, a copy of
 * the table; see `updateTagsCache`.
 */
export class TagService {
	/** Every tag, by position, then name. */
	private tags: Tag[] = [];

	constructor(private readonly core: Core) {}

	/** Fill the copy from the table. Core calls it after migrations, and a write calls it again once its transaction commits. */
	updateTagsCache(): void {
		this.tags = sortTags(z.array(Tag).parse(this.core.db.query(`SELECT ${COLUMNS} FROM tags`).all()));
	}

	/** Every tag, by position, then name. */
	listTags(): Tag[] {
		return this.tags;
	}

	/** The tag by id, from the copy; an unknown id is a NotFoundError. */
	getTag(tagId: number): Tag {
		const tag = this.tags.find((tag) => tag.id === tagId);
		if (tag === undefined) throw new NotFoundError(`No tag ${tagId}`);
		return tag;
	}

	/** Add a tag. A name another tag has is an InvalidOperationError. Without a position it goes last. */
	createTag(input: NewTag): Tag {
		this.assertNameFree(input.name);
		const { lastInsertRowid } = this.core.db
			.query("INSERT INTO tags (name, color, position, created_at) VALUES ($name, $color, $position, $now)")
			.run({
				name: input.name,
				color: input.color,
				position: input.position ?? Math.max(0, ...this.tags.map((tag) => tag.position)) + 1,
				now: new Date().toISOString(),
			});
		this.updateTagsCache();
		return this.getTag(Number(lastInsertRowid));
	}

	/**
	 * Change the given fields; the rest stay. A new name is renamed on every task that carries the old one, in the same
	 * transaction; their `updatedAt` stays, no event. A name another tag has is an InvalidOperationError.
	 */
	updateTag(tagId: number, patch: TagPatch): Tag {
		const tag = this.getTag(tagId);
		const next = { ...tag, ...patch };
		if (next.name !== tag.name) this.assertNameFree(next.name);
		this.core.db.transaction(() => {
			this.core.db
				.query("UPDATE tags SET name = $name, color = $color, position = $position WHERE id = $tagId")
				.run({ name: next.name, color: next.color, position: next.position, tagId });
			// OR REPLACE: a task that carries the new name too, in grey, keeps one row.
			if (next.name !== tag.name) {
				this.core.db
					.query("UPDATE OR REPLACE task_tags SET name = $to WHERE name = $from")
					.run({ from: tag.name, to: next.name });
			}
		})();
		this.updateTagsCache();
		return this.getTag(tagId);
	}

	/** Delete the tag; the tasks keep its name, shown in grey from now on. */
	deleteTag(tagId: number): void {
		this.getTag(tagId);
		this.core.db.query("DELETE FROM tags WHERE id = $tagId").run({ tagId });
		this.updateTagsCache();
	}

	/** A name is unique, exact match. */
	private assertNameFree(name: string): void {
		if (this.tags.some((tag) => tag.name === name)) throw new InvalidOperationError(`A tag "${name}" already exists`);
	}
}
