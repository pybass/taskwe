import { ops } from "#shared/api/index.ts";
import type { Api } from "../../core/api.ts";
import { serve } from "../http.ts";

/** The routes of the list of users. */
export function createUserRoutes(api: Api) {
	return serve(ops.user, {
		listUsers: (token) => api.listUsers(token),
		createUser: (token, { body }) => api.createUser(token, body),
		setAdmin: (token, { params, body }) => api.setAdmin(token, params.username, body.isAdmin),
		setPassword: (token, { params, body }) => api.setPassword(token, params.username, body.password),
	});
}
