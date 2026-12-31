import { z } from "zod";
import type { AdminEvent } from "#shared/models/event.ts";
import {
	type NewTag,
	type NewTagGroup,
	Tag,
	TagGroup,
	type TagGroupOrder,
	type TagGroupPatch,
	type TagOrder,
	type TagPatch,
} from "#shared/models/tag.ts";
import type { Core } from "../../core.ts";
import { AppError } from "../../errors.ts";

const COLUMNS = "name, group_name AS groupName, color, position, created_at AS createdAt";
const GROUP_COLUMNS = "name, icon, position, created_at AS createdAt, one_per_task AS onePerTask, clear_on_close AS clearOnClose";

/** A boolean column, 0 or 1, as the boolean of the API. */
const Flag = z.literal([0, 1]).transform((flag) => flag === 1);

/** Groups, or tags of one group, by position, then name. */
function sortByPosition<T extends { name: string; position: number }>(items: T[]): T[] {
	return [...items].sort((a, b) => a.position - b.position || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/**
 * Owner of the `tags` and `tag_groups` tables. Every write but a change of order records its event, by the actor given.
 * Writes `task_tags` of the task service too: a rename of a tag changes its name on every task in one update, which is no
 * change of a task.
 */
export class TagService {
	constructor(private readonly core: Core) {}

	/**
	 * Every tag: by group, in the order of `listTagGroups`, then by position and name, the tags with no group last. Every
	 * list of tags and the badges on a task follow this order.
	 */
	listTags(): Tag[] {
		const tags = z.array(Tag).parse(this.core.db.query(`SELECT ${COLUMNS} FROM tags`).all());
		return [...this.listTagGroups().map((group) => group.name), null].flatMap((groupName) =>
			sortByPosition(tags.filter((tag) => tag.groupName === groupName)),
		);
	}

	/** The tag named `name`, exact match; an unknown name is a `not_found`. */
	getTag(name: string): Tag {
		const tag = this.listTags().find((tag) => tag.name === name);
		if (tag === undefined) throw new AppError("not_found", `No tag "${name}"`);
		return tag;
	}

	/** The group of the tag named `name`; undefined for a tag with no group and for a name the tag list lacks. */
	findGroupOfTag(name: string): TagGroup | undefined {
		const groupName = this.listTags().find((tag) => tag.name === name)?.groupName;
		return this.listTagGroups().find((group) => group.name === groupName);
	}

	/** Add a tag, last in its group. A name another tag has and an unknown group are an `invalid_request`. */
	createTag(actor: string, input: NewTag): Tag {
		this.assertNameFree(input.name);
		this.assertGroupKnown(input.groupName);
		const now = new Date().toISOString();
		this.core.db.transaction(() => {
			this.core.db
				.query(
					"INSERT INTO tags (name, group_name, color, position, created_at) VALUES ($name, $groupName, $color, $position, $now)",
				)
				.run({ ...input, position: this.lastPosition(input.groupName) + 1, now });
			this.core.services.event.recordEvent({ kind: "tag.created", taskId: null, actor, data: input, createdAt: now });
		})();
		return this.getTag(input.name);
	}

	/**
	 * Change the given fields; the rest stay. A new name is renamed on every task and draft that carries the old one, in the
	 * same transaction, under the tag's event; their `updatedAt` stays. A tag given another group goes last in it. A name
	 * another tag has and an unknown group are an `invalid_request`. A patch that changes nothing writes nothing.
	 */
	updateTag(actor: string, name: string, patch: TagPatch): Tag {
		const tag = this.getTag(name);
		const next = { ...tag, ...patch };
		if (next.groupName !== tag.groupName) next.position = this.lastPosition(next.groupName) + 1;
		if (next.name !== tag.name) this.assertNameFree(next.name);
		this.assertGroupKnown(next.groupName);
		const data: Extract<AdminEvent, { kind: "tag.updated" }>["data"] = { name: tag.name };
		if (next.name !== tag.name) data.renamedTo = next.name;
		if (next.groupName !== tag.groupName) data.groupName = { from: tag.groupName, to: next.groupName };
		if (next.color !== tag.color) data.color = { from: tag.color, to: next.color };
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
		return this.getTag(next.name);
	}

	/**
	 * Put the tags named first in the group, in the order given, a tag of another group moving into it; the group's other
	 * tags follow in their order. Each tag that changes its group gets its `tag.updated` event; the order writes none.
	 * An unknown group, an unknown name, and a name given twice are an `invalid_request`.
	 */
	orderTags(actor: string, { groupName, names }: TagOrder): Tag[] {
		this.assertGroupKnown(groupName);
		this.assertNamesOnce(names);
		const tags = this.listTags();
		const named = names.map((name) => {
			const tag = tags.find((tag) => tag.name === name);
			if (tag === undefined) throw new AppError("invalid_request", `No tag "${name}"`);
			return tag;
		});
		const now = new Date().toISOString();
		this.core.db.transaction(() => {
			const update = this.core.db.query("UPDATE tags SET group_name = $groupName, position = $position WHERE name = $name");
			const rest = tags.filter((tag) => tag.groupName === groupName && !names.includes(tag.name));
			for (const [index, tag] of [...named, ...rest].entries()) {
				update.run({ groupName, position: index + 1, name: tag.name });
				if (tag.groupName === groupName) continue;
				this.core.services.event.recordEvent({
					kind: "tag.updated",
					taskId: null,
					actor,
					data: { name: tag.name, groupName: { from: tag.groupName, to: groupName } },
					createdAt: now,
				});
			}
		})();
		return this.listTags();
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
	}

	/** Every group, by position, then name. */
	listTagGroups(): TagGroup[] {
		return sortByPosition(
			z
				.array(TagGroup.omit({ drawing: true }).extend({ onePerTask: Flag, clearOnClose: Flag }))
				.parse(this.core.db.query(`SELECT ${GROUP_COLUMNS} FROM tag_groups`).all())
				.map((group) => ({ ...group, drawing: this.core.services.icon.getDrawing(group.icon) })),
		);
	}

	/** The group named `name`, exact match; an unknown name is a `not_found`. */
	getTagGroup(name: string): TagGroup {
		const group = this.listTagGroups().find((group) => group.name === name);
		if (group === undefined) throw new AppError("not_found", `No tag group "${name}"`);
		return group;
	}

	/** Add a group, after the others. A name another group has and an unknown icon are an `invalid_request`. */
	createTagGroup(actor: string, input: NewTagGroup): TagGroup {
		this.assertGroupNameFree(input.name);
		this.assertIconKnown(input.icon);
		const now = new Date().toISOString();
		this.core.db.transaction(() => {
			this.core.db
				.query(
					`INSERT INTO tag_groups (name, icon, position, created_at, one_per_task, clear_on_close)
					VALUES ($name, $icon, $position, $now, $onePerTask, $clearOnClose)`,
				)
				.run({
					name: input.name,
					icon: input.icon,
					position: Math.max(0, ...this.listTagGroups().map((group) => group.position)) + 1,
					now,
					onePerTask: input.onePerTask ? 1 : 0,
					clearOnClose: input.clearOnClose ? 1 : 0,
				});
			this.core.services.event.recordEvent({ kind: "tagGroup.created", taskId: null, actor, data: input, createdAt: now });
		})();
		return this.getTagGroup(input.name);
	}

	/**
	 * Change the given fields; the rest stay. The database applies a new name to the group's tags. A changed rule changes
	 * no task. A name another group has and a new icon that is unknown are an `invalid_request`. A patch that changes
	 * nothing writes nothing.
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
		if (next.onePerTask !== group.onePerTask) data.onePerTask = { from: group.onePerTask, to: next.onePerTask };
		if (next.clearOnClose !== group.clearOnClose) data.clearOnClose = { from: group.clearOnClose, to: next.clearOnClose };
		if (Object.keys(data).length === 1) return group;
		this.core.db.transaction(() => {
			this.core.db
				.query(
					`UPDATE tag_groups SET name = $next, icon = $icon, one_per_task = $onePerTask, clear_on_close = $clearOnClose
					WHERE name = $name`,
				)
				.run({
					next: next.name,
					icon: next.icon,
					onePerTask: next.onePerTask ? 1 : 0,
					clearOnClose: next.clearOnClose ? 1 : 0,
					name,
				});
			this.core.services.event.recordEvent({
				kind: "tagGroup.updated",
				taskId: null,
				actor,
				data,
				createdAt: new Date().toISOString(),
			});
		})();
		return this.getTagGroup(next.name);
	}

	/**
	 * Put the groups named first, in the order given; the other groups follow in their order. Writes no event. An unknown
	 * name and a name given twice are an `invalid_request`.
	 */
	orderTagGroups({ names }: TagGroupOrder): TagGroup[] {
		this.assertNamesOnce(names);
		const known = this.listTagGroups().map((group) => group.name);
		for (const name of names) {
			if (!known.includes(name)) throw new AppError("invalid_request", `No tag group "${name}"`);
		}
		this.core.db.transaction(() => {
			const update = this.core.db.query("UPDATE tag_groups SET position = $position WHERE name = $name");
			const rest = known.filter((name) => !names.includes(name));
			for (const [index, name] of [...names, ...rest].entries()) update.run({ position: index + 1, name });
		})();
		return this.listTagGroups();
	}

	/** Delete the group; its tags go after the tags with no group, in their order, and the database clears their group. */
	deleteTagGroup(actor: string, name: string): void {
		this.getTagGroup(name);
		this.core.db.transaction(() => {
			const update = this.core.db.query("UPDATE tags SET position = $position WHERE name = $name");
			const last = this.lastPosition(null);
			const tags = this.listTags().filter((tag) => tag.groupName === name);
			for (const [index, tag] of tags.entries()) {
				update.run({ position: last + index + 1, name: tag.name });
			}
			this.core.db.query("DELETE FROM tag_groups WHERE name = $name").run({ name });
			this.core.services.event.recordEvent({
				kind: "tagGroup.deleted",
				taskId: null,
				actor,
				data: { name },
				createdAt: new Date().toISOString(),
			});
		})();
	}

	/** The highest position among the tags of the group, or of those with no group; 0 when it has none. */
	private lastPosition(groupName: string | null): number {
		return Math.max(
			0,
			...this.listTags()
				.filter((tag) => tag.groupName === groupName)
				.map((tag) => tag.position),
		);
	}

	/** An order names each tag or group once. */
	private assertNamesOnce(names: string[]): void {
		if (new Set(names).size !== names.length) throw new AppError("invalid_request", "A name is given twice");
	}

	/** A tag's name is unique among the tags, exact match. */
	private assertNameFree(name: string): void {
		if (this.listTags().some((tag) => tag.name === name)) throw new AppError("invalid_request", `A tag "${name}" already exists`);
	}

	/** A group's name is unique among the groups, exact match. */
	private assertGroupNameFree(name: string): void {
		if (this.listTagGroups().some((group) => group.name === name)) {
			throw new AppError("invalid_request", `A tag group "${name}" already exists`);
		}
	}

	/** The icon a group gets must be in the library. */
	private assertIconKnown(name: string): void {
		if (this.core.services.icon.getDrawing(name) === null) throw new AppError("invalid_request", `No icon "${name}"`);
	}

	/** The group a tag gets must exist; null is no group. */
	private assertGroupKnown(name: string | null): void {
		if (name !== null && !this.listTagGroups().some((group) => group.name === name)) {
			throw new AppError("invalid_request", `No tag group "${name}"`);
		}
	}
}
