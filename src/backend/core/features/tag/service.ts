import { z } from "zod";
import type { AdminEvent } from "#shared/event.ts";
import {
	type NewTag,
	type NewTagGroup,
	sortByPosition,
	sortTags,
	Tag,
	TagGroup,
	type TagGroupPatch,
	type TagPatch,
} from "#shared/tag.ts";
import type { Core } from "../../core.ts";
import { InvalidOperationError, NotFoundError } from "../../errors.ts";

const COLUMNS = "name, group_name AS groupName, color, position, created_at AS createdAt";
const GROUP_COLUMNS = "name, icon, position, created_at AS createdAt";

/**
 * Owner of the `tags` and `tag_groups` tables and of the names in `task_tags`: a rename of a tag rewrites them. Every write
 * records its event, by the actor given. Reads come from copies of the two tables; see `updateTagsCache`.
 */
export class TagService {
	/** Every tag, in the order of `sortTags`. */
	private tags: Tag[] = [];
	/** Every group, by position, then name. */
	private groups: TagGroup[] = [];

	constructor(private readonly core: Core) {}

	/** Fill the copies of the tags and the groups from their tables. Core calls it after migrations, and a write calls it again once its transaction commits. */
	updateTagsCache(): void {
		this.groups = sortByPosition(
			z
				.array(TagGroup.omit({ drawing: true }))
				.parse(this.core.db.query(`SELECT ${GROUP_COLUMNS} FROM tag_groups`).all())
				.map((group) => ({ ...group, drawing: this.core.services.icon.getDrawing(group.icon) })),
		);
		this.tags = sortTags(z.array(Tag).parse(this.core.db.query(`SELECT ${COLUMNS} FROM tags`).all()), this.groups);
	}

	/** Every tag, in the order of `sortTags`. */
	listTags(): Tag[] {
		return this.tags;
	}

	/** The tag named `name`, exact match, from the copy; an unknown name is a NotFoundError. */
	getTag(name: string): Tag {
		const tag = this.tags.find((tag) => tag.name === name);
		if (tag === undefined) throw new NotFoundError(`No tag "${name}"`);
		return tag;
	}

	/** Add a tag. A name another tag has and an unknown group are an InvalidOperationError. Without a position it goes last. */
	createTag(actor: string, input: NewTag): Tag {
		this.assertNameFree(input.name);
		this.assertGroupKnown(input.groupName);
		const now = new Date().toISOString();
		const tag = {
			name: input.name,
			groupName: input.groupName,
			color: input.color,
			position: input.position ?? Math.max(0, ...this.tags.map((tag) => tag.position)) + 1,
		};
		this.core.db.transaction(() => {
			this.core.db
				.query(
					"INSERT INTO tags (name, group_name, color, position, created_at) VALUES ($name, $groupName, $color, $position, $now)",
				)
				.run({ ...tag, now });
			this.core.services.event.recordEvent({ kind: "tag.created", taskId: null, actor, data: tag, createdAt: now });
		})();
		this.updateTagsCache();
		return this.getTag(input.name);
	}

	/**
	 * Change the given fields; the rest stay. A new name is renamed on every task and draft that carries the old one, in the
	 * same transaction, under the tag's event; their `updatedAt` stays. A name another tag has and an
	 * unknown group are an InvalidOperationError. A patch that changes nothing writes nothing.
	 */
	updateTag(actor: string, name: string, patch: TagPatch): Tag {
		const tag = this.getTag(name);
		const next = { ...tag, ...patch };
		if (next.name !== tag.name) this.assertNameFree(next.name);
		this.assertGroupKnown(next.groupName);
		const data: Extract<AdminEvent, { kind: "tag.updated" }>["data"] = { name: tag.name };
		if (next.name !== tag.name) data.renamedTo = next.name;
		if (next.groupName !== tag.groupName) data.groupName = { from: tag.groupName, to: next.groupName };
		if (next.color !== tag.color) data.color = { from: tag.color, to: next.color };
		if (next.position !== tag.position) data.position = { from: tag.position, to: next.position };
		if (Object.keys(data).length === 1) return tag;
		this.core.db.transaction(() => {
			this.core.db
				.query("UPDATE tags SET name = $next, group_name = $groupName, color = $color, position = $position WHERE name = $name")
				.run({ next: next.name, groupName: next.groupName, color: next.color, position: next.position, name });
			// OR REPLACE: a task that carries the new name too, in grey, keeps one row.
			if (next.name !== tag.name) {
				this.core.db
					.query("UPDATE OR REPLACE task_tags SET name = $to WHERE name = $from")
					.run({ from: tag.name, to: next.name });
				this.core.services.draft.renameTag(tag.name, next.name);
			}
			this.core.services.event.recordEvent({
				kind: "tag.updated",
				taskId: null,
				actor,
				data,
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
				data: { name },
				createdAt: new Date().toISOString(),
			});
		})();
		this.updateTagsCache();
	}

