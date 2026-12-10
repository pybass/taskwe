import { Username } from "#shared/base.ts";
import { AdminFlag, NewUser, PasswordSet } from "#shared/user.ts";
import type { Api } from "../../core/api.ts";
import { parseParam, readJson, routes, withToken } from "../http.ts";

export function createUserRoutes(api: Api) {
	return routes({
		"/api/users": {
			GET: withToken((token) => Response.json(api.listUsers(token))),
			POST: withToken(async (token, req) => Response.json(api.createUser(token, await readJson(req, NewUser)), { status: 201 })),
		},
		"/api/users/:username/admin": {
			PUT: withToken(async (token, req) =>
				Response.json(
					api.setAdmin(token, parseParam(req.params.username, Username, "username"), (await readJson(req, AdminFlag)).isAdmin),
				),
			),
		},
		"/api/users/:username/password": {
			PUT: withToken(async (token, req) => {
				api.setPassword(
					token,
					parseParam(req.params.username, Username, "username"),
					(await readJson(req, PasswordSet)).password,
				);
				return new Response(null, { status: 204 });
			}),
		},
	});
}
