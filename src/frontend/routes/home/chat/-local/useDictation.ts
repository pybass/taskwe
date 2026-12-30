import { type RefObject, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { holdReload } from "@/api/index.ts";

/** What the page script of voxo gives for each piece of sound. */
type Answer = {
	ended: string[]; // the phrases that ended with this piece: final
	current: string; // the phrase still being said: the next answer replaces it
};
/** The one function of voxo's page script: it starts a dictation and gives the function that ends it. */
type Dictate = (options: {
	params: Record<string, string>;
	onAnswer: (answer: Answer) => void;
	onError: (error: Error) => void;
}) => Promise<() => Promise<void>>;

const VoxoScript = z.object({ dictate: z.custom<Dictate>((value) => typeof value === "function") });
const ErrorBody = z.object({ error: z.string() });

/** `starting` waits for the microphone; `ending` waits for the text of the last words. */
export type DictationState = "off" | "starting" | "listening" | "ending";

/**
 * A dictation into the message box, at its cursor. `onText` gets the whole text of the box after each answer and must
 * show it before it returns. The box must be read-only while the state is not `off`: the last phrase still changes.
 * Leaving the page frees the microphone.
 */
export function useDictation(boxRef: RefObject<HTMLTextAreaElement | null>, onText: (text: string) => void) {
	const [state, setState] = useState<DictationState>("off");
	const [error, setError] = useState<Error | null>(null);
	const running = useRef<{ stop: () => Promise<void>; text: string } | null>(null);
	const left = useRef(false);
	useEffect(() => {
		left.current = false;
		return () => {
			left.current = true;
			running.current?.stop();
		};
	}, []);

	const fail = (how: string, cause: unknown) => {
		running.current = null;
		setState("off");
		setError(new Error(`Dictation ${how}: ${reasonOf(cause)}`));
	};

	/** Start a dictation with the speech model `model`. What it cannot do ends in `error`. */
	const start = async (model: string) => {
		const box = boxRef.current;
		if (box === null || state !== "off") return;
		const typed = box.value;
		const before = typed.slice(0, box.selectionStart);
		const after = typed.slice(box.selectionEnd);
		const dictation = { stop: async () => {}, text: typed };
		let done = "";
		setState("starting");
		setError(null);
		try {
			if (!navigator.userActivation.hasBeenActive && !(await soundAllowed())) {
				throw new Error("the browser waits for a tap first. Press the microphone.");
			}
			// A full address: the bundler would look for a path in the project.
			const script: unknown = await import(new URL("/api/voxo.js", location.href).href).catch((cause: unknown) => {
				// The browser hides the answer of the server and names only the address.
				throw new Error("voxo does not answer.", { cause });
			});
			dictation.stop = await VoxoScript.parse(script).dictate({
				params: { model },
				onAnswer: ({ ended, current }) => {
					done = [done, ...ended].filter(Boolean).join(" ");
					const spoken = [done, current].filter(Boolean).join(" ");
					const said = spoken === "" ? before : joinWords(before, spoken);
					dictation.text = spoken === "" ? typed : joinWords(said, after);
					// The text is kept up to date after the page is left too: a Send that waits for the last words sends it.
					if (left.current) return;
					onText(dictation.text);
					box.setSelectionRange(said.length, said.length);
					if (after === "") box.scrollTop = box.scrollHeight;
				},
				onError: (cause) => fail("stopped", cause),
			});
		} catch (cause) {
			fail("did not start", cause);
			return;
		}
		if (left.current) {
			dictation.stop();
			return;
		}
		running.current = dictation;
		setState("listening");
		box.focus();
	};

	/** End the dictation and wait for its last words: the whole text of the box, or null when the dictation failed meanwhile. */
	const finish = async (): Promise<string | null> => {
		const dictation = running.current;
		if (dictation === null) return null;
		setState("ending");
		// A Send that waits for the last words goes on after the page is left, and a reload would lose the message.
		await holdReload(dictation.stop());
		if (running.current !== dictation) return null;
		running.current = null;
		setState("off");
		return dictation.text;
	};

	return { state, error, start, finish, clearError: () => setError(null) };
}

/**
 * Whether the browser lets a page nobody has touched yet process sound: the installed app may, a tab may not. Where it
 * may not, voxo's script would seem to listen and hear nothing.
 */
async function soundAllowed(): Promise<boolean> {
	const context = new AudioContext();
	// Where sound is not allowed, `resume` never settles.
	await Promise.race([context.resume(), new Promise((resolve) => setTimeout(resolve, 1000))]);
	const allowed = context.state === "running";
	context.close();
	return allowed;
}

/** The two texts in a row, with a space between them unless a space or a new line is there already. */
function joinWords(first: string, second: string): string {
	return first === "" || second === "" || /\s$/.test(first) || /^\s/.test(second) ? first + second : `${first} ${second}`;
}

/** Why a dictation failed, for the user. voxo's script gives an answer of the server as its status and body, `400 {"error":"…"}`. */
function reasonOf(cause: unknown): string {
	const message = cause instanceof Error ? cause.message : String(cause);
	const body = message.match(/^\d{3} (\{.*\})$/s)?.[1];
	if (body === undefined) return message;
	try {
		return ErrorBody.parse(JSON.parse(body)).error;
	} catch {
		return message; // not the server's own error body: shown as it came
	}
}
