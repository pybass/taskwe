// Reference file: a tag and a group of tags, the bodies that create and change them, and the order both sides show.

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
	.refine((name) => name !== "." && name !== "..", "`.` and `..` cannot be a name");

/** A group's key: the rules of a tag's name. A group and a tag may have the same name. */
export const TagGroupName = TagName;

/** The name of an outline icon in Tabler Icons, such as `shopping-cart`. Whether the library has it is checked by core. */
export const IconName = z
	.string()
	.max(64)
	.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

/** The paths of an icon, each with its SVG attributes, drawn in a 24 by 24 box with the stroke in the text color. */
export const IconDrawing = z.array(
	z.object({
		d: z.string(),
		fill: z.string().optional(),
		stroke: z.string().optional(),
		opacity: z.string().optional(),
	}),
);
export type IconDrawing = z.infer<typeof IconDrawing>;

/** An icon a group may have, as a search gives it. */
export const Icon = z.object({ name: IconName, drawing: IconDrawing });
export type Icon = z.infer<typeof Icon>;

/** A search for an icon, admin only: English words, each the start of a word in the icon's name or keywords. Empty: `COMMON_ICONS`. */
export const IconQuery = z.object({ q: z.string().trim().max(100).default("") });
export type IconQuery = z.infer<typeof IconQuery>;

/**
 * The icons offered before a search. A new group starts with the first one that no group has. The plain tag icon is not
 * here: it marks a tag with no group.
 */
export const COMMON_ICONS: readonly string[] = [
	"flame",
	"bolt",
	"clock",
	"calendar",
	"flag",
	"star",
	"heart",
	"home",
	"users",
	"briefcase",
	"shopping-cart",
	"cash",
	"car",
	"plane",
	"map-pin",
	"book",
	"school",
	"music",
	"palette",
	"ball-football",
	"stethoscope",
	"pill",
	"paw",
	"leaf",
	"tool",
	"bulb",
	"code",
	"server",
];

/**
 * A group of tags of one kind, such as how soon to act or the areas of life. It sets how its tags look, their icon and
 * their place in every list, and two optional rules for them on a task, `onePerTask` and `clearOnClose`. One list for every user,
 * and every user may read it: the window that picks tags shows them under the names of their groups. Only an admin
 * creates, changes, and deletes groups. A new database has none. Every write of a group but a change of their order
 * records an event, see `AdminEvent`.
 * - A rename keeps the tags in the group. A delete leaves them with no group. Either way they get no event of their own.
 * - A rule acts only in a write of a task, `Api.createTask` and `Api.updateTask`, and in the check of a draft. Turning
 *   one on, or moving a tag into the group, changes no task: a task that breaks the rule stays so until a write adds a tag of the group to it or closes it.
 */
export const TagGroup = z.object({
	// The key, unique among the groups, exact match.
	name: TagGroupName,
	// Two groups may have the same icon.
	icon: IconName,
	// The icon's drawing, from the library of the running build; null when the library no longer has the icon, and the
	// tags then show the plain tag icon.
	drawing: IconDrawing.nullable(),
	// The place among the groups: smaller first, ties by name. Set by `TagGroupOrder`, never typed.
	position: z.int(),
	// A task holds at most one tag of the group. A tag of the group added to a task takes the group's other tags off it
	// in the same write, so of two users' picks the last one stays. A new task, a draft, or a patch that names two tags
	// of the group is rejected: nothing says which one to keep.
	onePerTask: z.boolean(),
	// Closing a task takes the group's tags off it in the same write, one that write adds included. A done of a
	// repeating task closes nothing, so it keeps them, and a tag added to a closed task stays.
	clearOnClose: z.boolean(),
	createdAt: Timestamp,
});
export type TagGroup = z.infer<typeof TagGroup>;

/** The create body, admin only. A name another group has and an icon the library lacks are rejected. The group goes last. */
export const NewTagGroup = TagGroup.pick({ name: true, icon: true, onePerTask: true, clearOnClose: true });
export type NewTagGroup = z.infer<typeof NewTagGroup>;

/**
 * Only the given fields change, admin only. A new name is applied to the group's tags too. A new name and a new icon are
 * checked as in `NewTagGroup`. A changed rule changes no task.
 */
