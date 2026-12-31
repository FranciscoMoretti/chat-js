import { eq } from "drizzle-orm";
import { Client } from "eve/client";
import type { SessionEvent } from "eve/client";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { userCredit } from "@/chatjs/plugins/credits/database/tables";
import { getDb } from "../lib/db/client";
import { createEveConversation } from "../lib/db/eve-creation";
import { eveModelLedger } from "../lib/db/eve-model-ledger";
import { listEveSubagents, registerEveSubagent } from "../lib/db/eve-subagents";
import { eveDispatch, eveConversation, eveUsage, user } from "../lib/db/schema";
import { env } from "../lib/env";
import { compareModelReceipts } from "./eve-native-receipts";
import { assertEveTestDatabase } from "./eve-test-database";

vi.mock("server-only", () => ({}));
assertEveTestDatabase(env.DATABASE_URL);
const ownerId = crypto.randomUUID();
const sessionId = crypto.randomUUID();
const childId = crypto.randomUUID();
const turnId = "turn_0";
const runId = "run_0";
const usage = {
  inputTokens: 6,
  outputTokens: 4,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

afterEach(() => {
  vi.unstubAllGlobals();
});
afterAll(async () => {
  await getDb().delete(eveUsage).where(eq(eveUsage.ownerId, ownerId));
  await getDb().delete(eveDispatch).where(eq(eveDispatch.ownerId, ownerId));
  await getDb()
    .delete(eveConversation)
    .where(eq(eveConversation.ownerId, ownerId));
  await getDb().delete(userCredit).where(eq(userCredit.userId, ownerId));
  await getDb().delete(user).where(eq(user.id, ownerId));
});

const defaultScope = { turnId, runId };
const receipt = (costUsd?: number, scope = defaultScope): SessionEvent => ({
  type: "usage.recorded",
  scope,
  data: {
    kind: "model",
    owner: { runId: scope.runId },
    usage: { ...usage, costUsd, marketCostUsd: 0.05 },
  },
});

// Feed the public EVE reader one durable line per fixture. The client supplies
// the same line and fact coordinates an attached worker would.
const snapshot = async (id: string, facts: readonly SessionEvent[]) => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        `${JSON.stringify({ at: "2026-11-30T00:00:00Z", facts })}\n`,
        {
          headers: {
            "content-type": "application/x-ndjson",
            "x-eve-stream-version": "27",
            "x-eve-stream-tail-index": "0",
          },
        }
      )
    )
  );
  const client = new Client({ baseUrl: "http://127.0.0.1:1" });
  const { events } = await client.sessions
    .attach(id)
    .snapshot({ signal: AbortSignal.timeout(2000) });
  return events;
};

const record = async (
  id: string,
  price: number | "pending" | undefined,
  turn?: string
) => {
  const attempt = {
    eventId: crypto.randomUUID(),
    sessionId: id,
    ownerId,
    turnId: turn,
    modelId: "fixture",
    provider: "fixture",
  };
  await eveModelLedger.authorize(attempt);
  await eveModelLedger.begin(attempt);
  if (price !== "pending") {
    await eveModelLedger.finish(attempt, {
      usage: {
        inputTokens: { total: 6, noCache: 6, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 4, text: 4, reasoning: 0 },
      },
      providerMetadata:
        price === undefined ? undefined : { gateway: { cost: price } },
    });
  }
};
const evidence = async () => ({
  rows: await getDb()
    .select()
    .from(eveUsage)
    .where(eq(eveUsage.ownerId, ownerId))
    .orderBy(eveUsage.eventId),
  credits: await getDb()
    .select()
    .from(userCredit)
    .where(eq(userCredit.userId, ownerId)),
});

test("compares native receipts against registered-user ledger evidence without changing any debit", async () => {
  await getDb()
    .insert(user)
    .values({
      id: ownerId,
      name: "Receipt pilot",
      email: `${ownerId}@test.invalid`,
    });
  await createEveConversation(
    ownerId,
    crypto.randomUUID(),
    "Pilot",
    async () =>
      await Promise.resolve({ sessionId, deliveryId: crypto.randomUUID() })
  );
  await registerEveSubagent(ownerId, sessionId, childId, turnId);
  const [child] = await listEveSubagents(ownerId, sessionId);
  await record(sessionId, 0.012, turnId);
  await record(sessionId, 0.019, turnId);
  await record(childId, 0.004, "turn_9");
  await record(sessionId, undefined, "turn_1");
  await record(sessionId, "pending", "turn_2");
  await record(sessionId, 0.012, "turn_2");
  await record(sessionId, "pending", "turn_3");
  await record(sessionId, 0.007);
  await record(sessionId, undefined);

  const events = await snapshot(sessionId, [
    receipt(0.012),
    {
      type: "model.retried",
      scope: { turnId, runId },
      data: {
        attempt: 0,
        runId,
        error: { code: "EMPTY", message: "Empty answer" },
      },
    },
    receipt(0.019),
    {
      type: "usage.recorded",
      scope: { turnId },
      data: {
        kind: "model",
        owner: { callId: "call_0" },
        usage: { ...usage, costUsd: 0.004 },
      },
    },
    receipt(undefined, { turnId: "turn_1", runId: "run_1" }),
    receipt(0.012, { turnId: "turn_2", runId: "run_2" }),
    {
      type: "model.requested",
      data: { runId: "run_3", owner: { changeId: "change_0" } },
    },
    receipt(0.007, { turnId: "turn_2", runId: "run_3" }),
    { type: "usage.recorded", data: { kind: "delegated-late", usage } },
  ]);
  const childEvents = await snapshot(child.sessionId, [
    receipt(0.004, { turnId: "turn_9", runId }),
  ]);
  const before = await evidence();
  const result = compareModelReceipts(
    [
      { sessionId, events },
      { sessionId, events },
      { ...child, events: childEvents },
    ],
    before.rows
  );
  expect(result.delegated).toBe(1);
  expect(result.unattributed).toBe(1);
  expect(result.comparisons).toHaveLength(6);
  expect(result.comparisons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        sessionId,
        turnId,
        sameAmounts: true,
        incomplete: false,
        native: ["0.012000000000", "0.019000000000"],
      }),
      expect.objectContaining({
        sessionId: childId,
        turnId,
        sameAmounts: true,
        incomplete: false,
      }),
      expect.objectContaining({
        turnId: "turn_1",
        native: ["unpriced"],
        incomplete: true,
      }),
      expect.objectContaining({
        turnId: "turn_2",
        pending: 1,
        incomplete: true,
        sameAmounts: true,
        native: ["0.012000000000"],
      }),
      expect.objectContaining({
        turnId: "turn_3",
        pending: 1,
        native: [],
        incomplete: true,
      }),
      expect.objectContaining({
        turnId: "chatjs:maintenance",
        sameAmounts: false,
        incomplete: true,
      }),
    ])
  );
  expect(before.rows.reduce((sum, row) => sum + row.chargedCents, 0)).toBe(7);
  expect(await evidence()).toEqual(before);
});

test("rejects conflicting prices at a replayed EVE position", async () => {
  const first = await snapshot(sessionId, [receipt(0.01)]);
  const replay = await snapshot(sessionId, [receipt(0.02)]);
  expect(() =>
    compareModelReceipts(
      [
        { sessionId, events: first },
        { sessionId, events: replay },
      ],
      []
    )
  ).toThrow("Conflicting receipt");
});
