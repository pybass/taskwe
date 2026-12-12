import { ActionIcon } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import type { Tag } from "#shared/tag.ts";
import { api } from "@/api/index.ts";
import { TagModal } from "./TagModal.tsx";

/** A pencil that opens the tag modal on the tag and saves its changes; `tags` is the tag list, for the position suggestion. */
export function EditTagButton({ tag, tags }: { tag: Tag; tags: Tag[] }) {
	const updateMutation = api.mutations.useUpdateTag(tag.name);
	const [opened, setOpened] = useState(false);
	const close = () => {
		setOpened(false);
		updateMutation.reset();
	};
	return (
		<>
			<ActionIcon variant="subtle" color="gray" onClick={() => setOpened(true)}>
				<IconPencil size={18} />
			</ActionIcon>
			<TagModal
				tags={tags}
				tag={tag}
				opened={opened}
				onClose={close}
				pending={updateMutation.isPending}
				error={updateMutation.error}
				onSubmit={(input) =>
					updateMutation.mutate(input, {
						onSuccess: () => {
							notifications.show({ message: "Tag saved", color: "green" });
							close();
						},
					})
				}
			/>
		</>
	);
}
