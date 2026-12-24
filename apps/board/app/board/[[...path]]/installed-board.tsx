"use client";

import type { ComponentProps } from "react";
import { BoardPlugins } from "@/components/board/plugins";
import { Board } from "@/components/board/board";
import { useAccountControl } from "@/components/sidebar-user-nav";
import { SessionProvider } from "@/providers/session-provider";

type InstalledBoardProps = Pick<
  ComponentProps<typeof Board>,
  "menu" | "initialLocation" | "channelPrefix" | "name" | "directUploads"
>;

const SignedInBoard = (props: InstalledBoardProps) => {
  const account = useAccountControl();
  return (
    <Board
      {...props}
      account={{
        ...account,
        settingsHref: props.menu
          ? `/settings?workspace=${props.menu.active.id}`
          : undefined,
      }}
      userId={account.user?.id}
    />
  );
};

export const InstalledBoard = (props: InstalledBoardProps) => (
  <SessionProvider>
    <BoardPlugins>
      <SignedInBoard {...props} />
    </BoardPlugins>
  </SessionProvider>
);
