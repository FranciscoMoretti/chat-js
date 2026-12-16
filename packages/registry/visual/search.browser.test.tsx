import { mount, unmount } from "@/tests/visual/primitive-mount";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { takeSnapshot } from "@uiverify/vitest";
import { act } from "react";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import { SearchPanel } from "../src/ui/search/search";
import type { SearchRequest } from "../src/ui/search/use-search";
import "../../../apps/chat/tests/visual/sandbox.css";

test("a custom search source can retry, page, and select without stale results", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const selected = vi.fn<(item: { product: string }) => void>();
  const aborted = vi.fn();
  const started = vi.fn();
  const first = { id: "1", title: "First", product: "a" };
  const second = { id: "2", title: "Second", product: "b" };
  let fail = true;
  let recentTitle = "Draft";
  const search = async ({ query, cursor, signal }: SearchRequest<number>) => {
    if (query === "old") {
      started();
      const pending = Promise.withResolvers<Event>();
      signal.addEventListener(
        "abort",
        (event) => {
          aborted();
          pending.resolve(event);
        },
        { once: true }
      );
      await pending.promise;
      return { items: [{ id: "3", title: "Stale", product: "old" }] };
    }
    if (fail) {
      fail = false;
      throw new Error("Transient");
    }
    return cursor === 0
      ? { items: [first, second] }
      : { items: [first], nextCursor: 0 };
  };
  const fixture = await mount(
    <QueryClientProvider client={client}>
      <SearchPanel
        scope={[["catalog", "list"], "shop"]}
        recent={async () =>
          await Promise.resolve({
            items: [{ ...first, title: recentTitle }],
          })
        }
        surface="products"
        placeholder="Find products…"
        search={search}
        onSelect={selected}
        onClose={() => {}}
      />
    </QueryClientProvider>
  );
  try {
    await expect
      .element(page.getByRole("option", { name: "Draft" }))
      .toBeVisible();
    recentTitle = "Published";
    await act(async () => {
      await client.invalidateQueries({ queryKey: [["catalog", "list"]] });
    });
    await expect
      .element(page.getByRole("option", { name: "Published" }))
      .toBeVisible();
    const input = page.getByRole("combobox", { name: "Search products" });
    await expect
      .element(input)
      .toHaveAttribute("placeholder", "Find products…");
    await act(async () => {
      await input.fill("old");
    });
    await expect.poll(() => started.mock.calls.length).toBe(1);
    await act(async () => {
      await input.fill("new");
    });
    await expect.poll(() => aborted.mock.calls.length).toBe(1);
    const retry = page.getByRole("button", { name: "Retry" });
    await expect.element(retry).toBeVisible();
    await act(async () => {
      await retry.click();
    });
    const more = page.getByRole("button", { name: "Load more products" });
    await expect.element(more).toBeVisible();
    await act(async () => {
      await more.click();
    });
    const next = page.getByRole("option", { name: "Second" });
    await expect.element(next).toBeVisible();
    expect(page.getByRole("option").elements()).toHaveLength(2);
    await takeSnapshot("search-paginated-results");
    await act(async () => {
      await next.click();
    });
    expect(selected).toHaveBeenCalledWith(second);
  } finally {
    await unmount(fixture);
    client.clear();
  }
});