export const TagGroupPatch = NewTagGroup.partial();
export type TagGroupPatch = z.infer<typeof TagGroupPatch>;

/**
 * The order of the groups, admin only: the names as the admin dragged them. The groups named come first, in this order;
 * a group not named, such as one another admin added meanwhile, follows, in its old order. An unknown name and a name
 * given twice are rejected. Writes no event: see `Event`.
 */
export const TagGroupOrder = z.object({ names: z.array(TagGroupName) });
export type TagGroupOrder = z.infer<typeof TagGroupOrder>;

/**
 * A named tag, like a GitHub issue label. Tags are the whole organization of the tasks: an area of life (`music`,
 * `health`) and a kind of action (`buy`) are both tags, and a task list is filtered by them. One global list for every
 * user: every user sees every tag name, even when its tasks are hidden from them. Only an admin creates, renames,
 * recolors, reorders, and deletes tags; an editor of a task puts them on it. A new database has none. Every write of a
 * tag but a change of their order records an event, see `AdminEvent`.
 * - Color is for the few tags that ask for attention or mark a state, such as `urgent`: such a tag shows in that
 *   color. Most tags, the areas and kinds, have none and show in grey, so the colored ones stand out.
 * - A task carries its tags as names. The list constrains what an editor adds, not what a task holds: a deleted tag
 *   leaves its name on the tasks, shown in grey after the known ones; a task keeps or drops such a name but never adds
 *   one, and a tag of that name created later gives it a color and a place again.
 * - Renaming a tag renames it on every task and every user's draft that carries it, in the same write, under the tag's
 *   own event: the tasks get no event, and no `updatedAt` moves.
 * - A tag is in one group, `TagGroup`, or in none. The group gives it an icon and a place, and may set a rule for it
 *   on a task.
 * There is no priority field: tags such as `urgent` or `low`, in a group put first, do that.
 */
export const Tag = z.object({
	// The key, unique, exact match. Any text but `.` and `..`, spaces and `/` included: a path that names a tag encodes it.
	name: TagName,
	// `null`: no group; the tag has the plain tag icon and comes after the tags of every group.
	groupName: TagGroupName.nullable(),
	// `null`: a plain tag, no color.
	color: TagColor.nullable(),
	// The place among the tags of its group, or among those with no group: smaller first, ties by name. Set by
	// `TagOrder`, never typed.
	position: z.int(),
	createdAt: Timestamp,
});
export type Tag = z.infer<typeof Tag>;

/** The create body, admin only. A name another tag has and an unknown group are rejected. The tag goes last in its group. */
export const NewTag = z.object({ name: TagName, groupName: TagGroupName.nullable(), color: TagColor.nullable() });
export type NewTag = z.infer<typeof NewTag>;

/**
 * Only the given fields change, admin only. A new name is applied to the tasks and the drafts too. A new name and a new group
 * are checked as in `NewTag`. A tag moved to another group goes last in it.
 */
export const TagPatch = NewTag.partial();
export type TagPatch = z.infer<typeof TagPatch>;

/**
 * The order of the tags of one group, or of the tags with no group when `groupName` is null, admin only: the names as
 * the admin dragged them. The tags named come first in the group, in this order; a tag of the group not named, such as
 * one another admin added meanwhile, follows, in its old order. A tag named that is in another group moves into this
 * one, and that move writes its `tag.updated` event; the order writes none: see `Event`. An unknown group, an unknown
 * name, and a name given twice are rejected.
 */
export const TagOrder = z.object({ groupName: TagGroupName.nullable(), names: z.array(TagName) });
export type TagOrder = z.infer<typeof TagOrder>;

/** Groups, or tags of one group, by position, then name. */
export function sortByPosition<T extends { name: string; position: number }>(items: T[]): T[] {
	return [...items].sort((a, b) => a.position - b.position || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/**
 * The tags by their group, in the order of `sortByPosition`, then by position and name within it, and the tags with no
 * group last: the order every list of tags and the badges on a task follow. The names a task carries that the list does
 * not have come after it, sorted. `groups` is every group, in any order.
 */
export function sortTags(tags: Tag[], groups: TagGroup[]): Tag[] {
	return [...sortByPosition(groups).map((group) => group.name), null].flatMap((groupName) =>
		sortByPosition(tags.filter((tag) => tag.groupName === groupName)),
	);
}
