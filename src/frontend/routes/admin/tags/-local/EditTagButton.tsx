import { ActionIcon } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconPencil } from "@tabler/icons-react";
import type { Tag } from "#shared/models/tag.ts";
import { api } from "@/api/index.ts";
import { TagModal } from "./TagModal.tsx";

/** A pencil that opens the tag modal on the tag and saves its changes. */
export function EditTagButton({ tag }: { tag: Tag }) {
	const updateMutation = api.mutations.useUpdateTag(tag.name);
	const [opened, { open, close }] = useDisclosure(false, { onClose: updateMutation.reset });
	return (
		<>
			<ActionIcon variant="subtle" color="gray" onClick={open}>
				<IconPencil size={18} />
			</ActionIcon>
			<TagModal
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
