import { z } from "zod";
import type { SessionStreamEvent } from "eve/client";
import { beforeEach, expect, it, vi } from "vitest";
import type { recordEveUsage } from "../db/eve-billing";

import { ingestEveUsage } from "./usage";
import { ingestSessionUsage } from "./worker-billing";

const billing = vi.hoisted((): { debit?: () => unknown } => ({
  debit: vi.fn(),
}));
vi.mock("@/integrations/billing", () => ({ billing }));

const record = vi.hoisted(() => vi.fn<typeof recordEveUsage>());
const register = vi.hoisted(() => vi.fn());
const logError = vi.hoisted(() => vi.fn());
vi.mock("../logger", () => ({
  createModuleLogger: () => ({ error: logError }),
}));
const childBinding = vi.hoisted(() => vi.fn());
vi.mock("../db/eve-subagents", () => ({
  getEveSubagent: childBinding,
  registerEveSubagent: register,
}));
vi.mock("../db/eve-billing", () => ({ recordEveUsage: record }));
beforeEach(() => {
  billing.debit = vi.fn();
  record.mockReset();
  register.mockReset();
  childBinding.mockReset();
  logError.mockReset();
});
it.each(["completed", "failed"] as const)(
  "never charges model settlement %s through replay",
  async (outcome) => {
    await expect(
      ingestEveUsage("owner", "session", {
        type: "model.settled",
        data: { runId: "run", outcome },
      })
    ).resolves.toBe(true);
    expect(record).not.toHaveBeenCalled();
  }
);
const toolEvent = (
  output: unknown,
  line = 0,
  outcome: Extract<
    SessionStreamEvent,
    { type: "call.settled" }
  >["data"]["outcome"] = "completed"
): SessionStreamEvent => ({
  type: "call.settled",
  data: {
    callId: "call-external",
    outcome,
    // oxlint-disable-next-line unicorn/prefer-structured-clone -- Match JSON transport: undefined receipt fields are omitted on the wire.
    output: z.json().parse(JSON.parse(JSON.stringify(output))),
  },
  scope: { turnId: "turn_1" },
  meta: {
    at: "2026-09-27T00:00:00Z",
    position: { line, index: 0 },
    endOfLine: true,
  },
});

it("ingests receipts from arbitrary installed names with the same ledger identity after replay", async () => {
  const { executeWithToolUsage } = await import("./tool-usage");
  const output = await executeWithToolUsage(
    { abortSignal: new AbortController().signal },
    (usage) => {
      usage.addCostUsd(0.02);
      return { answer: "paid result" };
    }
  );
  record.mockResolvedValue(true);
  await ingestEveUsage("owner", "session", toolEvent(output));
  await ingestEveUsage("owner", "session", toolEvent(output, 1));
  expect(record).toHaveBeenCalledTimes(2);
  expect(record.mock.calls[0]).toEqual(record.mock.calls[1]);
  expect(record.mock.calls[0][0]).toEqual({
    costUsd: 0.02,
    eventId: "eve-tool:session:call-external",
    ownerId: "owner",
    sessionId: "session",
    turnId: "turn_1",
  });
  await ingestEveUsage("owner", "session", toolEvent(output, 2, "rejected"));
  expect(record.mock.calls[2][0]).toEqual({
    costUsd: 0,
    eventId: "eve-tool:session:call-external",
    ownerId: "owner",
    sessionId: "session",
    turnId: "turn_1",
  });
});

it("requires reconciliation for unpriced tool executions", async () => {
  const { executeWithToolUsage } = await import("./tool-usage");
  const output = await executeWithToolUsage(
    { abortSignal: new AbortController().signal },
    () => ({ answer: "unpriced result" })
  );
  record.mockResolvedValue(false);
  expect(await ingestEveUsage("owner", "session", toolEvent(output))).toBe(
    false
  );
  expect(record).toHaveBeenCalledExactlyOnceWith({
    costUsd: undefined,
    eventId: "eve-tool:session:call-external",
    ownerId: "owner",
    sessionId: "session",
    turnId: "turn_1",
  });
});

it("retains replay eligibility and logs tool receipt storage failure without failing work", async () => {
  record.mockRejectedValue(new Error("private storage connection string"));
  logError.mockClear();
  const event = toolEvent({
    kind: "chatjs.tool-result",
    version: 1,
    status: "success",
    output: null,
    usage: { costUsd: 0.02 },
  });
  expect(await ingestEveUsage("owner", "session", event)).toBe(false);
  expect(record).toHaveBeenCalledOnce();
  expect(logError).toHaveBeenCalledWith(
    {
      ownerId: "owner",
      sessionId: "session",
      turnId: "turn_1",
      eventId: "eve-tool:session:call-external",
      stage: "tool-receipt",
      errorType: "error",
    },
    "Eve accounting requires review"
  );
  expect(JSON.stringify(logError.mock.calls)).not.toContain(
    "connection string"
  );
});

