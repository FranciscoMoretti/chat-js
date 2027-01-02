import { AdmissionError } from "./admission-diagnostics";
import { ClientError } from "eve/client";
import type * as DispatchModule from "@/lib/db/eve-dispatch";
import { beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import type { eveRequest } from "./server";
import type { createEveConversation } from "../db/eve-creation";

import { CreationConflictError } from "@/chatjs/core/chat/contracts";
import { CreationRejectedError } from "@/lib/conversations/creation-contract";

import { createEveConversationOperation } from "./create-conversation-operation";
import { EveUsageReconciliationBusyError } from "./usage-reconciliation-busy";

const mocks = vi.hoisted(() => ({
  log: vi.fn(),
  canSpend: vi.fn(),
  prepareMessage: vi.fn<() => Promise<string>>(),
  creation: vi.fn(),
  send: vi.fn<typeof DispatchModule.dispatchEveOnce>(),
  reconcile: vi.fn(),
  request: vi.fn<typeof eveRequest>(),
  reserve:
    vi.fn<
      (
        ...args: Parameters<typeof createEveConversation>
      ) => Promise<{ sessionId: string }>
    >(),
  source: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({
  createModuleLogger: () => ({ error: mocks.log }),
}));
vi.mock("./readiness", () => ({ assertAgentConfigured: vi.fn() }));
vi.mock("./server", () => ({
  eveRequest: mocks.request,
}));
vi.mock("@/lib/db/eve-dispatch", async (original) => ({
  ...(await original<typeof DispatchModule>()),
  dispatchEveOnce: mocks.send,
}));
vi.mock("@/lib/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/lib/db/eve-creation", () => ({
  createEveConversation: mocks.reserve,
  getEveCreation: mocks.creation,
}));
vi.mock("@/lib/db/eve-queries", () => ({ getEveConversation: mocks.source }));
vi.mock("@/integrations/billing", () => ({
  billing: { canSpend: mocks.canSpend, debit: undefined },
}));
vi.mock("@/lib/db/eve-files", () => ({ assertEveFilesOwned: vi.fn() }));
vi.mock("./model-selection", () => ({ loadEveModelDefinition: vi.fn() }));
vi.mock("./prepare-message", () => ({
  prepareEveMessage: mocks.prepareMessage,
}));
vi.mock("./reconcile-usage", () => ({
  reconcileEveOwnerUsage: mocks.reconcile,
}));

vi.mock("./conversation-title", () => ({
  eveConversationTitleFallback: (message: string): string =>
    `Fallback: ${message}`,
}));

const input = {
  fork: { branchId: "source-chat" },
  message: "compare",
  modelId: "openai/gpt-4o",
  operationId: "ba1d7f02-597b-47a7-a8de-20f700500f0d",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.canSpend.mockResolvedValue(true);
  mocks.prepareMessage.mockResolvedValue("prepared comparison");
  mocks.source.mockResolvedValue({ sessionId: "source", state: "bound" });
  mocks.reserve.mockImplementation(
    async (_owner, operationId, _title, dispatch) => await dispatch(operationId)
  );
  mocks.send.mockResolvedValue({ sessionId: "child", deliveryId: "delivery" });
  // oxlint-disable-next-line eslint/require-await -- Each transport mock call needs a fresh consumable response.
  mocks.request.mockImplementation(async (_owner, path) =>
    Response.json(
      path.endsWith("/child")
        ? { sessionId: "child", deliveryId: "delivery" }
        : { sessionId: "child", deliveryId: "delivery" }
    )
  );
});

it("creates the branch and first delivery in one request", async () => {
  const response = await createEveConversationOperation("owner", input);
  expect(response.status).toBe(200);
  expect(mocks.reconcile).toHaveBeenCalledWith(
    "owner",
    undefined,
    "source-chat"
  );
  expect(mocks.request).toHaveBeenCalledOnce();
  expect(
    JSON.parse(z.string().parse(mocks.request.mock.calls[0]?.[2]?.body))
  ).toEqual({ operationId: input.operationId, message: "prepared comparison" });
  expect(mocks.send).not.toHaveBeenCalled();
});
it("maps project admission errors to not-found responses", async () => {
  mocks.reserve.mockRejectedValue(
    new CreationRejectedError("Project not found.", "project_not_found", 404)
  );
  const response = await createEveConversationOperation("owner", input);
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({
    code: "project_not_found",
    creationRejected: true,
    error: "Project not found.",
  });
});
it("preserves conflict error identity and response codes", async () => {
  mocks.reserve.mockRejectedValue(
    new CreationConflictError("Creation is unresolved.")
  );
  const response = await createEveConversationOperation("owner", input);
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({
    code: "creation_conflict",
    error: "Creation is unresolved.",
  });
});
it("recovers an already allocated native operation without redispatching its create", async () => {
  mocks.creation.mockResolvedValue({ state: "bound" });
  mocks.reserve.mockResolvedValue({ sessionId: "existing-child" });
  const resolvedResult1 = await createEveConversationOperation("owner", input);
  expect(await resolvedResult1.json()).toEqual({ sessionId: "existing-child" });
  expect(mocks.request).not.toHaveBeenCalled();
});
it("persists fork intent without forwarding ChatJS metadata to Eve", async () => {
  const regeneration = {
    ...input,
    forkKind: "regenerate",
  } satisfies Parameters<typeof createEveConversationOperation>[1];
  const response = await createEveConversationOperation("owner", regeneration);
  expect(response.status).toBe(200);
  expect(mocks.reserve.mock.calls.at(-1)?.[4]?.forkKind).toBe("regenerate");
  expect(
    JSON.parse(z.string().parse(mocks.request.mock.calls.at(-1)?.[2]?.body))
  ).not.toHaveProperty("forkKind");
});

it("forwards selected tools on creation and includes them in the reservation identity", async () => {
  await createEveConversationOperation("owner", {
    ...input,
    selectedTool: "generateImage",
  });
  expect(mocks.request.mock.calls.at(-1)?.[4]).toBe("generateImage");
  const originalHash = mocks.reserve.mock.calls.at(-1)?.[4]?.initialContentHash;
  expect(originalHash).toBeTypeOf("string");
  await createEveConversationOperation("owner", {
    ...input,
    selectedTool: "deepResearch",
  });
  expect(mocks.reserve.mock.calls.at(-1)?.[4]?.initialContentHash).not.toBe(
    originalHash
  );
});

it("persists a compact fallback title before native creation", async () => {
  await createEveConversationOperation("owner", input);

  expect(mocks.reserve.mock.calls.at(-1)?.[4]?.initialTitle).toBe(
    "Fallback: compare"
  );
});

it("journals the complete creation command before dispatch so another tab can recover it", async () => {
  const command = {
    ...input,
    selectedTool: "generateImage",
  } satisfies Parameters<typeof createEveConversationOperation>[1];
  await createEveConversationOperation("owner", command);
  expect(mocks.reserve.mock.calls.at(-1)?.[4]?.initialRequest).toEqual(command);
});

it("recovers an accepted fork after the source was deleted", async () => {
  mocks.creation.mockResolvedValue({
    creationKind: "message",
    state: "bound",
  });
  mocks.reserve.mockResolvedValue({ sessionId: "accepted-child" });
  const response = await createEveConversationOperation("owner", input);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ sessionId: "accepted-child" });
  expect(mocks.source).not.toHaveBeenCalled();
  expect(mocks.request).not.toHaveBeenCalled();
});

