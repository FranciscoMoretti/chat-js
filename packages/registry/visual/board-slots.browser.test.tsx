import { BoardDeliveryControls as Delivery } from "../src/plugins/slack-delivery/apps/board/board.slots";
import { Plugins, slot } from "@/chatjs/core/ui/slots";
import {
  BoardDeliveryControls,
  ThreadSearch,
} from "@/integrations/board/slots";
import { renderRoot, unmountRoot } from "@/tests/visual/primitive-mount";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { takeSnapshot } from "@uiverify/vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import { ThreadSearch as SearchView } from "../src/plugins/search/apps/board/board.slots";
import "../../../apps/chat/tests/visual/sandbox.css";

const flush = async () => {
  await act(async () => {
    await vi.runOnlyPendingTimersAsync();
  });
};

const dialog = () => document.querySelector('[role="dialog"]');
const Search = ({ onLoad }: { readonly onLoad: () => void }) =>
  ThreadSearch.useHasContent() ? (
    <ThreadSearch
      channelPrefix="workspace/"
      selected="docs"
      queryRoot={["board"]}
      shortcuts={[{ id: "inbox", title: "Inbox", open: () => {} }]}
      findReply={async () => await Promise.resolve(null)}
      channels={[
        { path: "docs", label: "Documentation" },
        { path: "web", label: "web" },
      ]}
      loadThreads={async ({ channel, text }) => {
        onLoad();
        if (text === undefined || text === "") {
          throw new Error("Empty queries must stay local");
        }
        return await Promise.resolve({
          threads: [],
          cursor: channel,
          older: channel === "docs" ? "older" : null,
        });
      }}
      onClose={() => {}}
      onSelect={() => {}}
    />
  ) : null;

test("Board mounts the registered search dialog and clears it on removal", async () => {
  const container = document.createElement("main");
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient();
  const onLoad = vi.fn<() => void>();
  const render = async (enabled: boolean) => {
    await renderRoot(
      root,
      <QueryClientProvider client={client}>
        <Plugins
          plugins={
            enabled
              ? [{ id: "search", slots: [slot(ThreadSearch, SearchView)] }]
              : []
          }
        >
          <Search onLoad={onLoad} />
        </Plugins>
      </QueryClientProvider>
    );
  };

  try {
    await render(false);
    expect(dialog()).toBeNull();
    await render(true);
    await expect.poll(() => dialog()?.textContent).toContain("Search Board");
    expect(dialog()?.textContent).toContain("#Documentation");
    await takeSnapshot("board-thread-search");
    const input = page.getByRole("combobox", { name: "Search Board messages" });
    // Advance the query debounce and TanStack notifications inside React's test boundary.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => {
      await input.fill("guide");
    });
    await flush();
    await flush();
    const more = page.getByRole("button", { name: "Search older threads" });
    await expect.element(more).toBeVisible();
    onLoad.mockClear();
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["board"] });
    });
    await flush();
    expect(onLoad).toHaveBeenCalledOnce();
    await act(async () => {
      await page.getByLabelText("Channel").selectOptions("web");
    });
    await flush();
    await expect.element(more).not.toBeInTheDocument();
    await expect
      .element(page.getByText("No matching messages on these pages."))
      .toBeVisible();
    await page.screenshot({ path: "__screenshots__/board-search.png" });
    await render(false);
    await expect.poll(dialog).toBeNull();
  } finally {
    vi.useRealTimers();
    await unmountRoot(root);
    client.clear();
    container.remove();
  }
});

test("Board renders Slack delivery through plugins only for synced channels", async () => {
  const container = document.createElement("main");
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient();
  const change = vi.fn<(value: boolean) => void>();
  const lookup = vi.fn(async (req: Request) => {
    const url = new URL(req.url);
    return await Promise.resolve(
      Response.json(url.searchParams.get("channel") === "docs" ? ["#docs"] : [])
    );
  });
  const render = async (
    enabled: boolean,
    channel: string,
    boardOnly = false
  ) => {
    await renderRoot(
      root,
      <QueryClientProvider client={client}>
        <Plugins
          plugins={
            enabled
              ? [
                  {
                    id: "slack-delivery",
                    slots: [slot(BoardDeliveryControls, Delivery)],
                  },
                ]
              : []
          }
        >
          <BoardDeliveryControls
            request={lookup}
            channel={channel}
            disabled={false}
            boardOnly={boardOnly}
            onBoardOnlyChange={change}
          />
        </Plugins>
      </QueryClientProvider>
    );
  };
  try {
    await render(false, "docs");
    expect(lookup).not.toHaveBeenCalled();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await render(true, "docs");
    await flush();
    vi.useRealTimers();
    const toggle = page.getByRole("button", { name: "Syncing to #docs" });
    await expect.element(toggle).toBeVisible();
    await takeSnapshot("board-slack-delivery");
    await page.screenshot({ path: "__screenshots__/board-slack-delivery.png" });
    await act(async () => {
      await toggle.click();
    });
    expect(change).toHaveBeenCalledWith(true);
    await render(true, "docs", true);
    await expect
      .element(page.getByRole("button", { name: "Board only" }))
      .toHaveAttribute("aria-pressed", "true");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await render(true, "web");
    await flush();
    vi.useRealTimers();
    await expect
      .poll(() => client.getQueryData(["slack-delivery", "web", undefined]))
      .toEqual([]);
    expect(container.querySelector("button")).toBeNull();
  } finally {
    vi.useRealTimers();
    await unmountRoot(root);
    client.clear();
    container.remove();
  }
});
