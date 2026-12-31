import { ops } from "#shared/api/index.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { serve } from "../http.ts";

/** The routes of the list of users. */
export function createUserRoutes(gate: AccessGate) {
	return serve(ops.user, {
		listUsers: (token) => gate.listUsers(token),
		createUser: (token, { body }) => gate.createUser(token, body),
		setAdmin: (token, { params, body }) => gate.setAdmin(token, params.username, body.isAdmin),
		setPassword: (token, { params, body }) => gate.setPassword(token, params.username, body.password),
	});
}
