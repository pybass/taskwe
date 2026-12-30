import { ActionIcon, Button, Checkbox, Group, Input, Modal, ScrollArea, Stack, Text, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useDebouncedValue } from "@mantine/hooks";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { COMMON_ICONS, type IconDrawing, NewTagGroup, type TagGroup } from "#shared/models/tag.ts";
import { api } from "@/api/index.ts";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
import { IconSvg } from "@/components/IconSvg.tsx";
import { zodResolver } from "@/utils/form.ts";

type Props = {
	/** The group to edit; none for a new one. */
	group?: TagGroup;
	opened: boolean;
	onClose: () => void;
	pending: boolean;
	error: Error | null;
	onSubmit: (input: NewTagGroup) => void;
};

/**
 * A search over the icons, the common ones before a word is typed, each a button, the picked one filled. The picked icon
 * stands first when the search does not find it. `initial` has no drawing for a new group, whose icon is a common one.
 */
function IconField({
	initial,
	onChange,
}: {
	initial: { name: string; drawing: IconDrawing | null };
	onChange: (name: string) => void;
}) {
	const [picked, setPicked] = useState(initial);
	const [words, setWords] = useState("");
	const [query] = useDebouncedValue(words.trim(), 200);
	// The last icons stay while the next ones load, so the grid does not blink on every letter.
	const { data: found, error } = useQuery({ ...api.queries.searchIcons(query), placeholderData: keepPreviousData });
	const { data: common } = useQuery(api.queries.searchIcons(""));
	const { name } = picked;
	const drawing = picked.drawing ?? common?.find((icon) => icon.name === name)?.drawing;
	const pickedFound = found?.some((icon) => icon.name === name) ?? false;
	const icons = [...(drawing === undefined || pickedFound ? [] : [{ name, drawing }]), ...(found ?? [])];
	return (
		<Input.Wrapper label="Icon" description={`Every tag of the group shows it. Picked: ${name}.`}>
			<TextInput
				placeholder="Find an icon in English, such as fire"
				autoComplete="off"
				my="xs"
				maxLength={100}
				value={words}
				onChange={(event) => setWords(event.currentTarget.value)}
				// Enter here would send the form.
				onKeyDown={(event) => {
					if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) event.preventDefault();
				}}
			/>
			<ScrollArea.Autosize mah={200} type="auto">
				<Group gap={4}>
					{icons.map((icon) => (
						<ActionIcon
							key={icon.name}
							size="lg"
							variant={icon.name === name ? "filled" : "subtle"}
							color={icon.name === name ? undefined : "gray"}
							title={icon.name}
							onClick={() => {
								setPicked(icon);
								onChange(icon.name);
							}}
						>
							<IconSvg drawing={icon.drawing} size={20} stroke={1.5} />
						</ActionIcon>
					))}
				</Group>
			</ScrollArea.Autosize>
			{found?.length === 0 && (
				<Text size="sm" c="dimmed">
					No such icon
				</Text>
			)}
			<ErrorMessage error={error} />
		</Input.Wrapper>
	);
}

/** The fields of a group, mounted only while the modal is open, so every opening starts fresh. */
function TagGroupForm({ group, pending, error, onSubmit }: Omit<Props, "opened" | "onClose">) {
	const groups = api.cache.useTagGroups();
	// A new group starts with a common icon no other group has, while there is one.
	const form = useForm({
		mode: "uncontrolled",
		initialValues: {
			name: group?.name ?? "",
			icon: group?.icon ?? COMMON_ICONS.find((icon) => !groups.some((other) => other.icon === icon)) ?? "flame",
			onePerTask: group?.onePerTask ?? false,
			clearOnClose: group?.clearOnClose ?? false,
		},
		validate: zodResolver(NewTagGroup),
	});
	return (
		<form onSubmit={form.onSubmit(onSubmit)}>
			<Stack>
				<TextInput label="Name" autoComplete="off" data-autofocus {...form.getInputProps("name")} />
				<IconField
					initial={{ name: form.getInitialValues().icon, drawing: group?.drawing ?? null }}
					onChange={(icon) => form.setFieldValue("icon", icon)}
				/>
				<Checkbox
					key={form.key("onePerTask")}
					label="One tag per task"
					description="A tag of the group added to a task takes the group's other tags off it."
					{...form.getInputProps("onePerTask", { type: "checkbox" })}
				/>
				<Checkbox
					key={form.key("clearOnClose")}
					label="Clear on close"
					description="Closing a task takes the group's tags off it."
					{...form.getInputProps("clearOnClose", { type: "checkbox" })}
				/>
				<ErrorMessage error={error} />
				<Group justify="flex-end">
					<Button type="submit" loading={pending}>
						{group === undefined ? "Create group" : "Save"}
					</Button>
				</Group>
			</Stack>
		</form>
	);
}

/** The modal to create or edit a group of tags. The button owns the write: it gets the values and does the toast and the close. */
export function TagGroupModal({ opened, onClose, ...formProps }: Props) {
	return (
		<Modal opened={opened} onClose={onClose} title={formProps.group === undefined ? "New group" : "Edit group"}>
			<TagGroupForm {...formProps} />
		</Modal>
	);
}
