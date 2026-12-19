import { beforeEach, expect, test, vi } from "vitest";

import { POST } from "./route";

const HTTP_STATUS = {
  badRequest: 400,
  notFound: 404,
  ok: 200,
  serviceUnavailable: 503,
};

const mocks = vi.hoisted(() => ({
  after: vi.fn<(callback: () => void | Promise<void>) => void>(),
  create: vi.fn(),
  afterCreate: vi.fn(),
  afterBranch: vi.fn(),
  principal: vi.fn(),
}));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/integrations/chat/server", () => ({
  chat: { afterCreate: mocks.afterCreate, afterBranch: mocks.afterBranch },
}));
vi.mock("@/lib/env", () => ({
  env: { APP_URL: "http://localhost:3790" },
}));
vi.mock("@/lib/eve/principal", () => ({
  resolveEvePrincipal: mocks.principal,
}));
vi.mock("@/lib/eve/create-conversation-operation", () => ({
  createEveConversationOperation: mocks.create,
}));
vi.mock("@/lib/db/eve-title", () => ({ settleEveRootFallbackTitle: vi.fn() }));

const input = {
  message: "hello",
  modelId: "cheap",
  operationId: "00000000-0000-4000-8000-000000000001",
};

const request = (body: unknown = input): Request =>
  new Request("http://localhost:3790/api/agent-conversations", {
    body: JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3790",
    },
    method: "POST",
  });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.principal.mockResolvedValue({
    kind: "registered",
    ownerId: "account",
  });
});

test("preserves authoritative deletion", async () => {
  mocks.create.mockResolvedValue(
    Response.json(
      {
        code: "conversation_deleted",
        creationRejected: true,
        error: "This conversation has been deleted.",
      },
      { status: HTTP_STATUS.notFound }
    )
  );

  const response = await POST(request());

  expect(response.status).toBe(HTTP_STATUS.notFound);
  expect(await response.json()).toMatchObject({
    code: "conversation_deleted",
    creationRejected: true,
  });
});

test("defers root plugin work until after the creation response", async () => {
  mocks.create.mockResolvedValue(
    Response.json({
      id: "00000000-0000-4000-8000-000000000002",
      sessionId: "session",
    })
  );

  const response = await POST(request());

  expect(response.status).toBe(HTTP_STATUS.ok);
  expect(mocks.afterCreate).not.toHaveBeenCalled();
  expect(mocks.after).toHaveBeenCalledOnce();
  const [[afterResponseCallback]] = mocks.after.mock.calls;
  await afterResponseCallback();
  expect(mocks.afterCreate).toHaveBeenCalledWith(
    expect.objectContaining({
      branchId: "00000000-0000-4000-8000-000000000002",
      message: "hello",
      ownerId: "account",
    })
  );
});

test("runs the branch callback after returning the bound session", async () => {
  const branchId = "00000000-0000-4000-8000-000000000002";
  mocks.create.mockResolvedValue(
    Response.json({ id: branchId, sessionId: "branch-session" })
  );

  const response = await POST(
    request({
      ...input,
      fork: { branchId: "00000000-0000-4000-8000-000000000003" },
    })
  );

  expect(response.status).toBe(HTTP_STATUS.ok);
  expect(mocks.afterBranch).not.toHaveBeenCalled();
  const [[afterResponseCallback]] = mocks.after.mock.calls;
  await afterResponseCallback();
  expect(mocks.afterBranch).toHaveBeenCalledExactlyOnceWith({
    ownerId: "account",
    branchId,
    sessionId: "branch-session",
  });
  expect(mocks.afterCreate).not.toHaveBeenCalled();
});

test("signed-out callers cannot create account conversations", async () => {
  mocks.principal.mockResolvedValue(null);
  const response = await POST(request());
  expect(response.status).toBe(401);
  expect(mocks.create).not.toHaveBeenCalled();
});