	/** Every group, by position, then name. */
	listTagGroups(): TagGroup[] {
		return this.groups;
	}

	/** The group named `name`, exact match, from the copy; an unknown name is a NotFoundError. */
	getTagGroup(name: string): TagGroup {
		const group = this.groups.find((group) => group.name === name);
		if (group === undefined) throw new NotFoundError(`No tag group "${name}"`);
		return group;
	}

	/** Add a group. A name another group has and an unknown icon are an InvalidOperationError. Without a position it goes last. */
	createTagGroup(actor: string, input: NewTagGroup): TagGroup {
		this.assertGroupNameFree(input.name);
		this.assertIconKnown(input.icon);
		const now = new Date().toISOString();
		const group = {
			name: input.name,
			icon: input.icon,
			position: input.position ?? Math.max(0, ...this.groups.map((group) => group.position)) + 1,
		};
		this.core.db.transaction(() => {
			this.core.db
				.query("INSERT INTO tag_groups (name, icon, position, created_at) VALUES ($name, $icon, $position, $now)")
				.run({ ...group, now });
			this.core.services.event.recordEvent({ kind: "tagGroup.created", taskId: null, actor, data: group, createdAt: now });
		})();
		this.updateTagsCache();
		return this.getTagGroup(input.name);
	}

	/**
	 * Change the given fields; the rest stay. The database applies a new name to the group's tags. A name another group has
	 * and a new icon that is unknown are an InvalidOperationError. A patch that changes nothing writes nothing.
	 */
	updateTagGroup(actor: string, name: string, patch: TagGroupPatch): TagGroup {
		const group = this.getTagGroup(name);
		const next = { ...group, ...patch };
		if (next.name !== group.name) this.assertGroupNameFree(next.name);
		// The icon the group has may be gone from the library: the other fields still change.
		if (next.icon !== group.icon) this.assertIconKnown(next.icon);
		const data: Extract<AdminEvent, { kind: "tagGroup.updated" }>["data"] = { name: group.name };
		if (next.name !== group.name) data.renamedTo = next.name;
		if (next.icon !== group.icon) data.icon = { from: group.icon, to: next.icon };
		if (next.position !== group.position) data.position = { from: group.position, to: next.position };
		if (Object.keys(data).length === 1) return group;
		this.core.db.transaction(() => {
			this.core.db
				.query("UPDATE tag_groups SET name = $next, icon = $icon, position = $position WHERE name = $name")
				.run({ next: next.name, icon: next.icon, position: next.position, name });
			this.core.services.event.recordEvent({
				kind: "tagGroup.updated",
				taskId: null,
				actor,
				data,
				createdAt: new Date().toISOString(),
			});
		})();
		this.updateTagsCache();
		return this.getTagGroup(next.name);
	}

	/** Delete the group; the database leaves its tags with no group. */
	deleteTagGroup(actor: string, name: string): void {
		this.getTagGroup(name);
		this.core.db.transaction(() => {
			this.core.db.query("DELETE FROM tag_groups WHERE name = $name").run({ name });
			this.core.services.event.recordEvent({
				kind: "tagGroup.deleted",
				taskId: null,
				actor,
				data: { name },
				createdAt: new Date().toISOString(),
			});
		})();
		this.updateTagsCache();
	}

	/** A tag's name is unique among the tags, exact match. */
	private assertNameFree(name: string): void {
		if (this.tags.some((tag) => tag.name === name)) throw new InvalidOperationError(`A tag "${name}" already exists`);
	}

	/** A group's name is unique among the groups, exact match. */
	private assertGroupNameFree(name: string): void {
		if (this.groups.some((group) => group.name === name)) {
			throw new InvalidOperationError(`A tag group "${name}" already exists`);
		}
	}

	/** The icon a group gets must be in the library. */
	private assertIconKnown(name: string): void {
		if (this.core.services.icon.getDrawing(name) === null) throw new InvalidOperationError(`No icon "${name}"`);
	}

	/** The group a tag gets must exist; null is no group. */
	private assertGroupKnown(name: string | null): void {
		if (name !== null && !this.groups.some((group) => group.name === name)) {
			throw new InvalidOperationError(`No tag group "${name}"`);
		}
	}
}
