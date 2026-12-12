import { Checkbox, Group, ScrollArea, Stack, Text, TextInput } from "@mantine/core";
import { useState } from "react";
import { api } from "@/api/index.ts";
import { TagDot } from "./TagDot.tsx";

type Props = {
	/** The names to offer, in the order shown. A name the tag list does not have shows without a dot. */
	names: string[];
	value: string[];
	onChange: (names: string[]) => void;
};

/**
 * Tags picked from a long list, for a popover: a search box over a scrolled column of checkboxes. The box carries
 * `data-autofocus`, so a popover that traps the focus puts it there. Enter ticks or unticks the first match and clears
 * the search, so a tag is picked by typing alone.
 */
export function TagChecklist({ names, value, onChange }: Props) {
	const tags = api.cache.useTags();
	const [query, setQuery] = useState("");
	const found = names.filter((name) => name.toLowerCase().includes(query.trim().toLowerCase()));
	return (
		<>
			<TextInput
				placeholder="Find a tag"
				autoComplete="off"
				data-autofocus
				mb="xs"
				value={query}
				onChange={(event) => setQuery(event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.key !== "Enter" || event.metaKey || event.ctrlKey) return;
					event.preventDefault();
					const first = found[0];
					if (first === undefined) return;
					onChange(value.includes(first) ? value.filter((name) => name !== first) : [...value, first]);
					setQuery("");
				}}
			/>
			<ScrollArea.Autosize mah={280} type="auto">
				<Checkbox.Group value={value} onChange={onChange}>
					<Stack gap="xs" pb={2}>
						{found.map((name) => (
							<Checkbox
								key={name}
								value={name}
								label={
									<Group component="span" gap={6} wrap="nowrap">
										<TagDot color={tags.find((tag) => tag.name === name)?.color ?? null} />
										{name}
									</Group>
								}
							/>
						))}
						{found.length === 0 && (
							<Text size="sm" c="dimmed">
								No such tag
							</Text>
						)}
					</Stack>
				</Checkbox.Group>
			</ScrollArea.Autosize>
		</>
	);
}
