import { notifications } from "@mantine/notifications";
import { createFileRoute, stripSearchParams, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { TaskListQuery } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { PageHeader } from "@/components/PageHeader.tsx";
import { TaskForm } from "./-local/TaskForm.tsx";

export const Route = createFileRoute("/_auth/t/new")({
	// `tag` presets the form's tags, as the task list's URL carries them; its "New task" sends them. A name the tag
	// list lacks is dropped by the page.
	validateSearch: z.object({ tag: TaskListQuery.shape.tag.catch([]) }),
	search: { middlewares: [stripSearchParams({ tag: [] })] },
	component: NewTaskPage,
});

/** A new task, its author its manager and first assignee. */
function NewTaskPage() {
	const { tag } = Route.useSearch();
	const navigate = useNavigate();
	const tagNames = api.cache.useTags().map((known) => known.name);
	const createMutation = api.mutations.useCreateTask();
	return (
		<>
			<PageHeader title="New task" />
			<TaskForm
				initialTags={tag.filter((name) => tagNames.includes(name))}
				submitLabel="Create task"
				pending={createMutation.isPending}
				error={createMutation.error}
				onSubmit={(input) =>
					createMutation.mutate(input, {
						onSuccess: (task) => {
							notifications.show({ message: `Task #${task.id} created`, color: "green" });
							navigate({ to: "/t/$taskId", params: { taskId: task.id } });
						},
					})
				}
			/>
		</>
	);
}
