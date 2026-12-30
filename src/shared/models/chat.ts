// Reference file: the chat of a user with their AI agent, which aiwe runs, and what a client sends to it.

import { z } from "zod";
import { Day, Id, stored, Timestamp } from "#shared/base.ts";

/**
 * Where the answer to a message is. `writing`: the agent works on it, 5 minutes at most. `done`: `answer` holds it.
 * `failed`: `error` says why, as when aiwe is down, the user has no agent there, the user stopped it, or the 5
 * minutes ran out. Nothing is sent again by itself: the user sends the message again.
 */
export const AnswerStatus = z.enum(["writing", "done", "failed"]);
export type AnswerStatus = z.infer<typeof AnswerStatus>;

/** A message of the user to the agent: trimmed, plain text, 4000 characters at most. */
export const ChatText = z.string().trim().min(1).max(4000);

/** One message of the user and the answer of the agent to it. */
export const ChatMessage = z.object({
	id: Id, // the order of the chat
	text: stored(ChatText),
	createdAt: Timestamp,
	status: AnswerStatus,
	answer: z.string().nullable(), // markdown; set exactly when `done`
	error: z.string().nullable(), // in words for the user; set exactly when `failed`
});
export type ChatMessage = z.infer<typeof ChatMessage>;

/**
 * The chat page of a user, the only one who sees it: the newest messages, oldest first. The server keeps only the
 * newest 50 messages of a user; older ones go without notice. The drafts the agent writes are apart, draft.ts.
 */
export const Chat = z.object({ messages: z.array(ChatMessage) });
export type Chat = z.infer<typeof Chat>;

/**
 * An IANA name of a time zone, such as `Europe/Berlin`. A name the server does not know becomes `UTC`: the chat works, and
 * a day in an answer may then be off by one.
 */
export const TimeZone = z.string().transform((timeZone) => {
	try {
		new Intl.DateTimeFormat("en", { timeZone });
		return timeZone;
	} catch {
		return "UTC"; // the one way to ask Intl whether it knows a name is to try it
	}
});

/**
 * The send body. `today` is the user's day, so the agent understands "tomorrow" and "on Saturday": the server never
 * computes a day. `timeZone` is that of the browser: the agent reads every time of a task in it, so a day in an answer
 * is the day the task page shows.
 */
export const NewChatMessage = z.object({ text: ChatText, today: Day, timeZone: TimeZone });
export type NewChatMessage = z.infer<typeof NewChatMessage>;
