"use client";

import type { ComponentProps } from "react";
import { installedBoardPlugins } from "@/chatjs/generated/installed-board-plugins";
import { installedBoardSearch } from "@/chatjs/generated/installed-board-search";
import { FactoryBoard } from "@/components/factory-board/factory-board";
import { useAccountControl } from "@/components/shared/use-account-control";
import { SessionProvider } from "@/providers/session-provider";

type InstalledBoardProps = Pick<ComponentProps<typeof FactoryBoard>, "initialLocation" | "channelPrefix">;

const SignedInBoard = (props: InstalledBoardProps) =>
  <FactoryBoard {...props} account={useAccountControl()} search={installedBoardSearch} plugins={installedBoardPlugins} />;

export const InstalledBoard = (props: InstalledBoardProps) => (
  <SessionProvider><SignedInBoard {...props} /></SessionProvider>
);