it("preserves creation identity when billing recovery is busy", async () => {
  mocks.reconcile.mockRejectedValue(new EveUsageReconciliationBusyError());
  const response = await createEveConversationOperation("owner", input);
  expect(response.status).toBe(503);
  expect(response.headers.get("Retry-After")).toBe("2");
  const body: unknown = await response.json();
  expect(body).toMatchObject({
    code: "usage_reconciliation_busy",
    retryable: true,
  });
  expect(body).not.toHaveProperty("creationRejected");
  expect(mocks.reserve).not.toHaveBeenCalled();
});

vi.mock("./reconcile-workspace-turn", () => ({
  reconcileEveWorkspaceTurn: vi.fn(),
}));

it("identifies a failed spending check before dispatch without exposing details", async () => {
  mocks.reconcile.mockRejectedValue(new Error("private detail"));
  const response = await createEveConversationOperation("owner", input);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({
    code: "spending_check_unavailable",
    error: "We couldn’t start this chat. Please try again.",
  });
  expect(mocks.reserve).not.toHaveBeenCalled();
  expect(mocks.request).not.toHaveBeenCalled();
});

it("identifies a refused worker redirect without logging its target", async () => {
  mocks.reconcile.mockRejectedValue(
    new AdmissionError(
      { stage: "usage_stream", cursor: 12 },
      new Error("private worker URL", {
        cause: new TypeError("fetch failed", {
          cause: new Error("unexpected redirect"),
        }),
      })
    )
  );
  const response = await createEveConversationOperation("owner", input);
  expect(response.status).toBe(503);
  expect(mocks.log).toHaveBeenCalledWith(
    expect.objectContaining({
      operationId: input.operationId,
      stage: "usage_stream",
      code: "redirect_refused",
    }),
    "Conversation admission failed"
  );
  expect(JSON.stringify(mocks.log.mock.calls)).not.toContain("private");
  expect(mocks.request).not.toHaveBeenCalled();
});

it("records the worker status and operation without logging the response or headers", async () => {
  mocks.reconcile.mockRejectedValue(
    new ClientError(
      410,
      JSON.stringify({
        code: "session_expired",
        error: "private response",
      }),
      { authorization: "private token" }
    )
  );
  await createEveConversationOperation("owner", input);
  expect(mocks.log).toHaveBeenCalledWith(
    expect.objectContaining({
      operationId: input.operationId,
      stage: "reconcile",
      status: 410,
      code: "session_expired",
    }),
    "Conversation admission failed"
  );
  expect(JSON.stringify(mocks.log.mock.calls)).not.toContain("private");
});

it("distinguishes a failed balance query and preserves the nested SQLSTATE", async () => {
  mocks.canSpend.mockRejectedValue(
    new Error("private query", {
      cause: Object.assign(new Error("private parameters"), { code: "42P01" }),
    })
  );
  await createEveConversationOperation("owner", input);
  expect(mocks.log).toHaveBeenCalledWith(
    expect.objectContaining({
      stage: "balance",
      code: "42P01",
    }),
    "Conversation admission failed"
  );
  expect(JSON.stringify(mocks.log.mock.calls)).not.toContain("private");
});

vi.mock("../db/eve-creation-phase", () => ({
  creationPhase: () => "preparing",
}));

it("retains a retry identity when attachment preparation fails after reservation", async () => {
  mocks.creation.mockResolvedValue({ id: "reserved", state: "creating" });
  mocks.prepareMessage.mockRejectedValue(new Error("storage unavailable"));
  const response = await createEveConversationOperation("owner", input);
  expect(response.status).toBe(409);
  expect(await response.json()).not.toHaveProperty("creationRejected");
  expect(mocks.creation).toHaveBeenCalledOnce();
  expect(mocks.reserve).not.toHaveBeenCalled();
});
