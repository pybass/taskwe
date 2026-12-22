import { z } from "zod";
import type { Core } from "../../core.ts";
import { InvalidOperationError } from "../../errors.ts";

/** Where voxo is and its token, from `VOXO_URL` and `VOXO_TOKEN`. */
export type VoxoConfig = { url: string; token: string };

/** The speech models as voxo lists them; only a downloaded one can take a dictation. */
const VoxoModels = z.array(z.object({ id: z.string(), downloaded: z.boolean() }));

/** The one client of voxo, the service that turns speech into text. Nothing of a dictation is stored. */
export class DictationService {
	constructor(private readonly core: Core) {}

	/**
	 * The names of the models a dictation can use now. None when voxo is not set up, and when it fails: the reason then
	 * goes to the log, for the admin, since the chat works without a microphone.
	 */
	async listSpeechModels(): Promise<string[]> {
		if (this.core.voxo === null) return [];
		try {
			const response = await this.callVoxo("GET", "/models", 5_000);
			return VoxoModels.parse(await response.json())
				.filter((model) => model.downloaded)
				.map((model) => model.id);
		} catch (e) {
			console.error("No dictation: voxo gave no list of speech models", e);
			return [];
		}
	}

	/** The page script of voxo, a JavaScript module. InvalidOperationError as `dictate`. */
	async getScript(): Promise<string> {
		return (await this.callVoxo("GET", "/voxo.js", 5_000)).text();
	}

	/**
	 * Pass a piece of sound to voxo with the query the page script made, and give the answer as it is: JSON for that
	 * script. InvalidOperationError, in words for the user, when voxo is not set up, is not reached, or refuses.
	 */
	async dictate(query: string, sound: ArrayBuffer): Promise<string> {
		// The first piece of a dictation loads its model, which takes seconds.
		return (await this.callVoxo("POST", `/dictations?${query}`, 60_000, sound)).text();
	}

	/** One request to voxo with its token; anything but a success is an InvalidOperationError that says why. */
	private async callVoxo(method: string, path: string, timeoutMs: number, sound?: ArrayBuffer): Promise<Response> {
		const voxo = this.core.voxo;
		if (voxo === null) throw new InvalidOperationError("Dictation is not set up: the admin has not connected voxo to taskwe.");
		let response: Response;
		try {
			response = await fetch(`${voxo.url}${path}`, {
				method,
				// Without the type voxo reads the sound as JSON.
				headers: { authorization: `Bearer ${voxo.token}`, "content-type": "application/octet-stream" },
				body: sound,
				signal: AbortSignal.timeout(timeoutMs),
			});
		} catch (e) {
			throw new InvalidOperationError("Cannot reach voxo.", { cause: e });
		}
		if (response.status === 401) {
			throw new InvalidOperationError("voxo refused the token of taskwe: the admin must set the one `voxo token` prints.");
		}
		if (!response.ok) throw new InvalidOperationError(`voxo answered HTTP ${response.status}: ${await response.text()}`);
		return response;
	}
}
