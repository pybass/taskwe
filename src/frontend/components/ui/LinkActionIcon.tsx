import { ActionIcon, type ActionIconProps } from "@mantine/core";
import { createLink } from "@tanstack/react-router";
import type { Ref } from "react";

type MantineActionIconProps = Omit<ActionIconProps, "component"> & { ref?: Ref<HTMLAnchorElement>; title?: string };

const MantineActionIcon = (props: MantineActionIconProps) => <ActionIcon component="a" {...props} />;

/** A router `Link` that looks like a Mantine `ActionIcon`, made like `LinkButton`. */
export const LinkActionIcon = createLink(MantineActionIcon);
