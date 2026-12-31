// The chat with the user's agent.
import { queryOptions, useMutation } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import type { NewChatMessage } from "#shared/models/chat.ts";
import { call } from "@/lib/httpClient.ts";
import { queryClient } from "@/lib/queryClient.ts";

/**
 * The user's chat. While an answer is awaited, each read has the server ask aiwe for it, so the chat page polls this
 * query until the answer ends.
 */
export function getChat() {
	return queryOptions({
		queryKey: ["chat"],
		queryFn: () => call(ops.chat.getChat),
	});
}

/** Sends a message to the user's agent; the answer is the chat with the message in it, pending or failed at once. */
export function useSendChatMessage() {
	return useMutation({
		mutationFn: (input: NewChatMessage) => call(ops.chat.sendChatMessage, { body: input }),
		onSuccess: (chat) => queryClient.setQueryData(["chat"], chat),
	});
}

/** Stops the answer the user awaits; aiwe ends it as failed in seconds, which the polled chat shows. */
export function useStopChatAnswer() {
	return useMutation({
		mutationFn: () => call(ops.chat.stopChatAnswer),
		onSuccess: (chat) => queryClient.setQueryData(["chat"], chat),
	});
}
