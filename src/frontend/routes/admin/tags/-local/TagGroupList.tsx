import {
	type CollisionDetection,
	closestCenter,
	DndContext,
	type DraggableSyntheticListeners,
	DragOverlay,
	PointerSensor,
	type UniqueIdentifier,
	useDroppable,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ActionIcon, Group, Paper, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconGripVertical, IconTag } from "@tabler/icons-react";
import { type ReactNode, type Ref, useState } from "react";
import type { Tag, TagGroup } from "#shared/models/tag.ts";
import { api } from "@/api/index.ts";
import { DeleteButton } from "@/components/DeleteButton.tsx";
import { TagGroupMark, TagMark } from "@/components/TagMarks.tsx";
import { EditTagButton } from "./EditTagButton.tsx";
import { EditTagGroupButton } from "./EditTagGroupButton.tsx";
import { NewTagButton } from "./NewTagButton.tsx";
import "./tag-group-list.css";

/** The key of the section of the tags with no group: no group has an empty name. */
const NO_GROUP = "";

/** The names on the page while a drag moves them: the groups in their order, and the tags of each section by its key. */
type Layout = { groups: string[]; tags: Record<string, string[]> };

// A group and a tag may have the same name, so the id of a dragged thing carries its kind.

/** The drag id of the section of the group `name`, or of the section with no group for `NO_GROUP`. */
const groupId = (name: string) => `group:${name}`;
/** The drag id of the row of the tag `name`. */
const tagId = (name: string) => `tag:${name}`;
/** Whether `id` stands for a section, not for the row of a tag. */
const isGroupId = (id: UniqueIdentifier) => String(id).startsWith("group:");
/** The name of the group or the tag that `id` stands for. */
const nameOf = (id: UniqueIdentifier) => String(id).slice(String(id).indexOf(":") + 1);

/** The names as the server has them. */
function layoutOf(groups: TagGroup[], tags: Tag[]): Layout {
	const keys = [...groups.map((group) => group.name), NO_GROUP];
	return {
		groups: groups.map((group) => group.name),
		tags: Object.fromEntries(
			keys.map((key) => [key, tags.filter((tag) => (tag.groupName ?? NO_GROUP) === key).map((tag) => tag.name)]),
		),
	};
}

/** The key of the section that `id` is, or that holds the tag `id`. */
function sectionOf(layout: Layout, id: UniqueIdentifier): string | undefined {
	if (isGroupId(id)) return nameOf(id);
	return Object.keys(layout.tags).find((key) => layout.tags[key]?.includes(nameOf(id)));
}

/** The handle that starts a drag; a finger on it drags the row instead of scrolling the page. */
function Grip({ ref, listeners }: { ref?: Ref<HTMLButtonElement>; listeners?: DraggableSyntheticListeners }) {
	return (
		<ActionIcon ref={ref} {...listeners} className="tag-group-list-grip" variant="subtle" color="gray">
			<IconGripVertical size={16} />
		</ActionIcon>
	);
}

/** One tag: its grip, its mark, an edit and a delete. A locked row cannot be dragged. */
function TagRow({ tag, locked }: { tag: Tag; locked: boolean }) {
	const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } = useSortable({
		id: tagId(tag.name),
		disabled: locked,
	});
	const deleteMutation = api.mutations.useDeleteTag();
	return (
		<div
			ref={setNodeRef}
			className="tag-group-list-row"
			data-dragging={isDragging || undefined}
			// Up and down only: the list is one column.
			style={{ transform: transform === null ? undefined : `translate3d(0, ${transform.y}px, 0)`, transition }}
		>
			<Grip ref={setActivatorNodeRef} listeners={listeners} />
			<TagMark name={tag.name} />
			<Group gap={4} ml="auto" wrap="nowrap">
				<EditTagButton tag={tag} />
				<DeleteButton
					title="Delete tag"
					message={`Delete the tag "${tag.name}"? The tasks keep the name, in grey.`}
					onConfirm={() =>
						deleteMutation.mutate(tag.name, {
							onSuccess: () => notifications.show({ message: "Tag deleted", color: "green" }),
							onError: (error) => notifications.show({ message: error.message, color: "red" }),
						})
					}
				/>
			</Group>
		</div>
	);
}

