import { queryOptions } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import { call } from "@/lib/httpClient.ts";

/** The speech models a dictation in the chat can use now; empty while the server has no dictation. */
export function listSpeechModels() {
	return queryOptions({
		queryKey: ["dictations", "models"],
		queryFn: () => call(ops.dictation.listSpeechModels),
	});
}
