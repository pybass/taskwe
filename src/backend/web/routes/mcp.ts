// The MCP server the agent of the chat calls, over Streamable HTTP with JSON answers and no session: aiwe gives the
// agent the address `/mcp` and the token of the user as `Authorization: Bearer`. Only the methods a client of tools
// needs: initialize, ping, tools/list, and tools/call; any other is "method not found", which a client skips.

import { z } from "zod";
import { DraftNumber } from "#shared/base.ts";
import { AgentHistoryQuery, AgentTaskListQuery, AgentTaskQuery, AgentTaskSearch } from "#shared/chat.ts";
import { AgentDraftPatch, AgentNewDraft } from "#shared/draft.ts";
import pkg from "../../../../package.json";
import type { Api } from "../../core/api.ts";
import { InvalidOperationError, NotFoundError } from "../../core/errors.ts";
import { handle, routes } from "../http.ts";

/**
 * The versions of the protocol this server answers in, newest last: the methods it has are the same in each. A client
 * that asks for another one gets the newest, and decides itself whether to go on.
 */
const PROTOCOL_VERSIONS = ["2025-03-26", "2025-06-18", "2025-11-25"];

/** One JSON-RPC message; without an id it is a notification, which gets no answer. */
const RpcMessage = z.object({
	jsonrpc: z.literal("2.0"),
	id: z.union([z.string(), z.number()]).optional(),
	method: z.string(),
	// Only the params these methods read.
	params: z
		.object({ protocolVersion: z.string().optional(), name: z.string().optional(), arguments: z.unknown().optional() })
		.default({}),
});

/** Arguments that do not fit a tool's schema: the agent gets the reason and corrects them. */
class ToolInputError extends Error {}

/** A tool as `tools/list` shows it, and how a call runs it with the token of the agent. */
type Tool = {
	name: string;
	description: string;
	inputSchema: Record<string, unknown>;
	call: (agentToken: string, args: unknown) => unknown;
};

/** A tool whose arguments are checked with `input`; its JSON Schema is made from it. */
function tool<T>(name: string, description: string, input: z.ZodType<T>, call: (agentToken: string, args: T) => unknown): Tool {
	const { $schema: _, ...inputSchema } = z.toJSONSchema(input, { io: "input" });
	return {
		name,
		description,
		inputSchema,
		call: (agentToken, args) => {
			const parsed = input.safeParse(args ?? {});
			if (!parsed.success) throw new ToolInputError(z.prettifyError(parsed.error));
			return call(agentToken, parsed.data);
		},
	};
}

const NoArguments = z.object({});
const DraftKey = z.object({ draftNumber: DraftNumber });

