import { Drawer, Title, type TitleProps, UnstyledButton, useMatches } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconChevronDown } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { HomeMenu } from "./HomeMenu.tsx";
import "./home-title.css";

/**
 * The title of a home page, its parts in a row. From `sm` a plain heading beside the menu column. Below `sm`, where
 * the layout has no menu column, the heading is a smaller button with a chevron that opens the menu in a sheet from
 * the bottom; an item's click closes it.
 */
export function HomeTitle({ children, mb }: { children: ReactNode; mb?: TitleProps["mb"] }) {
	// Read synchronously, so a desktop page never flashes the button.
	const phone = useMatches({ base: true, sm: false }, { getInitialValueInEffect: false });
	const [opened, { open, close }] = useDisclosure(false);
	if (!phone)
		return (
			<Title order={2} mb={mb} className="home-title">
				{children}
			</Title>
		);
	return (
		<>
			{/* Smaller than on a desktop: under the wordmark, a large title would outweigh the tasks it names. */}
			<Title order={2} mb={mb} fz="xl">
				<UnstyledButton className="home-title home-title-button" onClick={open}>
					{children}
					<IconChevronDown size={18} stroke={2.2} className="home-title-chevron" />
				</UnstyledButton>
			</Title>
			<Drawer
				opened={opened}
				onClose={close}
				position="bottom"
				withCloseButton={false}
				// Trapping focus moves it to the first item, which then shows the focus ring on a tap.
				trapFocus={false}
				classNames={{ content: "home-title-sheet" }}
			>
				<HomeMenu sheet onNavigate={close} />
			</Drawer>
		</>
	);
}
