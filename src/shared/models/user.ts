// Reference file: a user, a password, and the bodies an admin sends to create and change a user.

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
 * at setup, see `Setup` in auth.ts. Every user sees the list of all users. The app never renames or deletes a user, so a
 * task or a comment always has its author; only a script can, with both apps stopped, see schema.sql. Every write of a
 * user records an event, see `AdminEvent` in event.ts. This is the row without the password hash, which is never sent.
 */
export const User = z.object({
	username: stored(Username), // the key; shown as the user's name everywhere; the same person has the same username in aiwe
	isAdmin: z.boolean(), // no role in any task: the admin pages, users, tags, backups, and events
	createdAt: Timestamp,
});
export type User = z.infer<typeof User>;

/** A password as the user typed it, never trimmed, empty included. The cap bounds the hashing time of one request. */
export const PasswordText = z.string().max(256);

/** A password to store, as an argon2id hash: `PasswordText`, not empty. */
export const Password = PasswordText.min(1);

/** The create body, admin only. A taken username is rejected. */
export const NewUser = z.object({
	username: Username,
	password: Password,
	isAdmin: z.boolean().default(false),
});
export type NewUser = z.infer<typeof NewUser>;

/** The body that sets a user's admin flag. Admin only; an admin cannot clear their own, see `AccessGate.setAdmin`. */
export const AdminFlag = z.object({ isAdmin: z.boolean() });
export type AdminFlag = z.infer<typeof AdminFlag>;

/** The body an admin sends to set any user's password. No current password: this is the recovery path. */
export const PasswordSet = z.object({ password: Password });
export type PasswordSet = z.infer<typeof PasswordSet>;
