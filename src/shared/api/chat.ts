import { Chat, NewChatMessage } from "#shared/models/chat.ts";
import { operations } from "#shared/operation.ts";

/** The caller's chat with their AI agent. */
export const chatApi = operations({
	getChat: { method: "GET", path: "/api/chat", answer: Chat },
	sendChatMessage: { method: "POST", path: "/api/chat/messages", body: NewChatMessage, answer: Chat },
	stopChatAnswer: { method: "POST", path: "/api/chat/stop", answer: Chat },
});
