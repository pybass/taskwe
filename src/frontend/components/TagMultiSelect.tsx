import { Group, MultiSelect, type MultiSelectProps, Pill } from "@mantine/core";
import { api } from "@/api/index.ts";
import { TagDot } from "@/components/TagBadge.tsx";

type Props = Omit<MultiSelectProps, "data" | "renderOption" | "renderPill"> & {
	/** The names to offer, in the order shown. A name the list does not have gets the grey dot. */
	names: string[];
};

/** A tag picker: each option and each chosen pill carries the tag's dot, as the badge does. */
export function TagMultiSelect({ names, ...props }: Props) {
	const tags = api.cache.useTags();
	const colorOf = (name: string) => tags.find((tag) => tag.name === name)?.color ?? null;
	return (
		<MultiSelect
			data={names}
			renderOption={({ option }) => (
				<Group gap={8} wrap="nowrap">
					<TagDot color={colorOf(option.value)} />
					{option.label}
				</Group>
			)}
			renderPill={({ option, onRemove, disabled }) => (
				<Pill withRemoveButton={!props.readOnly} onRemove={onRemove} disabled={disabled}>
					<Group gap={6} wrap="nowrap" component="span" display="inline-flex">
						<TagDot color={colorOf(String(option.value))} />
						{option.label}
					</Group>
				</Pill>
			)}
			{...props}
		/>
	);
}
