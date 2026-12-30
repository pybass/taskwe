import { z } from "zod";
import { stored } from "#shared/base.ts";
import { AdminFlag, NewUser, PasswordSet, User, Username } from "#shared/models/user.ts";
import { operations } from "#shared/operation.ts";

const params = { username: stored(Username) };

/** The list of users, and what an admin does with it. */
export const userApi = operations({
	listUsers: { method: "GET", path: "/api/users", answer: z.array(User) },
	createUser: { method: "POST", path: "/api/users", body: NewUser, answer: User },
	setAdmin: { method: "PUT", path: "/api/users/:username/admin", params, body: AdminFlag, answer: User },
	setPassword: { method: "PUT", path: "/api/users/:username/password", params, body: PasswordSet },
});
