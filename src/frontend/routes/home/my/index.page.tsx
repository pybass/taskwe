import { Title } from "@mantine/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";
import type { Task } from "#shared/task.ts";
import { api } from "@/api/index.ts";
import { addDays, today } from "@/utils/format.ts";
import { HomeTaskRow } from "../-shared/HomeTaskRow.tsx";

export const Route = createFileRoute("/_auth/_home/my")({
	// The cached counts decide, so the page opens at once and offline; the auth layout keeps them fresh, and the page
	// leads away itself when its own refetch finds no task.
	beforeLoad: async ({ context }) => {
		const counts = await context.load(api.queries.getTaskCounts());
		if (counts.mine === 0) throw redirect({ to: "/tasks", replace: true });
	},
	loader: ({ context }) => context.load(api.queries.listMyTasks()),
	component: MyTasksPage,
});

/**
 * The user's open tasks as one list. The overdue and the due within 3 days come first, soonest first; the rest by
 * last update, newest first, whatever their due date, so a routine due in months does not sit above the undated for
 * good. The cut is on the browser's day, hence the sort is here and not in the API.
 */
function MyTasksPage() {
	const tasks = [...useSuspenseQuery(api.queries.listMyTasks()).data];
	const day = today();
	const soonDay = addDays(day, 3);
	const dueSoon = ({ dueDate }: Task) => dueDate !== null && dueDate <= soonDay;
	tasks.sort((a, b) => {
		if (dueSoon(a) !== dueSoon(b)) return dueSoon(a) ? -1 : 1;
		// Both due soon: the API's order, by due date. Neither: newest activity first.
		return dueSoon(a) ? 0 : b.updatedAt.localeCompare(a.updatedAt);
	});
	return (
		<>
			<Title order={2} mb="md">
				My tasks
			</Title>
			{tasks.length === 0 ? (
				<Navigate to="/tasks" replace />
			) : (
				<div className="task-list">
					{tasks.map((task) => (
						<HomeTaskRow key={task.id} task={task} day={day} />
					))}
				</div>
			)}
		</>
	);
}
