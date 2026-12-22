import { ActionIcon, Menu } from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import { IconCheck, IconChevronDown, IconMicrophone } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import type { DictationState } from "./useDictation.ts";

type Props = {
	models: string[];
	state: DictationState;
	startNow: boolean; // press the microphone once by itself, on opening or when it turns true
	onStartedNow: () => void; // must turn `startNow` off
	onStart: (model: string) => void;
	onFinish: () => void;
	onPicked: () => void;
};

/**
 * The microphone of the message box: it starts a dictation and ends it, red while it listens. The arrow beside it picks
 * the speech model, kept in the browser; with one model there is no arrow. While nothing is picked, the microphone
 * opens the list first, since no model is the default, and the pick starts the dictation.
 */
export function DictateButton({ models, state, startNow, onStartedNow, onStart, onFinish, onPicked }: Props) {
	const [stored, setStored] = useLocalStorage({
		key: "speech-model",
		defaultValue: "",
		getInitialValueInEffect: false,
		serialize: (value) => value,
		deserialize: (value) => value ?? "",
	});
	const [openedBy, setOpenedBy] = useState<"microphone" | "arrow" | null>(null);
	const picked = models.length === 1 ? models[0] : models.find((model) => model === stored);
	const listening = state === "listening";
	const action = listening ? "Stop dictating" : "Dictate";
	const start = () => {
		// Not at once: the menu closes on any key pressed outside it, and would take the D that opened the chat for one.
		if (picked === undefined) setTimeout(() => setOpenedBy("microphone"));
		else onStart(picked);
	};
	// biome-ignore lint/correctness/useExhaustiveDependencies: only `startNow` may start a dictation, never another render
	useEffect(() => {
		if (!startNow) return;
		onStartedNow();
		if (state === "off") start();
	}, [startNow]);
	return (
		<ActionIcon.Group>
			<ActionIcon
				size="input-sm"
				variant={listening ? "filled" : "default"}
				color="red"
				title={picked === undefined ? action : `${action} (${picked})`}
				loading={state === "starting" || state === "ending"}
				onClick={() => {
					if (listening) onFinish();
					else start();
				}}
			>
				<IconMicrophone size={18} />
			</ActionIcon>
			{models.length > 1 && (
				<Menu position="top-end" opened={openedBy !== null} onChange={(opened) => setOpenedBy(opened ? "arrow" : null)}>
					<Menu.Target>
						<ActionIcon size="input-sm" w={24} miw={24} variant="default" title="Speech model" disabled={state !== "off"}>
							<IconChevronDown size={14} />
						</ActionIcon>
					</Menu.Target>
					<Menu.Dropdown>
						<Menu.Label>Speech model</Menu.Label>
						{models.map((model) => (
							<Menu.Item
								key={model}
								rightSection={model === picked && <IconCheck size={14} />}
								onClick={() => {
									setStored(model);
									if (openedBy === "microphone") onStart(model);
									else onPicked();
								}}
							>
								{model}
							</Menu.Item>
						))}
					</Menu.Dropdown>
				</Menu>
			)}
		</ActionIcon.Group>
	);
}
