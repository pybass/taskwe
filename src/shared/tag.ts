// Reference file: a tag, the bodies that create and change tags, and the order both sides show.

import { z } from "zod";
import { Timestamp } from "#shared/base.ts";

/** `#rrggbb`, lowercase hex. */
const TagColor = z.string().regex(/^#[0-9a-f]{6}$/);

export const TagName = z
	.string()
	.trim()
	.min(1)
	.max(32)
	// A URL drops `.` and `..` as path segments, even encoded, so the tag's path could not reach such a name.
	.refine((name) => name !== "." && name !== "..", "`.` and `..` cannot name a tag");

/**
 * A named tag, like a GitHub issue label. Tags are the whole organization of the tasks: an area of life (`music`,
 * `health`) and a kind of action (`buy`) are both tags, and a task list is filtered by them. One global list for every
 * user: every user sees every tag name, even when its tasks are hidden from them. Only an admin creates, renames,
 * recolors, reorders, and deletes tags; an editor of a task puts them on it. A new database has none. Every write of a
 * tag records an event, see `AdminEvent`.
 * - Color is for the few tags that ask for attention or mark a state, such as `urgent`: such a tag shows in that
 *   color. Most tags, the areas and kinds, have none and show in grey, so the colored ones stand out.
 * - A task carries its tags as names. The list constrains what an editor adds, not what a task holds: a deleted tag
 *   leaves its name on the tasks, shown in grey after the known ones; a task keeps or drops such a name but never adds
 *   one, and a tag of that name created later gives it a color and a place again.
 * - Renaming a tag renames it on every task that carries it, in the same write, under the tag's own event: the tasks
 *   get no event, and their `updatedAt` does not move.
 * There is no priority field: tags such as `urgent` or `low`, put first, do that.
 */
export const Tag = z.object({
	// The key, unique, exact match. Any text but `.` and `..`, spaces and `/` included: a path that names a tag encodes it.
	name: TagName,
	// `null`: a plain tag, no color.
	color: TagColor.nullable(),
	// The place in every list and on every task: smaller first, ties by name. Any integer; typed by the admin.
	position: z.int(),
	createdAt: Timestamp,
});
export type Tag = z.infer<typeof Tag>;

/** The create body, admin only. A name another tag has is rejected. Without `position` the tag goes last: the highest position plus one. */
export const NewTag = z.object({ name: TagName, color: TagColor.nullable(), position: z.int().optional() });
export type NewTag = z.infer<typeof NewTag>;

/** Only the given fields change, admin only. A new name is applied to the tasks too, and is checked as in `NewTag`. */
export const TagPatch = z.object({
	name: TagName.optional(),
	color: TagColor.nullable().optional(),
	position: z.int().optional(),
});
export type TagPatch = z.infer<typeof TagPatch>;

/**
 * The tags by position, then name: the order every list of tags and the badges on a task follow. The names a task
 * carries that the list does not have come after it, sorted.
 */
export function sortTags(tags: Tag[]): Tag[] {
	return [...tags].sort((a, b) => a.position - b.position || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
