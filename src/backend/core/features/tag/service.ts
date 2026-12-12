import { z } from "zod";
import type { AdminEvent } from "#shared/event.ts";
import { type NewTag, sortTags, Tag, type TagPatch } from "#shared/tag.ts";
import type { Core } from "../../core.ts";
import { InvalidOperationError, NotFoundError } from "../../errors.ts";

const COLUMNS = "name, color, position, created_at AS createdAt";

/**
 * Owner of the `tags` table and of the names in `task_tags`: a rename rewrites them. Every write records its event, by
 * the actor given. Reads come from `tags`, a copy of the table; see `updateTagsCache`.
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

	/** The tag named `name`, exact match, from the copy; an unknown name is a NotFoundError. */
	getTag(name: string): Tag {
		const tag = this.tags.find((tag) => tag.name === name);
		if (tag === undefined) throw new NotFoundError(`No tag "${name}"`);
		return tag;
	}

	/** Add a tag. A name another tag has is an InvalidOperationError. Without a position it goes last. */
	createTag(actor: string, input: NewTag): Tag {
		this.assertNameFree(input.name);
		const now = new Date().toISOString();
		const tag = {
			name: input.name,
			color: input.color,
			position: input.position ?? Math.max(0, ...this.tags.map((tag) => tag.position)) + 1,
		};
		this.core.db.transaction(() => {
			this.core.db
				.query("INSERT INTO tags (name, color, position, created_at) VALUES ($name, $color, $position, $now)")
				.run({ ...tag, now });
			this.core.services.event.recordEvent({ kind: "tag.created", taskId: null, actor, changes: tag, createdAt: now });
		})();
		this.updateTagsCache();
		return this.getTag(input.name);
	}

	/**
	 * Change the given fields; the rest stay. A new name is renamed on every task that carries the old one, in the same
	 * transaction, under the tag's event; the tasks' `updatedAt` stays. A name another tag has is an
	 * InvalidOperationError. A patch that changes nothing writes nothing.
	 */
	updateTag(actor: string, name: string, patch: TagPatch): Tag {
		const tag = this.getTag(name);
		const next = { ...tag, ...patch };
		if (next.name !== tag.name) this.assertNameFree(next.name);
		const changes: Extract<AdminEvent, { kind: "tag.updated" }>["changes"] = { tag: tag.name };
		if (next.name !== tag.name) changes.name = { from: tag.name, to: next.name };
		if (next.color !== tag.color) changes.color = { from: tag.color, to: next.color };
		if (next.position !== tag.position) changes.position = { from: tag.position, to: next.position };
		if (Object.keys(changes).length === 1) return tag;
		this.core.db.transaction(() => {
			this.core.db
				.query("UPDATE tags SET name = $next, color = $color, position = $position WHERE name = $name")
				.run({ next: next.name, color: next.color, position: next.position, name });
			// OR REPLACE: a task that carries the new name too, in grey, keeps one row.
			if (next.name !== tag.name) {
				this.core.db.query("UPDATE OR REPLACE task_tags SET tag = $to WHERE tag = $from").run({ from: tag.name, to: next.name });
			}
			this.core.services.event.recordEvent({
				kind: "tag.updated",
				taskId: null,
				actor,
				changes,
				createdAt: new Date().toISOString(),
			});
		})();
		this.updateTagsCache();
		return this.getTag(next.name);
	}

	/** Delete the tag; the tasks keep its name, shown in grey from now on. */
	deleteTag(actor: string, name: string): void {
		this.getTag(name);
		this.core.db.transaction(() => {
			this.core.db.query("DELETE FROM tags WHERE name = $name").run({ name });
			this.core.services.event.recordEvent({
				kind: "tag.deleted",
				taskId: null,
				actor,
				changes: { tag: name },
				createdAt: new Date().toISOString(),
			});
		})();
		this.updateTagsCache();
	}

	/** A name is unique, exact match. */
	private assertNameFree(name: string): void {
		if (this.tags.some((tag) => tag.name === name)) throw new InvalidOperationError(`A tag "${name}" already exists`);
	}
}
