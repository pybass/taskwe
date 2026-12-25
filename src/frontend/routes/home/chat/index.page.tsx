import { Button, Group, Stack, Text, Textarea } from "@mantine/core";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { z } from "zod";
import { api } from "@/api/index.ts";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
import { today } from "@/utils/format.ts";
import { HomeTitle } from "../-shared/HomeTitle.tsx";
import { ChatEntry } from "./-local/ChatEntry.tsx";
import { DictateButton } from "./-local/DictateButton.tsx";
import { useDictation } from "./-local/useDictation.ts";

export const Route = createFileRoute("/_auth/_home/chat")({
	// `dictate` starts a dictation at once and then leaves the URL, so a reload or a way back does not start another.
	validateSearch: z.object({ dictate: z.union([z.boolean(), z.stringbool()]).default(false) }),
	search: { middlewares: [stripSearchParams({ dictate: false })] },
	loader: ({ context }) => context.load(api.queries.getChat()),
	component: ChatPage,
});

/**
 * The chat with the AI agent: the messages, oldest first, then the box for the next one. The drafts the agent makes
 * are on the Drafts page. Enter sends, Shift+Enter starts a new line; a text over the limit is refused by the server,
 * with its reason. One message at a time: Send waits until the answer to the last one has ended, and the page asks for
 * it every 1.5 s meanwhile. A message may be dictated when the server has speech models; Send then ends the dictation
 * first and sends its last words too. The microphone of the header opens the page with the dictation on.
 */
function ChatPage() {
	const chat = useSuspenseQuery({
		...api.queries.getChat(),
		refetchInterval: (query) => (query.state.data?.messages.some((message) => message.status === "writing") ? 1500 : false),
	}).data;
	const { dictate } = Route.useSearch();
	const navigate = Route.useNavigate();
	const sendMutation = api.mutations.useSendChatMessage();
	const stopMutation = api.mutations.useStopChatAnswer();
	const [text, setText] = useState("");
	const writing = chat.messages.some((message) => message.status === "writing");
	const last = chat.messages.at(-1);
	const endRef = useRef<HTMLDivElement>(null);
	const queryClient = useQueryClient();
	// Not in the loader: the chat opens without waiting for voxo, and works without it.
	const speechModelsQuery = useQuery(api.queries.listSpeechModels());
	const speechModels = speechModelsQuery.data ?? [];
	const noModels = !speechModelsQuery.isFetching && speechModels.length === 0;
	const [cannotDictate, setCannotDictate] = useState(false);
	const boxRef = useRef<HTMLTextAreaElement>(null);
	const dictation = useDictation(boxRef, (said) => {
		// Follow the growing box only from the bottom of the page: the user may read an earlier answer while dictating.
		const atEnd = endRef.current !== null && endRef.current.getBoundingClientRect().top <= window.innerHeight + 1;
		flushSync(() => setText(said));
		if (atEnd) endRef.current?.scrollIntoView({ block: "end" });
	});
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
	// `dictate` leaves the URL here too: left there, it would start a dictation by itself once voxo is back.
	useEffect(() => {
		if (!dictate || !noModels) return;
		setCannotDictate(true);
		navigate({ to: "/chat", replace: true, resetScroll: false });
	}, [dictate, noModels, navigate]);
	// Why a dictation asked for from another page is not on stands over the box, at the bottom.
	useEffect(() => {
		if (dictation.error !== null || cannotDictate) endRef.current?.scrollIntoView({ block: "end" });
	}, [dictation.error, cannotDictate]);
	const send = async () => {
		if (writing || sendMutation.isPending || dictation.state === "starting" || dictation.state === "ending") return;
		const sent = dictation.state === "listening" ? await dictation.finish() : text;
		if (sent === null || sent.trim() === "") return;
		dictation.clearError();
		setCannotDictate(false);
		// What the user typed while the message was on its way stays in the box.
		sendMutation.mutate(
			{ text: sent, today: today(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
			{ onSuccess: () => setText((current) => (current === sent ? "" : current)) },
		);
	};
	return (
		<Stack maw={760} gap={0}>
			<HomeTitle mb="md">Chat</HomeTitle>
			<Stack gap="lg">
				{chat.messages.length === 0 && (
					<Text c="dimmed">
						Ask about your tasks, and the agent answers. Or write what needs doing, and it makes a draft of the task on the Drafts
						page. You create the task from it.
					</Text>
				)}
				{chat.messages.map((message) => (
					<ChatEntry key={message.id} message={message} stopping={stopMutation.isPending} onStop={() => stopMutation.mutate()} />
				))}
			</Stack>
			<Stack gap="xs" mt="lg">
				<ErrorMessage error={sendMutation.error ?? stopMutation.error} />
				<ErrorMessage error={dictation.error} />
				<ErrorMessage
					error={
						cannotDictate && speechModels.length === 0
							? new Error("Dictation is not available now. Write the message instead.")
							: null
					}
				/>
				<Textarea
					ref={boxRef}
					// Empty while the microphone starts: "Listening…" tells the user to speak, and words said earlier are lost.
					placeholder={
						{ off: "Ask about your tasks or describe a new one", starting: "", listening: "Listening…", ending: "" }[
							dictation.state
						]
					}
					readOnly={dictation.state !== "off"}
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
				<Group justify="flex-end" gap="xs">
					{speechModels.length > 0 && (
						<DictateButton
							models={speechModels}
							state={dictation.state}
							startNow={dictate}
							onStartedNow={() => navigate({ to: "/chat", replace: true, resetScroll: false })}
							onStart={dictation.start}
							onFinish={dictation.finish}
							// The closing menu gives the focus to its arrow, so the box takes it after that.
							onPicked={() => setTimeout(() => boxRef.current?.focus())}
						/>
					)}
					<Button
						onClick={send}
						loading={sendMutation.isPending}
						disabled={writing || (text.trim() === "" && dictation.state !== "listening")}
					>
						Send
					</Button>
				</Group>
			</Stack>
			<div ref={endRef} />
		</Stack>
	);
}
