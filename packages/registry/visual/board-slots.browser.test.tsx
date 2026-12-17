import { Plugins } from "@/chatjs/core/ui/slots";
import { ThreadSearch } from "@/components/board-slots";
import { renderRoot, unmountRoot } from "@/tests/visual/primitive-mount";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { takeSnapshot } from "@uiverify/vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import { appUi } from "../src/plugins/search/integrations/board/app-ui";
import "../../../apps/chat/tests/visual/sandbox.css";

const dialog = () => document.querySelector('[role="dialog"]');
const Search = ({ onLoad }: { readonly onLoad: () => void }) =>
  ThreadSearch.useHasContent() ? (
    <ThreadSearch
      queryRoot={["board"]}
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
        <Plugins plugins={enabled ? [appUi] : []}>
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
    await act(async () => {
      await input.fill("guide");
    });
    const more = page.getByRole("button", { name: "Search older threads" });
    await expect.element(more).toBeVisible();
    onLoad.mockClear();
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["board"] });
    });
    expect(onLoad).toHaveBeenCalledOnce();
    await act(async () => {
      await page.getByLabelText("Channel").selectOptions("web");
    });
    await expect.element(more).not.toBeInTheDocument();
    await expect
      .element(page.getByText("No matching messages on these pages."))
      .toBeVisible();
    await page.screenshot({ path: "__screenshots__/board-search.png" });
    await render(false);
    await expect.poll(dialog).toBeNull();
  } finally {
    await unmountRoot(root);
    client.clear();
    container.remove();
  }
});
