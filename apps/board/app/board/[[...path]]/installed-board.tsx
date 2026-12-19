"use client";

import type { ComponentProps } from "react";
import { BoardPlugins } from "@/components/board/plugins";
import { Board } from "@/components/board/board";
import { useAccountControl } from "@/components/sidebar-user-nav";
import { SessionProvider } from "@/providers/session-provider";

type InstalledBoardProps = Pick<
  ComponentProps<typeof Board>,
  "initialLocation" | "channelPrefix" | "name" | "directUploads"
>;

const SignedInBoard = (props: InstalledBoardProps) => {
  const account = useAccountControl();
  return <Board {...props} account={account} userId={account.user?.id} />;
};

export const InstalledBoard = (props: InstalledBoardProps) => (
  <SessionProvider>
    <BoardPlugins>
      <SignedInBoard {...props} />
    </BoardPlugins>
  </SessionProvider>
);