/** The tags of one section in their order, or a line that says where a dragged tag may go. */
function TagRows({ names, empty, locked }: { names: string[]; empty: string; locked: boolean }) {
	const tags = api.cache.useTags();
	return (
		<SortableContext items={names.map(tagId)} strategy={verticalListSortingStrategy}>
			{names.length === 0 ? (
				<Text className="tag-group-list-empty" c="dimmed" size="sm">
					{empty}
				</Text>
			) : (
				// A name the list no longer has, such as a tag another admin deleted during the drag, gets no row.
				tags
					.filter((tag) => names.includes(tag.name))
					.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name))
					.map((tag) => <TagRow key={tag.name} tag={tag} locked={locked} />)
			)}
		</SortableContext>
	);
}

/** The heading of a section: what it is, the number of its tags, then the rules of a group, and its buttons. */
function Heading({
	grip,
	mark,
	count,
	rules = [],
	children,
}: {
	grip: ReactNode;
	mark: ReactNode;
	count: number;
	rules?: string[];
	children: ReactNode;
}) {
	return (
		<div className="tag-group-list-heading">
			{grip}
			<Text span fw={600}>
				{mark}
			</Text>
			<Text span size="xs" c="dimmed">
				{[count === 1 ? "1 tag" : `${count} tags`, ...rules].join(" · ")}
			</Text>
			<Group gap={4} ml="auto" wrap="nowrap">
				{children}
			</Group>
		</div>
	);
}

/** One group with its tags under it; the grip of the heading drags the whole section, unless it is locked. */
function GroupSection({ group, names, locked }: { group: TagGroup; names: string[]; locked: boolean }) {
	const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } = useSortable({
		id: groupId(group.name),
		disabled: locked,
	});
	const deleteMutation = api.mutations.useDeleteTagGroup();
	return (
		<div
			ref={setNodeRef}
			className="tag-group-list-section"
			data-dragging={isDragging || undefined}
			style={{ transform: transform === null ? undefined : `translate3d(0, ${transform.y}px, 0)`, transition }}
		>
			<Heading
				grip={<Grip ref={setActivatorNodeRef} listeners={listeners} />}
				mark={<TagGroupMark name={group.name} />}
				count={names.length}
				rules={[...(group.onePerTask ? ["one per task"] : []), ...(group.clearOnClose ? ["cleared on close"] : [])]}
			>
				<NewTagButton groupName={group.name} />
				<EditTagGroupButton group={group} />
				<DeleteButton
					title="Delete group"
					message={`Delete the group "${group.name}"? Its tags stay, with no group.`}
					onConfirm={() =>
						deleteMutation.mutate(group.name, {
							onSuccess: () => notifications.show({ message: "Group deleted", color: "green" }),
							onError: (error) => notifications.show({ message: error.message, color: "red" }),
						})
					}
				/>
			</Heading>
			<TagRows names={names} empty="No tags yet. Add one, or drag a tag here." locked={locked} />
		</div>
	);
}

/** The tags with no group, always the last section, so a tag can be added there or dragged out of its group. */
function NoGroupSection({ names, locked }: { names: string[]; locked: boolean }) {
	const { setNodeRef } = useDroppable({ id: groupId(NO_GROUP) });
	return (
		<div ref={setNodeRef} className="tag-group-list-section">
			<Heading
				// A grip nobody sees keeps the heading in line with the groups'.
				grip={<ActionIcon variant="transparent" style={{ visibility: "hidden" }} />}
				mark={
					<Group component="span" gap={4} wrap="nowrap" display="inline-flex">
						<IconTag size="1em" stroke={1.5} color="var(--mantine-color-gray-4)" />
						No group
					</Group>
				}
				count={names.length}
			>
				<NewTagButton groupName={null} />
			</Heading>
			<TagRows names={names} empty="No tags here. Drag a tag here to take it out of its group." locked={locked} />
		</div>
	);
}

/**
 * The tags by group, the one place that shows the groups: each group is a heading with its tags under it, then the tags
 * with no group. A grip drags a tag within its group or into another section, and a group among the groups; the drop
 * saves the new order. While a drag or its save goes on, the page shows the names as dragged, then the server's again.
 * No drag starts during a save: it would start from the order before that save.
 */
