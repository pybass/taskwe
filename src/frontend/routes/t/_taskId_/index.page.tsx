import { Grid, Stack, Text, Title } from "@mantine/core";
import { IconCircleCheck } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, rootRouteId, stripSearchParams, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { hasTaskRole } from "#shared/models/task.ts";
import { api } from "@/api/index.ts";
import { Markdown } from "@/components/task/Markdown.tsx";
import { ApiError } from "@/lib/httpClient.ts";
import { useActivityOrder } from "./-local/ActivityMenu.tsx";
import { ComposerFold } from "./-local/ComposerFold.tsx";
import { pendingRemovals } from "./-local/DoneRemoval.tsx";
import { TaskActivity } from "./-local/TaskActivity.tsx";
import { type ChecklistTicks, pendingTicks, TaskChecklist } from "./-local/TaskChecklist.tsx";
import { TaskProperties } from "./-local/TaskProperties.tsx";
import { type CommentEdit, TaskUpdateForm } from "./-local/TaskUpdateForm.tsx";
import "./task-page.css";

export const Route = createFileRoute("/_auth/_home/t/$taskId")({
	// `changes` shows the activity's events without a comment; the default keeps them hidden and stays out of the URL.
	// A boolean from a link, "true" from the URL.
	validateSearch: z.object({ changes: z.union([z.boolean(), z.stringbool()]).default(false) }),
	search: { middlewares: [stripSearchParams({ changes: false })] },
	// `$taskId` is a positive integer in the params and links; anything else in the URL is not found.
	params: {
		parse: ({ taskId }) => {
			const result = z.coerce.number().int().positive().safeParse(taskId);
			if (!result.success) throw notFound();
			return { taskId: result.data };
		},
		stringify: ({ taskId }) => ({ taskId: String(taskId) }),
	},
	loader: ({ context, params }) =>
		Promise.all([context.load(api.task.getTask(params.taskId)), context.load(api.event.listTaskEvents(params.taskId))]),
	// A link from one task to another stays in this route, so the page with its form must get a new instance.
	remountDeps: ({ params }) => params,
	component: TaskPage,
});

function TaskPage() {
	const { taskId } = Route.useParams();
	const { changes } = Route.useSearch();
	const navigate = useNavigate();
	const taskQuery = useSuspenseQuery(api.task.getTask(taskId));
	// The loader shows a cached copy and the refetch behind it may find the user taken off the task: the page then
	// stops showing the copy, which the failed refetch keeps. Offline the refetch fails otherwise, and the copy stays.
	if (taskQuery.error instanceof ApiError && (taskQuery.error.code === "forbidden" || taskQuery.error.code === "not_found")) {
		throw notFound({ routeId: rootRouteId });
	}
	const task = taskQuery.data;
	const currentUser = api.auth.useCurrentUser();
	const events = useSuspenseQuery(api.event.listTaskEvents(task.id)).data;
	const [order, setOrder] = useActivityOrder();
	// The drafts of the update form that start on the page: the checklist's unsent ticks, the dones marked for removal,
	// and the comment a pencil loaded into the box. The page shows them and the form sends them.
	const [ticks, setTicks] = useState<ChecklistTicks>(new Map());
	const [removedDones, setRemovedDones] = useState<number[]>([]);
	const [commentEdit, setCommentEdit] = useState<CommentEdit | null>(null);
	// A sent update clears the form and these drafts, so what is typed or clicked while it is on its way would be lost.
	const updating = api.task.useIsUpdatingTask(task.id);
	// Whether the form's box holds text the user would lose: a pencil asks before it replaces it.
	const boxDirty = useRef(false);
	// Showing the events reads them: the user's notifications on the task go, up to the newest event shown. Keyed on
	// that id, so an event arriving while the page is open is marked too.
	const markReadMutation = api.task.useMarkTaskRead(task.id);
	const newestEventId = events.at(-1)?.id;
	useEffect(() => {
		if (newestEventId !== undefined) markReadMutation.mutate({ upToEventId: newestEventId });
	}, [newestEventId, markReadMutation.mutate]);
	// The page hides what the role cannot do; the API enforces it.
	const edits = hasTaskRole(currentUser, task, "editor");
	const editComment = (number: number, body: string) => {
		if (boxDirty.current && !window.confirm("Replace the text in the comment box?")) return;
		setCommentEdit({ number, body });
	};
	return (
		<>
			{/* A closed task's heading recedes like its row in a list: dimmed, with the check before the title. */}
			<Title order={2} mt="md" mb="xl" maw={900} c={task.closedAt === null ? undefined : "dimmed"}>
				<Text span inherit c="dimmed" fw={400}>
					#{task.id}
				</Text>{" "}
				{task.closedAt !== null && <IconCircleCheck size="0.8em" className="task-page-closed-icon" />}
				{task.title}
			</Title>
			<Grid gap="xl">
				{/* On a phone the properties come first, so they stay in reach; wider, they sit right of the body, which
				    stops at a reading width so the spare room goes to the right end. `maw` replaces the column's own limit, so
				    on a phone it keeps the column within the screen. */}
				<Grid.Col span={{ base: 12, sm: "auto" }} order={{ base: 2, sm: 1 }} maw={{ base: "100%", sm: 760 }}>
					<Stack gap="xl" inert={updating} className="task-page-content">
						{/* The description is the task's own text, not a message: no author, and nothing when empty. The title and
						    the description are edited through the form's "Change" menu; its versions open from the change line. */}
						{task.body !== "" && <Markdown fz="sm">{task.body}</Markdown>}
						<TaskChecklist task={task} ticks={ticks} onTicks={edits ? setTicks : undefined} />
						<TaskActivity
							task={task}
							composer={
								edits ? (
									<ComposerFold
										open={
											pendingTicks(task, ticks).length > 0 ||
											pendingRemovals(task, removedDones).length > 0 ||
											commentEdit !== null
										}
									>
										{({ onTouched, onSent }) => (
											<TaskUpdateForm
												task={task}
												ticks={ticks}
												onTicks={setTicks}
												removedDones={removedDones}
												onRemovedDones={setRemovedDones}
												commentEdit={commentEdit}
												onCommentEdit={setCommentEdit}
												onBoxDirty={(dirty) => {
													boxDirty.current = dirty;
												}}
												onTouched={onTouched}
												onSent={onSent}
											/>
										)}
									</ComposerFold>
								) : undefined
							}
							edits={edits}
							removals={edits && task.closedAt === null ? { removed: removedDones, onRemoved: setRemovedDones } : undefined}
							editingComment={commentEdit?.number ?? null}
							onEditComment={editComment}
							order={order}
							onOrder={setOrder}
							showChanges={changes}
							// The filter stays on this page and keeps the form's draft, so the form's leave guard does not ask.
							onShowChanges={(value) =>
								navigate({ to: "/t/$taskId", params: { taskId }, search: { changes: value }, ignoreBlocker: true })
							}
						/>
					</Stack>
				</Grid.Col>
				<Grid.Col span={{ base: 12, sm: "content" }} order={{ base: 1, sm: 2 }}>
					<TaskProperties task={task} />
				</Grid.Col>
			</Grid>
		</>
	);
}
