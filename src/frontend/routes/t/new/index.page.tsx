import { notifications } from "@mantine/notifications";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, stripSearchParams, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import type { DraftFields } from "#shared/draft.ts";
import { type NewTask, TaskListQuery } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { DeleteButton } from "@/components/DeleteButton.tsx";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { NewTaskForm } from "./-local/NewTaskForm.tsx";

export const Route = createFileRoute("/_auth/t/new")({
	// `tag` presets the form's tags, as the task list's URL carries them; its "New task" sends them. A name the tag
	// list lacks is dropped by the page. `draft` fills the form from a draft of the chat instead.
	validateSearch: z.object({
		tag: TaskListQuery.shape.tag.catch([]),
		draft: z.coerce.number().int().positive().optional().catch(undefined),
	}),
	search: { middlewares: [stripSearchParams({ tag: [] })] },
	loaderDeps: ({ search }) => ({ draft: search.draft }),
	// Always fresh, not from the cache: the form takes the values once, and the agent may have changed the draft since,
	// or the task made from it deleted it.
	loader: async ({ context, deps }) => {
		if (deps.draft !== undefined) await context.queryClient.fetchQuery(api.queries.getDraft(deps.draft));
	},
	component: NewTaskPage,
});

/** A new task, its author its manager; empty, or filled from a draft of the chat. */
function NewTaskPage() {
	const { tag, draft } = Route.useSearch();
	const tagNames = api.cache.useTags().map((known) => known.name);
	if (draft !== undefined) return <DraftTask key={draft} draftId={draft} />;
	return (
		<>
			<PageHeader title="New task" />
			<CreateTaskForm initialTags={tag.filter((name) => tagNames.includes(name))} />
		</>
	);
}

/** A new task filled from the user's draft `draftId`; Create deletes the draft, and so does Delete draft. */
function DraftTask({ draftId }: { draftId: number }) {
	const draft = useSuspenseQuery(api.queries.getDraft(draftId)).data;
	const navigate = useNavigate();
	const deleteMutation = api.mutations.useDeleteDraft();
	return (
		<>
			<PageHeader
				title="New task from a draft"
				bottomActions={
					<DeleteButton
						title="Delete draft"
						message="Delete this draft? It does not come back."
						label="Delete draft"
						size="xs"
						onConfirm={() => deleteMutation.mutate(draftId, { onSuccess: () => navigate({ to: "/chat" }) })}
					/>
				}
			/>
			<ErrorMessage error={deleteMutation.error} />
			<CreateTaskForm draft={draft} draftId={draftId} />
		</>
	);
}

/** The form and its write: a toast and the new task's page after it. */
function CreateTaskForm({ initialTags = [], draft, draftId }: { initialTags?: string[]; draft?: DraftFields; draftId?: number }) {
	const navigate = useNavigate();
	const createMutation = api.mutations.useCreateTask();
	return (
		<NewTaskForm
			initialTags={initialTags}
			draft={draft}
			pending={createMutation.isPending}
			error={createMutation.error}
			onSubmit={(input: NewTask) =>
				createMutation.mutate(
					{ ...input, draftId },
					{
						onSuccess: (task) => {
							notifications.show({ message: `Task #${task.id} created`, color: "green" });
							navigate({ to: "/t/$taskId", params: { taskId: task.id } });
						},
					},
				)
			}
		/>
	);
}