/** Every tool of the agent: each one Api method of the agent, which checks the token. */
function createTools(api: Api): Tool[] {
	return [
		tool(
			"list_users",
			"The usernames of every user of taskwe: the people a task or a draft may name.",
			NoArguments,
			(agentToken) => api.agentListUsers(agentToken),
		),
		tool(
			"list_tags",
			"The names of every tag, in the order of the tag list. A draft may carry only these tags.",
			NoArguments,
			(agentToken) => api.agentListTags(agentToken),
		),
		tool(
			"list_tasks",
			"The tasks the user sees that match every filter given, as short rows, 20 a page, with the number of open and closed " +
				"matches on all pages. assignee is a username, or none for unassigned. tags: a task must carry every one. dueFrom and " +
				"dueTo are days, both included; dueTo alone includes the late tasks. sort is updated or created, newest first, or " +
				"due, soonest first; order turns it around.",
			AgentTaskListQuery,
			(agentToken, query) => api.agentListTasks(agentToken, query),
		),
		tool(
			"search_tasks",
			"The tasks the user sees whose title, body, or comments hold every word of words, each as the start of a word, best " +
				"match first, as short rows with an excerpt of the place found, 20 a page. One or two short word stems find the most.",
			AgentTaskSearch,
			(agentToken, search) => api.agentSearchTasks(agentToken, search),
		),
		tool(
			"get_task",
			"One task in full with its comments, oldest first. A long talk is cut to its newest comments: olderComments says how " +
				"many are left out, and commentsBefore, the number of the oldest comment you have, reads the ones before it. " +
				"repeatDones holds the latest 20 dones of doneCount.",
			AgentTaskQuery,
			(agentToken, query) => api.agentGetTask(agentToken, query),
		),
		tool(
			"get_task_history",
			"Who changed what in a task and when, oldest first, dones and old texts included. A text shows as it was before each " +
				"change; the current one is in get_task. A comment added shows as its number. A long history is cut to its newest " +
				"entries: olderEntries says how many are left out, and eventsBefore, the eventId of the oldest entry you have, " +
				"reads the ones before it.",
			AgentHistoryQuery,
			(agentToken, query) => api.agentGetTaskHistory(agentToken, query),
		),
		tool("list_drafts", "The drafts of the user, last written first, each with its number.", NoArguments, (agentToken) =>
			api.agentListDrafts(agentToken),
		),
		tool(
			"create_draft",
			"Make a new draft of a task for the user and return it with its number. Without assignee the user is the assignee; null is " +
				"nobody. An unknown user, an assignee who is not the user or a member with the role editor or manager, a tag not " +
				"in list_tags, or two tags of a group that allows one per task is an error.",
			AgentNewDraft,
			(agentToken, fields) => api.agentCreateDraft(agentToken, fields),
		),
		tool(
			"update_draft",
			"Change the given fields of the draft draftNumber and return it whole. A field left out stays as it is; null, or an empty " +
				"text or list, clears it. A list replaces the whole list. Checked as create_draft.",
			AgentDraftPatch.extend(DraftKey.shape),
			(agentToken, { draftNumber, ...patch }) => api.agentUpdateDraft(agentToken, draftNumber, patch),
		),
		tool(
			"delete_draft",
			"Delete the draft draftNumber, when the user no longer wants it.",
			DraftKey,
			(agentToken, { draftNumber }) => {
				api.agentDeleteDraft(agentToken, draftNumber);
				return "Deleted.";
			},
		),
	];
}

/** The answer to request `id`. */
function rpcResult(id: string | number, result: unknown): Response {
	return Response.json({ jsonrpc: "2.0", id, result });
}

/** A JSON-RPC error for request `id`, null when the request could not be read. */
function rpcError(id: string | number | null, code: number, message: string): Response {
	return Response.json({ jsonrpc: "2.0", id, error: { code, message } });
}

export function createMcpRoutes(api: Api) {
	const tools = createTools(api);
	return routes({
		"/mcp": {
			// No stream from the server: every answer comes with its request.
			GET: () => new Response(null, { status: 405, headers: { allow: "POST" } }),
			// A token that ended is a 401 from `handle`, before any method runs.
			POST: handle(async (req) => {
				const agentToken = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
				api.getAgentUser(agentToken);
				const body: unknown = await req.json().catch(() => undefined);
				const message = RpcMessage.safeParse(body);
				if (!message.success) return rpcError(null, body === undefined ? -32700 : -32600, "Not a JSON-RPC request");
				const { id, method, params } = message.data;
				if (id === undefined) return new Response(null, { status: 202 });
				switch (method) {
					case "initialize":
						return rpcResult(id, {
							protocolVersion:
								PROTOCOL_VERSIONS.find((version) => version === params.protocolVersion) ?? PROTOCOL_VERSIONS.at(-1),
							capabilities: { tools: {} },
							serverInfo: { name: "taskwe", version: pkg.version },
						});
					case "ping":
						return rpcResult(id, {});
					case "tools/list":
						return rpcResult(id, {
							tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
						});
					case "tools/call": {
						const found = tools.find((candidate) => candidate.name === params.name);
						if (found === undefined) return rpcError(id, -32602, `No tool "${params.name}"`);
						try {
							const result = found.call(agentToken, params.arguments);
							return rpcResult(id, {
								content: [{ type: "text", text: typeof result === "string" ? result : JSON.stringify(result) }],
							});
						} catch (e) {
							// The errors of the rules go to the agent, which corrects its call; anything else is a bug.
							if (e instanceof ToolInputError || e instanceof InvalidOperationError || e instanceof NotFoundError) {
								return rpcResult(id, { content: [{ type: "text", text: e.message }], isError: true });
							}
							throw e;
						}
					}
					default:
						return rpcError(id, -32601, `Method not found: ${method}`);
				}
			}),
		},
	});
}
