// Reference file: the login, the setup of the first admin, and the change of one's own password.

import { z } from "zod";
import { NewUser, Password, PasswordText } from "#shared/models/user.ts";

/**
 * The login body. A wrong username and a wrong password get the same answer. Neither is trimmed: both must match as
 * typed. After 5 wrong passwords for a username within 15 minutes, its logins are refused until the window has
 * passed. A session lasts 30 days from its last use.
 */
export const Credentials = z.object({ username: z.string().max(32), password: PasswordText });
export type Credentials = z.infer<typeof Credentials>;

/**
 * Whether the database has no user yet: then the app opens `/setup` instead of the login. Anyone may read it, logged
 * in or not.
 */
export const SetupState = z.object({ needed: z.boolean() });
export type SetupState = z.infer<typeof SetupState>;

/**
 * The setup body: the first user, an admin, who is logged in at once. Anyone may send it, but only while the database
 * has no user; after that it is rejected. Whoever opens a fresh server first becomes its admin.
 */
export const Setup = NewUser.omit({ isAdmin: true });
export type Setup = z.infer<typeof Setup>;

/**
 * The body a user sends to change their own password. `currentPassword` must match the password in force; a mismatch
 * is rejected. An admin sets another user's password without it. Neither is trimmed.
 */
export const PasswordChange = z.object({
	currentPassword: PasswordText,
	newPassword: Password,
});
export type PasswordChange = z.infer<typeof PasswordChange>;
