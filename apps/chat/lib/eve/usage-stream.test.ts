import { Client } from "eve/client";
import { expect, it, vi } from "vitest";
import { MissingUsageHistoryError, readUsageStream } from "./usage-stream";

it("preserves EVE's exact missing-session response before the stream deadline", async () => {
  const missing = Response.json(
    { error: "Session not found.", ok: false },
    { status: 404 }
  );
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(missing.clone())
    .mockResolvedValue(missing);
  try {
    const session = new Client({
      baseUrl: "https://worker.invalid",
      auth: { bearer: "test" },
    }).sessions.attach("history");
    await expect(
      readUsageStream(
        session,
        { kind: "root", cursor: 25, replayUnpriced: false },
        vi.fn()
      )
    ).rejects.toBeInstanceOf(MissingUsageHistoryError);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    fetcher.mockRestore();
  }
});
