import { z } from "zod";
import { operations } from "#shared/operation.ts";

/** Dictation. The sound and the page script of voxo are not here: voxo sets their format, and its script calls them. */
export const dictationApi = operations({
	listSpeechModels: { method: "GET", path: "/api/dictations/models", answer: z.array(z.string()) },
});
