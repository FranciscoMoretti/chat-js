"use client";

import { hasText } from "@/components/text-value";

import type { SearchRequest } from "@/chatjs/ui/search/use-search";
import { SearchPanel } from "@/chatjs/ui/search/search";
import { useTRPC, useTRPCClient } from "@/trpc/react";
import { SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import React, { useEffect, useState, useSyncExternalStore } from "react";
import type { JSX as ReactJSX } from "react";

import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSidebar } from "@/components/ui/sidebar";
import { SearchSurface } from "@/chatjs/plugins/search/search-surface";

const SearchResults = ({
  onSelect,
  onClose,
  ownerId,
}: {
  readonly onSelect: (id: string) => void;
  readonly onClose: () => void;
  readonly ownerId: string;
}): ReactJSX.Element => {
  const trpc = useTRPC();
  const client = useTRPCClient();
  type MatchCursor = NonNullable<
    Parameters<typeof client.search.query.query>[0]["cursor"]
  >;
  type RecentCursor = NonNullable<
    NonNullable<Parameters<typeof client.eve.list.query>[0]>["cursor"]
  >;
  return (
    <SearchPanel
      scope={[...trpc.eve.list.pathKey(), ownerId]}
      search={async ({ query, cursor, signal }: SearchRequest<MatchCursor>) =>
        await client.search.query.query(
          { ownerScope: ownerId, search: query, cursor },
          { signal }
        )
      }
      recent={async ({ cursor, signal }: SearchRequest<RecentCursor>) => {
        const page = await client.eve.list.query(
          { ownerScope: ownerId, cursor },
          { signal }
        );
        return {
          items: page.items
            .filter((item) => item.state === "bound")
            .map((item) => ({
              id: item.id,
              branchId: item.branchId ?? item.id,
              title: item.title,
              excerpt: "",
            })),
          nextCursor: page.nextCursor,
        };
      }}
      onSelect={({ branchId }) => {
        onSelect(branchId);
      }}
      onClose={onClose}
    />
  );
};

const searchShortcut = () => {
  if (navigator.platform.toUpperCase().includes("MAC")) {
    return "Cmd+K";
  }
  return "Ctrl+K";
};

const unsubscribePlatform = (): null => null;
const subscribePlatform = () => unsubscribePlatform;

const serverShortcut = (): string => "Ctrl+K";

export const EveSearchChats = ({
  ownerId,
  onChatSelect,
}: {
  readonly ownerId?: string;
  readonly onChatSelect?: (id: string) => void;
}): ReactJSX.Element => {
  const shortcut = useSyncExternalStore(
    subscribePlatform,
    searchShortcut,
    serverShortcut
  );
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { setOpenMobile } = useSidebar();
  useEffect(() => {
    const down = (
      event: Readonly<
        Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "preventDefault">
      >
    ): void => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    document.addEventListener("keydown", down, true);
    return (): void => {
      document.removeEventListener("keydown", down, true);
    };
  }, []);
  return (
    <SearchSurface
      open={open}
      onOpenChange={setOpen}
      trigger={
        <>
          <SearchIcon className="size-4" />
          <span>Search chats</span>
          <span className="text-muted-foreground ml-auto text-xs">
            {shortcut}
          </span>
        </>
      }
    >
      <DialogContent
        className="overflow-hidden p-0 max-md:z-[51]"
        showCloseButton={!hasText(ownerId)}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Search chats</DialogTitle>
          <DialogDescription>
            Search your conversation history.
          </DialogDescription>
        </DialogHeader>
        {open && !hasText(ownerId) && (
          <p className="text-muted-foreground p-4 text-sm">
            Start a chat to see your conversation history.
          </p>
        )}
        {open && hasText(ownerId) && (
          <SearchResults
            key={ownerId}
            ownerId={ownerId}
            onClose={() => {
              setOpen(false);
            }}
            onSelect={(id) => {
              setOpen(false);
              setOpenMobile(false);
              if (onChatSelect) {
                onChatSelect(id);
              } else {
                router.push(`/chat/${id}`);
              }
            }}
          />
        )}
      </DialogContent>
    </SearchSurface>
  );
};
