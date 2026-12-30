import { ops } from "#shared/api/index.ts";
import type { Api } from "../../core/api.ts";
import { serve } from "../http.ts";

/** The routes of the tags, their groups, and the icons. */
export function createTagRoutes(api: Api) {
	return serve(ops.tag, {
		listTags: (token) => api.listTags(token),
		createTag: (token, { body }) => api.createTag(token, body),
		updateTag: (token, { params, body }) => api.updateTag(token, params.name, body),
		deleteTag: (token, { params }) => api.deleteTag(token, params.name),
		orderTags: (token, { body }) => api.orderTags(token, body),
		listTagGroups: (token) => api.listTagGroups(token),
		createTagGroup: (token, { body }) => api.createTagGroup(token, body),
		updateTagGroup: (token, { params, body }) => api.updateTagGroup(token, params.name, body),
		deleteTagGroup: (token, { params }) => api.deleteTagGroup(token, params.name),
		orderTagGroups: (token, { body }) => api.orderTagGroups(token, body),
		searchIcons: (token, { query }) => api.searchIcons(token, query.q),
	});
}
