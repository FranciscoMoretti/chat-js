import { expect, test, vi } from "vitest";
import { withEve } from "eve/next";

vi.mock("eve/next", () => ({ withEve: vi.fn() }));

test("mounts Chat as the starter's single EVE project", async () => {
  await import("./next.config");
  expect(withEve).toHaveBeenCalledWith(expect.anything(), {
    eveRoot: ".",
    devServerTimeoutMs: 600_000,
  });
});
