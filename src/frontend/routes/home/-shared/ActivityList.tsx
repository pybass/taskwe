import { Text } from "@mantine/core";
import type { ActivityEntry } from "#shared/event.ts";
import { ChangeSentence } from "@/components/ChangeSentence.tsx";
import { CustomLink } from "@/components/CustomLink.tsx";
import { Markdown } from "@/components/Markdown.tsx";
import { TagMarks } from "@/components/TagMarks.tsx";
import { TaskTitle } from "@/components/TaskTitle.tsx";
import { Username } from "@/components/Username.tsx";
import { formatShortDate } from "@/utils/format.ts";
import "./activity-list.css";

/** The first ten lines of a markdown text and whether more follow; "" for an empty text. */
function preview(text: string): { text: string; cut: boolean } {
	const lines = text.trim().split("\n");
	return { text: lines.slice(0, 10).join("\n"), cut: lines.length > 10 };
}

/** The text an event added, for the excerpt under its line: the description or the comment as written by that action. */
function addedText({ changes }: ActivityEntry["event"]): string {
	switch (changes.action) {
		case "created":
			return changes.body;
		case "updated":
			return changes.commentAdded?.body ?? changes.body?.to ?? "";
		case "commentUpdated":
			return changes.body.to;
		default:
			return "";
	}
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
					<span style={{ fontSize: "var(--mantine-font-size-sm)" }}>
						<TagMarks tags={task.tags} />
					</span>
				</span>
			</div>
			{entries.map((entry) => {
				const { text, cut } = preview(addedText(entry.event));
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
									{cut && (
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
	const groups = new Map<number, ActivityEntry[]>();
	for (const entry of entries) {
		const group = groups.get(entry.task.id);
		if (group === undefined) groups.set(entry.task.id, [entry]);
		else group.push(entry);
	}
	const blocks = [...groups.values()].flatMap((group): Block[] => {
		const first = group[0];
		return first === undefined ? [] : [{ task: first.task, entries: group }];
	});
	if (blocks.length === 0) return <Text c="dimmed">{empty}</Text>;
	return blocks.map((block) => <TaskBlock key={block.task.id} {...block} />);
}
