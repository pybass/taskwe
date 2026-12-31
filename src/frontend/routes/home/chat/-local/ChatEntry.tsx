import { Button, Group, Loader, Paper, Stack, Text } from "@mantine/core";
import type { ChatMessage } from "#shared/models/chat.ts";
import { Markdown } from "@/components/task/Markdown.tsx";
import "./chat-entry.css";

/**
 * One message of the user, set off at the right, and under it the answer of the agent: its text, the error in red, or
 * while it is written a line with Stop.
 */
export function ChatEntry({ message, stopping, onStop }: { message: ChatMessage; stopping: boolean; onStop: () => void }) {
	return (
		<Stack gap="xs">
			<Paper className="chat-entry-text" p="sm" radius="md" bg="var(--mantine-color-default-hover)">
				{message.text}
			</Paper>
			{/* A task text may trick the agent into putting private text into the address of a picture, which the browser would load. */}
			{message.answer !== null && <Markdown noPictures>{message.answer}</Markdown>}
			{message.error !== null && (
				<Text size="sm" c="red">
					{message.error}
				</Text>
			)}
			{message.status === "writing" && (
				<Group gap="xs">
					<Loader size="xs" type="dots" />
					<Text size="sm" c="dimmed">
						The agent is writing
					</Text>
					<Button size="compact-xs" variant="default" loading={stopping} onClick={onStop}>
						Stop
					</Button>
				</Group>
			)}
		</Stack>
	);
}
