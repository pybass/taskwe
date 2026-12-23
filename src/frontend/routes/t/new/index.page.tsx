import { notifications } from "@mantine/notifications";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, stripSearchParams, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import type { Draft } from "#shared/draft.ts";
import { type NewTask, TaskListQuery } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { DeleteButton } from "@/components/DeleteButton.tsx";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { NewTaskForm } from "./-local/NewTaskForm.tsx";

export const Route = createFileRoute("/_auth/t/new")({
	// `tag` presets the form's tags, as the task list's URL carries them; its "New task" sends them. A name the tag
	// list lacks is dropped by the page. `draft`, a draft number, fills the form from a draft of the user instead.
	validateSearch: z.object({
		tag: TaskListQuery.shape.tag.catch([]),
		draft: z.coerce.number().int().positive().optional().catch(undefined),
	}),
	search: { middlewares: [stripSearchParams({ tag: [] })] },
	loaderDeps: ({ search }) => ({ draft: search.draft }),
	// Always fresh, not from the cache: the form takes the values once, and the draft may have been written since, by
	// the agent or from another device, or deleted by the task made from it. Blocking, since the router would open a
	// draft it showed in the last minutes at once, with the old copy, and fetch behind the form. The tag list is fetched
	// with it: the form drops a tag the list lacks, and an old list lacks the new name of a renamed tag.
	loader: {
		staleReloadMode: "blocking",
		handler: async ({ context, deps }) => {
			if (deps.draft === undefined) return;
			await Promise.all([
				context.queryClient.fetchQuery(api.queries.getDraft(deps.draft)),
				context.queryClient.fetchQuery(api.queries.listTags()),
			]);
		},
	},
	component: NewTaskPage,
});

/** A new task, its author its manager; empty, or filled from a draft of the user. */
function NewTaskPage() {
	const { tag, draft } = Route.useSearch();
	const tagNames = api.cache.useTags().map((known) => known.name);
	if (draft !== undefined) return <DraftTask key={draft} draftNumber={draft} />;
	return (
		<>
			<PageHeader title="New task" />
			<CreateTaskForm initialTags={tag.filter((name) => tagNames.includes(name))} />
		</>
	);
}

/**
 * A new task filled from the user's draft `draftNumber`: Save draft keeps the form's changes in it, Create makes the task
 * and deletes the draft, and Delete draft deletes it.
 */
function DraftTask({ draftNumber }: { draftNumber: number }) {
	const fetched = useSuspenseQuery(api.queries.getDraft(draftNumber)).data;
	// The draft as the form took it. A refetch must not move its times on under a form that still shows the old fields:
	// the server compares them to refuse a write over a draft written since, or over another one that got the number.
	const [draft] = useState(fetched);
	const navigate = useNavigate();
	const deleteMutation = api.mutations.useDeleteDraft();
	return (
		<>
			<PageHeader
				title={`Draft ${draft.number}`}
				bottomActions={
					<DeleteButton
						title="Delete draft"
						message={`Delete Draft ${draft.number}? It does not come back.`}
						label="Delete draft"
						size="xs"
						onConfirm={() => deleteMutation.mutate(draft, { onSuccess: () => navigate({ to: "/drafts" }) })}
					/>
				}
			/>
			<ErrorMessage error={deleteMutation.error} />
			<CreateTaskForm draft={draft} />
		</>
	);
}

/**
 * The form and its two writes. Create: a toast and the new task's page after it. Save draft: a toast and the Drafts
 * page, so the form never holds a draft it has not read. `draft` is the opened draft, which both writes name with its
 * times as the form read them.
 */
function CreateTaskForm({ initialTags = [], draft }: { initialTags?: string[]; draft?: Draft }) {
	const navigate = useNavigate();
	const createMutation = api.mutations.useCreateTask();
	const saveMutation = api.mutations.useSaveDraft();
	return (
		<NewTaskForm
			initialTags={initialTags}
			draft={draft}
			pending={createMutation.isPending}
			savingDraft={saveMutation.isPending}
			error={createMutation.error ?? saveMutation.error}
			onSubmit={(input: NewTask) => {
				// One error under the form: that of the last write.
				saveMutation.reset();
				createMutation.mutate(
					{ ...input, draft: draft && { number: draft.number, createdAt: draft.createdAt, updatedAt: draft.updatedAt } },
					{
						onSuccess: (task) => {
							notifications.show({ message: `Task #${task.id} created`, color: "green" });
							navigate({ to: "/t/$taskId", params: { taskId: task.id } });
						},
					},
				);
			}}
			onSaveDraft={(fields) => {
				createMutation.reset();
				saveMutation.mutate(
					{ fields, opened: draft },
					{
						onSuccess: (saved) => {
							notifications.show({ message: `Draft ${saved.number} saved`, color: "green" });
							navigate({ to: "/drafts" });
						},
					},
				);
			}}
		/>
	);
}
