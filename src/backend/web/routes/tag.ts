import { ops } from "#shared/api/index.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { serve } from "../http.ts";

/** The routes of the tags, their groups, and the icons. */
export function createTagRoutes(gate: AccessGate) {
	return serve(ops.tag, {
		listTags: (token) => gate.listTags(token),
		createTag: (token, { body }) => gate.createTag(token, body),
		updateTag: (token, { params, body }) => gate.updateTag(token, params.name, body),
		deleteTag: (token, { params }) => gate.deleteTag(token, params.name),
		orderTags: (token, { body }) => gate.orderTags(token, body),
		listTagGroups: (token) => gate.listTagGroups(token),
		createTagGroup: (token, { body }) => gate.createTagGroup(token, body),
		updateTagGroup: (token, { params, body }) => gate.updateTagGroup(token, params.name, body),
		deleteTagGroup: (token, { params }) => gate.deleteTagGroup(token, params.name),
		orderTagGroups: (token, { body }) => gate.orderTagGroups(token, body),
		searchIcons: (token, { query }) => gate.searchIcons(token, query.q),
	});
}
