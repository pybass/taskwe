// Reference file: the chat of a user with their AI agent, which aiwe runs, and what the browser sends to it.

import { z } from "zod";
import { Day, Id, Timestamp } from "#shared/base.ts";
import { Draft } from "#shared/draft.ts";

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
	text: ChatText,
	createdAt: Timestamp,
	status: AnswerStatus,
	answer: z.string().nullable(), // markdown; set exactly when `done`
	error: z.string().nullable(), // in words for the user; set exactly when `failed`
});
export type ChatMessage = z.infer<typeof ChatMessage>;

/**
 * The chat page of a user, the only one who sees it: the newest messages, oldest first, and the user's drafts, newest
 * first. The server keeps only the newest 50 messages of a user; older ones go without notice.
 */
export const Chat = z.object({ messages: z.array(ChatMessage), drafts: z.array(Draft) });
export type Chat = z.infer<typeof Chat>;

/**
 * The send body. `today` is the user's day, so the agent understands "tomorrow" and "on Saturday": the server never
 * computes a day.
 */
export const NewChatMessage = z.object({ text: ChatText, today: Day });
export type NewChatMessage = z.infer<typeof NewChatMessage>;
