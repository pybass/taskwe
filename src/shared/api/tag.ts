import { z } from "zod";
import { stored } from "#shared/base.ts";
import {
	Icon,
	IconQuery,
	NewTag,
	NewTagGroup,
	Tag,
	TagGroup,
	TagGroupName,
	TagGroupOrder,
	TagGroupPatch,
	TagName,
	TagOrder,
	TagPatch,
} from "#shared/models/tag.ts";
import { operations } from "#shared/operation.ts";

const tagParams = { name: stored(TagName) };
const groupParams = { name: stored(TagGroupName) };

/** The tags, their groups, and the icons a group may have. */
export const tagApi = operations({
	listTags: { method: "GET", path: "/api/tags", answer: z.array(Tag) },
	createTag: { method: "POST", path: "/api/tags", body: NewTag, answer: Tag },
	updateTag: { method: "PATCH", path: "/api/tags/:name", params: tagParams, body: TagPatch, answer: Tag },
	deleteTag: { method: "DELETE", path: "/api/tags/:name", params: tagParams },
	// Not under `/api/tags/`: a tag may be named `order`.
	orderTags: { method: "PUT", path: "/api/tag-order", body: TagOrder, answer: z.array(Tag) },
	listTagGroups: { method: "GET", path: "/api/tag-groups", answer: z.array(TagGroup) },
	createTagGroup: { method: "POST", path: "/api/tag-groups", body: NewTagGroup, answer: TagGroup },
	updateTagGroup: { method: "PATCH", path: "/api/tag-groups/:name", params: groupParams, body: TagGroupPatch, answer: TagGroup },
	deleteTagGroup: { method: "DELETE", path: "/api/tag-groups/:name", params: groupParams },
	orderTagGroups: { method: "PUT", path: "/api/tag-group-order", body: TagGroupOrder, answer: z.array(TagGroup) },
	searchIcons: { method: "GET", path: "/api/icons", query: IconQuery, answer: z.array(Icon) },
});
