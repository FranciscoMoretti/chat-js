"use client";

import type { ComponentProps } from "react";
import { installedAppPlugins } from "@/chatjs/generated/installed-app-ui";
import { Plugins } from "@/chatjs/core/ui/slots";
import { Board } from "@/components/board/board";
import { useAccountControl } from "@/components/sidebar-user-nav";
import { notifyBoardEvent } from "@/lib/workspace/notifications";
import { SessionProvider } from "@/providers/session-provider";

type InstalledBoardProps = Pick<ComponentProps<typeof Board>, "initialLocation" | "channelPrefix" | "name" | "directUploads">;

const SignedInBoard = (props: InstalledBoardProps) => {
  const account = useAccountControl();
  const userId = account.user?.id;
  return (
    <Board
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
