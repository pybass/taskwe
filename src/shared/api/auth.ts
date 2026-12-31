import { Credentials, PasswordChange, Setup, SetupState } from "#shared/models/auth.ts";
import { User } from "#shared/models/user.ts";
import { operations } from "#shared/operation.ts";

/**
 * The session and the caller's own account. `login`, `getSetupState`, `setup`, and `logout` need no session. The session
 * token is only in the cookie: `login`, `setup`, and `getCurrentUser` set it and answer with the user, and `logout` clears
 * it. A wrong username or password is an `invalid_request`, and so is a login after too many of them, see `Credentials`.
 */
export const authApi = operations({
	login: { method: "POST", path: "/api/login", body: Credentials, answer: User },
	getSetupState: { method: "GET", path: "/api/setup", answer: SetupState },
	setup: { method: "POST", path: "/api/setup", body: Setup, answer: User },
	logout: { method: "POST", path: "/api/logout" },
	getCurrentUser: { method: "GET", path: "/api/me", answer: User },
	changePassword: { method: "PUT", path: "/api/me/password", body: PasswordChange },
});
