// Reference file: a user, the login body, the create body, and the setup of the first admin.

import { z } from "zod";
import { stored, Timestamp } from "#shared/base.ts";

/**
 * A user's key and name, fit for a URL. Trimmed; 1–32 characters of lowercase letters and digits, with single hyphens
 * between them, as in `alice-smith`. Never `none`, which the task list's assignee filter uses for "unassigned". A
 * field that names a user is named by the role the user holds, `author`, `assignee`, `actor`, else `username`.
 */
export const Username = z
	.string()
	.trim()
	.min(1)
	.max(32)
	.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
	.refine((username) => username !== "none", "`none` is reserved");

/**
 * A username and a password. There is no self-registration: only an admin adds users, apart from the first admin made
 * at setup, see `Setup`. Every user sees the list of all users. The app never renames or deletes a user, so a task or
 * a comment always has its author; only a script can, with both apps stopped, see schema.sql. Every write of a user
 * records an event, see `AdminEvent` in event.ts. This is the row without the password hash, which is never sent.
 */
export const User = z.object({
	username: stored(Username), // the key; shown as the user's name everywhere; the same person has the same username in aiwe
	isAdmin: z.boolean(), // no role in any task: the admin pages, users, tags, backups, and events
	createdAt: Timestamp,
});
export type User = z.infer<typeof User>;

/** A password as the user typed it, never trimmed, empty included. The cap bounds the hashing time of one request. */
const PasswordText = z.string().max(256);

/** A password to store, as an argon2id hash: `PasswordText`, not empty. */
export const Password = PasswordText.min(1);

/**
 * The login body. A wrong username and a wrong password get the same answer. Neither is trimmed: both must match as
 * typed. After 5 wrong passwords for a username within 15 minutes, its logins are refused until the window has
 * passed. A session lasts 30 days from its last use.
 */
export const Credentials = z.object({ username: z.string().max(32), password: PasswordText });
export type Credentials = z.infer<typeof Credentials>;

/** The create body, admin only. A taken username is rejected. */
export const NewUser = z.object({
	username: Username,
	password: Password,
	isAdmin: z.boolean().default(false),
});
export type NewUser = z.infer<typeof NewUser>;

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

/** The body that sets a user's admin flag. Admin only; an admin cannot clear their own, see `Api.setAdmin`. */
export const AdminFlag = z.object({ isAdmin: z.boolean() });
export type AdminFlag = z.infer<typeof AdminFlag>;

/** The body an admin sends to set any user's password. No current password: this is the recovery path. */
export const PasswordSet = z.object({ password: Password });
export type PasswordSet = z.infer<typeof PasswordSet>;
