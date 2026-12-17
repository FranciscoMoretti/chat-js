"use client";

import type { ComponentProps } from "react";
import { installedAppPlugins } from "@/chatjs/generated/installed-app-ui";
import { Plugins } from "@/chatjs/core/ui/slots";
import { FactoryBoard } from "@/components/factory-board/factory-board";
import { useAccountControl } from "@/components/sidebar-user-nav";
import { SessionProvider } from "@/providers/session-provider";

type InstalledBoardProps = Pick<ComponentProps<typeof FactoryBoard>, "initialLocation" | "channelPrefix" | "name">;

const SignedInBoard = (props: InstalledBoardProps) => {
  return <FactoryBoard {...props} account={useAccountControl()} />;
};

export const InstalledBoard = (props: InstalledBoardProps) => (
  <SessionProvider>
    <Plugins plugins={installedAppPlugins}>
      <SignedInBoard {...props} />
    </Plugins>
  </SessionProvider>
);
