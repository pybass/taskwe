import { Text } from "@mantine/core";
import type { ActivityEntry } from "#shared/models/event.ts";
import { ChangeSentence } from "@/components/event/ChangeSentence.tsx";
import { TagMarks } from "@/components/tag/TagMarks.tsx";
import { Markdown } from "@/components/task/Markdown.tsx";
import { TaskTitle } from "@/components/task/TaskTitle.tsx";
import { CustomLink } from "@/components/ui/CustomLink.tsx";
import { Username } from "@/components/user/Username.tsx";
import { formatShortDate } from "@/utils/format.ts";
import "./activity-list.css";

/** The text an event added, for the excerpt under its line: the description or the comment as that write left it. */
function addedText(event: ActivityEntry["event"]): string {
	if (event.kind === "task.created") return event.data.body;
	const { commentAdded, commentEdited, body } = event.data;
	return commentAdded?.body ?? commentEdited?.body.to ?? body?.to ?? "";
}

type Block = { task: ActivityEntry["task"]; entries: ActivityEntry[] };

/**
 * One task of the feed: the title line, with the number in the rail and the title with its tags; then one row per
 * event with its date in the rail: the actor and what changed, and under them the text the change added, quoted, its
 * first ten lines with a note when more follow. On a phone the rail goes and the number and the dates move to the
 * right end of their lines.
 */
function TaskBlock({ task, entries }: Block) {
	return (
		<div className="activity-block">
			<div className="activity-block-head">
				<span className="activity-block-number">#{task.id}</span>
				<span className="activity-block-title">
					<CustomLink to="/t/$taskId" params={{ taskId: task.id }} inherit>
						<TaskTitle task={task} />
					</CustomLink>
					<TagMarks tags={task.tags} />
				</span>
			</div>
			{entries.map((entry) => {
				const lines = addedText(entry.event).trim().split("\n");
				const text = lines.slice(0, 10).join("\n");
				return (
					<div key={entry.event.id} className="activity-block-event">
						<span className="activity-block-date">{formatShortDate(entry.event.createdAt)}</span>
						<div className="activity-block-body">
							<Username username={entry.event.actor} /> <ChangeSentence event={entry.event} brief />
							{text !== "" && (
								<div className="activity-block-quote">
									<Markdown fz="xs" c="dimmed" compact>
										{text}
									</Markdown>
									{lines.length > 10 && (
										<Text size="xs" c="dimmed">
											… the rest is on the task page
										</Text>
									)}
								</div>
							)}
						</div>
					</div>
				);
			})}
		</div>
	);
}

/**
 * The feed: events grouped by task, a block per task with a title line and one row per event, the date in a rail at
 * the left. The entries come newest first, so the tasks stand in the order of their newest event and each block lists
 * its rows newest first.
 */
export function ActivityList({ entries, empty }: { entries: ActivityEntry[]; empty: string }) {
	// Not `Map.groupBy`: iOS before 17.4 lacks it, and the bundle carries no polyfills.
	const blocks = new Map<number, Block>();
	for (const entry of entries) {
		const block = blocks.get(entry.task.id);
		if (block === undefined) blocks.set(entry.task.id, { task: entry.task, entries: [entry] });
		else block.entries.push(entry);
	}
	if (blocks.size === 0) return <Text c="dimmed">{empty}</Text>;
	return [...blocks.values()].map((block) => <TaskBlock key={block.task.id} {...block} />);
}
