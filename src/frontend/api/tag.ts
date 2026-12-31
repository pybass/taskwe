// The tags, their groups, and the icons for the groups.
import { queryOptions, useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import type { NewTag, NewTagGroup, Tag, TagGroup, TagGroupOrder, TagGroupPatch, TagOrder, TagPatch } from "#shared/models/tag.ts";
import { call } from "@/lib/httpClient.ts";
import { queryClient } from "@/lib/queryClient.ts";
import { listDrafts } from "./draft.ts";
import { invalidateTaskQueries } from "./task.ts";

/** The tag list in its order; every page shows badges, so the auth loader caches it. */
export function listTags() {
	return queryOptions({
		queryKey: ["tags"],
		queryFn: () => call(ops.tag.listTags),
	});
}

/** The groups of tags in their order; a tag shows its group's icon on every page, so the auth loader caches them. */
export function listTagGroups() {
	return queryOptions({
		queryKey: ["tag-groups"],
		queryFn: () => call(ops.tag.listTagGroups),
	});
}

/**
 * The icons for a group of tags that match the words `q`, or the common ones when it is empty; admin only. Dropped once
 * unused, so the persisted copy does not fill with drawings.
 */
export function searchIcons(q: string) {
	return queryOptions({
		queryKey: ["icons", q],
		queryFn: () => call(ops.tag.searchIcons, { query: { q } }),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 0,
	});
}

/**
 * The tag list, in the order every list of tags and the badges on a task follow. The auth layout loads it, so any page
 * under it reads it without a request.
 */
export function useTags(): Tag[] {
	return useSuspenseQuery(listTags()).data;
}

/** The groups of tags, in their order; loaded by the auth layout too. */
export function useTagGroups(): TagGroup[] {
	return useSuspenseQuery(listTagGroups()).data;
}

// Tag writes are admin only. A write changes what the tasks show and a rename their names, so every tag write
// but a change of order invalidates the tags and the tasks; a rename reaches the drafts too.

/** Adds a tag to the list; a name another tag has is refused. */
export function useCreateTag() {
	return useMutation({
		mutationFn: (input: NewTag) => call(ops.tag.createTag, { body: input }),
		onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ["tags"] }), invalidateTaskQueries()]),
	});
}

/** Renames, recolors, or moves to another group the tag `name`; a new name is renamed on every task and draft that carries the old one. */
export function useUpdateTag(name: string) {
	return useMutation({
		mutationFn: (patch: TagPatch) => call(ops.tag.updateTag, { params: { name }, body: patch }),
		onSuccess: () =>
			Promise.all([
				queryClient.invalidateQueries({ queryKey: ["tags"] }),
				queryClient.invalidateQueries({ queryKey: listDrafts().queryKey }),
				invalidateTaskQueries(),
			]),
	});
}

/** Takes the tag of the name given off the list; the tasks keep its name, shown in grey. */
export function useDeleteTag() {
	return useMutation({
		mutationFn: (name: string) => call(ops.tag.deleteTag, { params: { name } }),
		onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ["tags"] }), invalidateTaskQueries()]),
	});
}

/**
 * Puts the tags named first in a group, in the order given, a tag of another group moving into it. No task changes: a
 * page orders the tags of a task by the tag list.
 */
export function useOrderTags() {
	return useMutation({
		mutationFn: (order: TagOrder) => call(ops.tag.orderTags, { body: order }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tags"] }),
	});
}

/** After a write of a group, admin only: the groups, and the tags, whose groups and order it changes. No task names a group. */
function invalidateTagGroupQueries(): Promise<unknown> {
	return Promise.all([
		queryClient.invalidateQueries({ queryKey: ["tag-groups"] }),
		queryClient.invalidateQueries({ queryKey: ["tags"] }),
	]);
}

/** Adds a group with no tags in it; a name another group has is refused. */
export function useCreateTagGroup() {
	return useMutation({
		mutationFn: (input: NewTagGroup) => call(ops.tag.createTagGroup, { body: input }),
		onSuccess: () => invalidateTagGroupQueries(),
	});
}

/** Puts the groups named first, in the order given. */
export function useOrderTagGroups() {
	return useMutation({
		mutationFn: (order: TagGroupOrder) => call(ops.tag.orderTagGroups, { body: order }),
		onSuccess: () => invalidateTagGroupQueries(),
	});
}

/** Renames the group `name`, or gives it another icon; its tags stay in it. */
export function useUpdateTagGroup(name: string) {
	return useMutation({
		mutationFn: (patch: TagGroupPatch) => call(ops.tag.updateTagGroup, { params: { name }, body: patch }),
		onSuccess: () => invalidateTagGroupQueries(),
	});
}

/** Deletes the group of the name given; its tags stay, with no group. */
export function useDeleteTagGroup() {
	return useMutation({
		mutationFn: (name: string) => call(ops.tag.deleteTagGroup, { params: { name } }),
		onSuccess: () => invalidateTagGroupQueries(),
	});
}
