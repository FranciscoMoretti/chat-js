import { Plugins } from "@/chatjs/core/ui/slots";
import { ThreadSearch } from "@/components/board-slots";
import { renderRoot, unmountRoot } from "@/tests/visual/primitive-mount";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { takeSnapshot } from "@uiverify/vitest";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { appUi } from "../src/plugins/board-search/src/app-ui";
import "../../../apps/chat/tests/visual/sandbox.css";

const dialog = () => document.querySelector('[role="dialog"]');
const Search = () =>
  ThreadSearch.useHasContent() ? (
    <ThreadSearch
      channels={[{ path: "docs" }]}
      loadThreads={async () =>
        await Promise.reject(new Error("Empty queries must stay local"))
      }
      onClose={() => {}}
      onSelect={() => {}}
    />
  ) : null;

test("Board mounts the registered search dialog and clears it on removal", async () => {
  const container = document.createElement("main");
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient();
  const render = async (enabled: boolean) => {
    await renderRoot(
      root,
      <QueryClientProvider client={client}>
        <Plugins plugins={enabled ? [appUi] : []}>
          <Search />
        </Plugins>
      </QueryClientProvider>
    );
  };

  try {
    await render(false);
    expect(dialog()).toBeNull();
    await render(true);
    await expect.poll(() => dialog()?.textContent).toContain("Search Board");
    expect(dialog()?.textContent).toContain("#docs");
    await takeSnapshot("board-thread-search");
    await render(false);
    await expect.poll(dialog).toBeNull();
  } finally {
    await unmountRoot(root);
    client.clear();
    container.remove();
  }
});
