"use client";

import type { ComponentProps } from "react";
import { installedAppPlugins } from "@/chatjs/generated/installed-app-ui";
import { Plugins } from "@/chatjs/core/ui/slots";
import { FactoryBoard } from "@/components/factory-board/factory-board";
import { useAccountControl } from "@/components/sidebar-user-nav";
import { notifyBoardEvent } from "@/lib/workspace/notifications";
import { SessionProvider } from "@/providers/session-provider";

type InstalledBoardProps = Pick<ComponentProps<typeof FactoryBoard>, "initialLocation" | "channelPrefix" | "name" | "directUploads">;

const SignedInBoard = (props: InstalledBoardProps) => {
  const account = useAccountControl();
  const userId = account.user?.id;
  return (
    <FactoryBoard
      {...props}
      account={account}
      onBoardEvent={(data, actor, board, signal) => {
        if (userId) void notifyBoardEvent(data, userId, actor, board, signal);
      }}
    />
  );
};

export const InstalledBoard = (props: InstalledBoardProps) => (
  <SessionProvider>
    <Plugins plugins={installedAppPlugins}>
      <SignedInBoard {...props} />
    </Plugins>
  </SessionProvider>
);