export function TagGroupList() {
	const groups = api.cache.useTagGroups();
	const tags = api.cache.useTags();
	const orderTags = api.mutations.useOrderTags();
	const orderGroups = api.mutations.useOrderTagGroups();
	const sensors = useSensors(useSensor(PointerSensor));
	const [dragged, setDragged] = useState<Layout | null>(null);
	const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
	const saved = layoutOf(groups, tags);
	const layout = dragged ?? saved;
	const namesOf = (key: string) => layout.tags[key] ?? [];
	const locked = orderTags.isPending || orderGroups.isPending;
	// A dragged tag lands among the tags, or in a section that has none. A dragged group takes the place of the group
	// under the pointer, or of the nearest one above or below it: its own section while the pointer has not left it.
	const collisionDetection: CollisionDetection = (args) => {
		if (!isGroupId(args.active.id)) {
			return closestCenter({
				...args,
				droppableContainers: args.droppableContainers.filter(({ id }) => !isGroupId(id) || namesOf(nameOf(id)).length === 0),
			});
		}
		const y = args.pointerCoordinates?.y ?? args.collisionRect.top;
		const away = (id: UniqueIdentifier) => {
			const rect = args.droppableRects.get(id);
			return rect === undefined ? Number.POSITIVE_INFINITY : Math.max(rect.top - y, y - rect.bottom, 0);
		};
		const [nearest] = args.droppableContainers
			.filter(({ id }) => isGroupId(id) && id !== groupId(NO_GROUP))
			.sort((a, b) => away(a.id) - away(b.id));
		return nearest === undefined ? [] : [{ id: nearest.id }];
	};
	const done = () => setDragged(null);
	const onError = (error: Error) => notifications.show({ message: error.message, color: "red" });
	return (
		<DndContext
			sensors={sensors}
			collisionDetection={collisionDetection}
			onDragStart={({ active }) => {
				setActiveId(active.id);
				setDragged(saved);
			}}
			onDragCancel={() => {
				setActiveId(null);
				done();
			}}
			// A tag over another section moves into it at once, so the rows there make room for it.
			onDragOver={({ active, over }) => {
				if (dragged === null || over === null || isGroupId(active.id) || over.id === active.id) return;
				const from = sectionOf(dragged, active.id);
				const to = sectionOf(dragged, over.id);
				if (from === undefined || to === undefined || from === to) return;
				const name = nameOf(active.id);
				const target = dragged.tags[to] ?? [];
				const overIndex = isGroupId(over.id) ? -1 : target.indexOf(nameOf(over.id));
				const top = active.rect.current.translated?.top;
				const index =
					overIndex === -1 ? target.length : overIndex + (top !== undefined && top > over.rect.top + over.rect.height ? 1 : 0);
				setDragged({
					...dragged,
					tags: {
						...dragged.tags,
						[from]: (dragged.tags[from] ?? []).filter((other) => other !== name),
						[to]: [...target.slice(0, index), name, ...target.slice(index)],
					},
				});
			}}
			onDragEnd={({ active, over }) => {
				setActiveId(null);
				if (dragged === null) return;
				if (isGroupId(active.id)) {
					const from = dragged.groups.indexOf(nameOf(active.id));
					const to = over === null ? -1 : dragged.groups.indexOf(nameOf(over.id));
					if (from === -1 || to === -1 || from === to) return done();
					const names = arrayMove(dragged.groups, from, to);
					setDragged({ ...dragged, groups: names });
					return orderGroups.mutate({ names }, { onError, onSettled: done });
				}
				const key = sectionOf(dragged, active.id);
				if (key === undefined) return done();
				const moved = dragged.tags[key] ?? [];
				const to = over === null || isGroupId(over.id) ? -1 : moved.indexOf(nameOf(over.id));
				const names = to === -1 ? moved : arrayMove(moved, moved.indexOf(nameOf(active.id)), to);
				const before = saved.tags[key] ?? [];
				if (names.length === before.length && names.every((name, index) => name === before[index])) return done();
				setDragged({ ...dragged, tags: { ...dragged.tags, [key]: names } });
				orderTags.mutate({ groupName: key === NO_GROUP ? null : key, names }, { onError, onSettled: done });
			}}
		>
			<Paper withBorder style={{ overflow: "hidden" }}>
				<SortableContext items={layout.groups.map(groupId)} strategy={verticalListSortingStrategy}>
					{layout.groups.flatMap((name) => {
						const group = groups.find((entry) => entry.name === name);
						return group === undefined ? [] : [<GroupSection key={name} group={group} names={namesOf(name)} locked={locked} />];
					})}
				</SortableContext>
				<NoGroupSection names={namesOf(NO_GROUP)} locked={locked} />
			</Paper>
			<DragOverlay>
				{activeId !== null && (
					<div className={`tag-group-list-overlay ${isGroupId(activeId) ? "tag-group-list-heading" : "tag-group-list-row"}`}>
						<Grip />
						{isGroupId(activeId) ? (
							<Text span fw={600}>
								<TagGroupMark name={nameOf(activeId)} />
							</Text>
						) : (
							<TagMark name={nameOf(activeId)} />
						)}
					</div>
				)}
			</DragOverlay>
		</DndContext>
	);
}
