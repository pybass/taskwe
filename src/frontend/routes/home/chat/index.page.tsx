import { Button, Group, Stack, Text, Textarea } from "@mantine/core";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { api } from "@/api/index.ts";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
import { today } from "@/utils/format.ts";
import { HomeTitle } from "../-shared/HomeTitle.tsx";
import { ChatEntry } from "./-local/ChatEntry.tsx";

export const Route = createFileRoute("/_auth/_home/chat")({
	loader: ({ context }) => context.load(api.queries.getChat()),
	component: ChatPage,
});

/**
 * The chat with the AI agent: the messages, oldest first, then the box for the next one. The drafts the agent makes
 * are on the Drafts page. Enter sends, Shift+Enter starts a new line; a text over the limit is refused by the server,
 * with its reason. One message at a time: Send waits until the answer to the last one has ended, and the page asks for
 * it every 1.5 s meanwhile.
 */
function ChatPage() {
	const chat = useSuspenseQuery({
		...api.queries.getChat(),
		refetchInterval: (query) => (query.state.data?.messages.some((message) => message.status === "writing") ? 1500 : false),
	}).data;
	const sendMutation = api.mutations.useSendChatMessage();
	const stopMutation = api.mutations.useStopChatAnswer();
	const [text, setText] = useState("");
	const writing = chat.messages.some((message) => message.status === "writing");
	const last = chat.messages.at(-1);
	const endRef = useRef<HTMLDivElement>(null);
	const queryClient = useQueryClient();
	// The agent writes drafts while it answers, and only this page learns that an answer has ended: the Drafts page and
	// the number on its menu entry follow the agent from here.
	useEffect(() => {
		if (last?.status !== "writing") queryClient.invalidateQueries({ queryKey: api.queries.listDrafts().queryKey, exact: true });
	}, [last?.status, queryClient]);
	// A new message and the end of its answer bring the bottom of the page into view.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the effect reads neither; they are when it must run
	useEffect(() => {
		endRef.current?.scrollIntoView({ block: "end" });
	}, [last?.id, last?.status]);
	const send = () => {
		const sent = text;
		if (sent.trim() === "" || writing || sendMutation.isPending) return;
		// What the user typed while the message was on its way stays in the box.
		sendMutation.mutate(
			{ text: sent, today: today() },
			{ onSuccess: () => setText((current) => (current === sent ? "" : current)) },
		);
	};
	return (
		<Stack maw={760} gap={0}>
			<HomeTitle mb="md">Chat</HomeTitle>
			<Stack gap="lg">
				{chat.messages.length === 0 && (
					<Text c="dimmed">
						Write what needs doing, and the agent makes a draft of the task on the Drafts page. You create the task from it.
					</Text>
				)}
				{chat.messages.map((message) => (
					<ChatEntry key={message.id} message={message} stopping={stopMutation.isPending} onStop={() => stopMutation.mutate()} />
				))}
			</Stack>
			<Stack gap="xs" mt="lg">
				<ErrorMessage error={sendMutation.error ?? stopMutation.error} />
				<Textarea
					placeholder="Write a message"
					autosize
					minRows={2}
					maxRows={10}
					value={text}
					onChange={(event) => setText(event.currentTarget.value)}
					onKeyDown={(event) => {
						if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
						event.preventDefault();
						send();
					}}
				/>
				<Group justify="flex-end">
					<Button onClick={send} loading={sendMutation.isPending} disabled={writing || text.trim() === ""}>
						Send
					</Button>
				</Group>
			</Stack>
			<div ref={endRef} />
		</Stack>
	);
}