it.each([{}, { costUsd: -1 }])(
  "retains unpriced and malformed external receipt %j for reconciliation",
  async (usage) => {
    record.mockResolvedValue(false);
    const output = {
      kind: "chatjs.tool-result",
      output: {},
      status: "success",
      usage,
      version: 1,
    };
    // A malformed receipt must not bypass accounting because its name is new.
    const priced = await ingestEveUsage("owner", "session", toolEvent(output));
    expect(priced).toBe(false);
    expect(record).toHaveBeenCalledTimes(1);
    expect(
      record.mock.calls.map(
        ([value]: Readonly<(typeof record.mock.calls)[number]>) => value.costUsd
      )
    ).toEqual([undefined]);
  }
);

it.each([{}, { answer: "ordinary data", costUsd: 5 }, null])(
  "does not require or infer ChatJS billing from native output %j",
  async (output) => {
    expect(await ingestEveUsage("owner", "session", toolEvent(output))).toBe(
      true
    );
    expect(record).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
  }
);
it("requires the stored child binding before charging a live receipt", async () => {
  const session = {
    id: "child",
    parent: {
      sessionId: "parent",
      rootSessionId: "root",
      callId: "call",
      turn: { id: "parent-turn", sequence: 7 },
    },
  };
  const event = toolEvent({
    kind: "chatjs.tool-result",
    version: 1,
    status: "success",
    output: null,
    usage: { costUsd: 0.02 },
  });
  await expect(ingestSessionUsage("owner", session, event)).rejects.toThrow(
    "owner binding"
  );
  expect(record).not.toHaveBeenCalled();
  childBinding.mockResolvedValue({
    rootSessionId: "root",
    rootTurnId: "root-turn",
  });
  record.mockResolvedValue(true);
  await ingestSessionUsage("owner", session, event);
  expect(childBinding).toHaveBeenCalledWith("owner", "child");
  expect(record).toHaveBeenCalledExactlyOnceWith({
    ownerId: "owner",
    sessionId: "root",
    turnId: "root-turn",
    eventId: "eve-tool:child:call-external",
    costUsd: 0.02,
  });
});

it("attributes independent child tool receipts to the root turn", async () => {
  const attribution = { sessionId: "root", turnId: "turn_7" };
  await ingestEveUsage(
    "owner",
    "child",
    toolEvent({
      version: 1,
      kind: "chatjs.tool-result",
      status: "success",
      output: "ok",
      usage: { costUsd: 0.03 },
    }),
    attribution
  );
  expect(record).toHaveBeenCalledWith(
    expect.objectContaining({
      sessionId: "root",
      turnId: "turn_7",
      costUsd: 0.03,
    })
  );
});

it("permits cursor advancement for lifecycle events without tool executions", async () => {
  expect(
    await ingestEveUsage("owner", "session", {
      type: "session.ended",
      data: { outcome: "completed" },
    })
  ).toBe(true);
  expect(record).not.toHaveBeenCalled();
});

it.each([true, false])(
  "registers native local children regardless of billing (%s) and ignores remote sessions",
  async (enabled) => {
    billing.debit = enabled ? vi.fn() : undefined;
    const event = {
      type: "child.opened",
      scope: { turnId: "turn" },
      data: {
        sessionId: "child",
        owner: { callId: "call" },
        name: "research",
        stream: "/eve/v1/session/child/stream",
      },
    } satisfies Parameters<typeof ingestEveUsage>[2];
    await expect(ingestEveUsage("owner", "parent", event)).resolves.toBe(true);
    expect(register).toHaveBeenCalledExactlyOnceWith(
      "owner",
      "parent",
      "child",
      "turn"
    );
    await expect(
      ingestEveUsage("owner", "parent", {
        ...event,
        data: { ...event.data, stream: "https://remote.test/stream" },
      })
    ).resolves.toBe(true);
    expect(register).toHaveBeenCalledOnce();
    expect(record).not.toHaveBeenCalled();
  }
);

it("does not require a ChatJS cost receipt or write a ledger when billing is absent", async () => {
  billing.debit = undefined;
  await expect(
    ingestEveUsage("owner", "session", toolEvent({ title: "Example Domain" }))
  ).resolves.toBe(true);
  expect(record).not.toHaveBeenCalled();
  expect(logError).not.toHaveBeenCalled();
});
