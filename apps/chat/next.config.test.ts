import { expect, test, vi } from "vitest";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { withEve } from "eve/next";

vi.mock("eve/next", () => ({ withEve: vi.fn(() => () => ({})) }));

test("mounts the starter's configured EVE project for production", async () => {
  const { default: configure } = await import("./next.config");
  if (typeof configure !== "function") {
    throw new TypeError("Expected the EVE Next integration.");
  }
  await configure(PHASE_PRODUCTION_BUILD, { defaultConfig: {} });
  expect(withEve).toHaveBeenCalledWith(expect.anything(), {
    eveRoot: ".",
    devServerTimeoutMs: 600_000,
  });
});
