import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { z } from "zod";
import {
  authenticateEveGateway,
  matchesGatewayCredential,
} from "./gateway-auth";

vi.mock("@/integrations/tools/catalog", () => ({
  selectableToolNames: new Set(["fixtureTool"]),
}));

const mocks = vi.hoisted(() => ({
  child: vi.fn(),
  deleting: vi.fn(),
  env: vi.fn(),
  mapping: vi.fn(),
  model: vi.fn(),
  owns: vi.fn(),
}));
vi.mock("../db/eve-subagents", () => ({ getEveSubagent: mocks.child }));
vi.mock("./connection-env", () => ({
  getEveEnv: mocks.env,
}));
vi.mock("../db/eve-session-binding", () => ({
  getDeletingEveConversationForSession: mocks.deleting,
  ownsEveSession: mocks.owns,
  readEveSessionMapping: mocks.mapping,
}));
vi.mock("./model-selection", () => ({ loadEveModelDefinition: mocks.model }));
const reservationId = "01912345-1234-7123-8123-123456789abc";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env.mockReturnValue({
    EVE_GATEWAY_SECRET: "fixture-secret",
    WORKFLOW_POSTGRES_URL: "postgresql://local",
  });
  vi.stubEnv("CHAT_APP_ORIGIN", undefined);
  mocks.child.mockResolvedValue(null);
  mocks.mapping.mockResolvedValue({
    id: reservationId,
    ownerId: "owner",
    state: "creating",
  });
  mocks.owns.mockResolvedValue(false);
  mocks.deleting.mockResolvedValue({ id: "conversation" });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const request = (path: string, method: string, secret = "fixture-secret") =>
  new Request(`http://localhost${path}`, {
    headers: {
      authorization: `Bearer ${secret}`,
      "x-chatjs-deletion": "1",
      "x-chatjs-owner": "owner",
    },
    method,
    ...(path === "/eve/v1/session" && method === "POST"
      ? { body: JSON.stringify({ operationId: reservationId }) }
      : {}),
  });

it.each([
  ["/eve/v1/session/session/end", "POST"],
  ["/eve/v1/session/session/stream", "GET"],
])(
  "allows authenticated cleanup only for the deleting owner's session: %s",
  async (path, method) => {
    expect(await authenticateEveGateway(request(path, method))).toMatchObject({
      principalId: "owner",
    });
    expect(mocks.deleting).toHaveBeenCalledWith("owner", "session");
    mocks.deleting.mockResolvedValue(null);
    expect(await authenticateEveGateway(request(path, method))).toBeNull();
  }
);

it.each([
  ["/eve/v1/session", "POST"],
  ["/eve/v1/session/session", "POST"],
  ["/eve/v1/session/session/cancel", "POST"],
  ["/eve/v1/session/session/end", "GET"],
  ["/eve/v1/session/session/stream", "POST"],
  ["/eve/v1/session/session/local-resources", "GET"],
  ["/eve/v1/session/session/local-resources", "POST"],
  ["/eve/v1/operation/id", "GET"],
])(
  "cleanup credentials cannot start work or broaden access: %s",
  async (path, method) => {
    expect(await authenticateEveGateway(request(path, method))).toBeNull();
    expect(mocks.deleting).not.toHaveBeenCalled();
  }
);
it("rejects a forged cleanup header before querying ownership", async () => {
  expect(
    await authenticateEveGateway(
      request("/eve/v1/session/session/end", "POST", "wrong")
    )
  ).toBeNull();
  expect(mocks.deleting).not.toHaveBeenCalled();
});
it("ordinary requests still require a bound session and cannot reset it", async () => {
  const reset = request("/eve/v1/session/session/end", "POST");
  reset.headers.delete("x-chatjs-deletion");
  mocks.owns.mockResolvedValue(true);
  expect(await authenticateEveGateway(reset)).toBeNull();
  const stream = request("/eve/v1/session/session/stream", "GET");
  stream.headers.delete("x-chatjs-deletion");
  expect(await authenticateEveGateway(stream)).toMatchObject({
    principalId: "owner",
  });
});
it("rejects removed checkpoint endpoints even for the source owner", async () => {
  mocks.owns.mockResolvedValue(true);
  const read = request(
    "/eve/v1/session/source/checkpoint?beforeTurnId=turn_0",
    "GET"
  );
  read.headers.delete("x-chatjs-deletion");
  expect(await authenticateEveGateway(read)).toBeNull();
  const write = request("/eve/v1/session/source/checkpoint", "POST");
  write.headers.delete("x-chatjs-deletion");
  expect(await authenticateEveGateway(write)).toBeNull();
});

it("internal compaction requires a gateway credential and the bound owner", async () => {
  const compact = request("/eve/v1/session/source/compact", "POST");
  compact.headers.delete("x-chatjs-deletion");
  expect(await authenticateEveGateway(compact)).toBeNull();
  mocks.owns.mockResolvedValue(true);
  expect(await authenticateEveGateway(compact)).toMatchObject({
    principalId: "owner",
  });
  expect(mocks.owns).toHaveBeenCalledWith("owner", "source");
  compact.headers.set("authorization", "Bearer wrong");
  expect(await authenticateEveGateway(compact)).toBeNull();
  expect(
    await authenticateEveGateway(
      request("/eve/v1/session/source/compact", "POST")
    )
  ).toBeNull();
  const read = request("/eve/v1/session/source/compact", "GET");
  read.headers.delete("x-chatjs-deletion");
  expect(await authenticateEveGateway(read)).toBeNull();
});

it("ordinary owner access cannot manage internal sandbox resources", async () => {
  const read = request("/eve/v1/session/session/local-resources", "POST");
  read.headers.delete("x-chatjs-deletion");
  mocks.owns.mockResolvedValue(true);
  expect(await authenticateEveGateway(read)).toBeNull();
  expect(mocks.deleting).not.toHaveBeenCalled();
});
it("accepts only a known tool selection as a gateway attribute", async () => {
  const command = request("/eve/v1/session", "POST");
  command.headers.delete("x-chatjs-deletion");
  command.headers.set("x-chatjs-tool", "fixtureTool");
  expect(await authenticateEveGateway(command)).toMatchObject({
    attributes: { selectedTool: "fixtureTool" },
  });
  command.headers.set("x-chatjs-tool", "server__arbitrary");
  expect(await authenticateEveGateway(command)).toBeNull();
});
it("stamps the reservation from the body, ignoring forged identity headers and metadata", async () => {
  const command = request("/eve/v1/session", "POST");
  command.headers.delete("x-chatjs-deletion");
  command.headers.set("x-chatjs-reservation", crypto.randomUUID());
  expect(await authenticateEveGateway(command)).toMatchObject({
    attributes: { chatjsReservationId: reservationId },
  });
  expect(await command.json()).toEqual({ operationId: reservationId });
  expect(mocks.mapping).toHaveBeenCalledWith({ reservationId });
});
it.each([
  null,
  { id: reservationId, ownerId: "foreign", state: "creating" },
  { id: crypto.randomUUID(), ownerId: "owner", state: "bound" },
  { id: reservationId, ownerId: "owner", state: "deleting" },
  { id: reservationId, ownerId: "owner", state: "deleted" },
])(
  "rejects an unavailable creation identity: %j",
  async (
    row: Readonly<{ id: string; ownerId: string; state: string } | null>
  ) => {
    mocks.mapping.mockResolvedValue(row);
    const command = request("/eve/v1/session", "POST");
    command.headers.delete("x-chatjs-deletion");
    expect(await authenticateEveGateway(command)).toBeNull();
  }
);

it("authorizes owned child streams without granting child mutation or cross-owner access", async () => {
  mocks.child.mockResolvedValueOnce({ rootSessionId: "root" });
  const read = new Request("http://localhost/eve/v1/session/child/stream", {
    headers: {
      authorization: "Bearer fixture-secret",
      "x-chatjs-owner": "owner",
    },
  });
  expect(await authenticateEveGateway(read)).toMatchObject({
    principalId: "owner",
  });
  await Promise.all(
    ["", "/cancel", "/end", "/reset"].map(async (suffix) => {
      expect(
        await authenticateEveGateway(
          new Request(`http://localhost/eve/v1/session/child${suffix}`, {
            headers: read.headers,
            method: "POST",
          })
        )
      ).toBeNull();
    })
  );
  expect(mocks.child).toHaveBeenCalledExactlyOnceWith("owner", "child");
  const foreign = new Headers(read.headers);
  foreign.set("x-chatjs-owner", "other");
  expect(
    await authenticateEveGateway(new Request(read.url, { headers: foreign }))
  ).toBeNull();
  expect(mocks.child).toHaveBeenLastCalledWith("other", "child");
});

it("disables gateway and profile access when Chat credentials are absent", async () => {
  mocks.env.mockImplementation(() =>
    z.object({ EVE_GATEWAY_SECRET: z.string() }).parse({})
  );
  const fallback = vi.fn();
  const command = request("/eve/v1/session", "POST", "board-secret");
  expect(matchesGatewayCredential(command)).toBe(false);
  expect(await authenticateEveGateway(command, fallback)).toBeNull();
  expect(fallback).not.toHaveBeenCalled();
  expect(mocks.mapping).not.toHaveBeenCalled();
});

it("never falls through to an optional profile after recognizing a rejected gateway command", async () => {
  const fallback = vi.fn().mockResolvedValue(null);
  const denied = request("/eve/v1/session/foreign/stream", "GET");
  denied.headers.delete("x-chatjs-deletion");
  expect(await authenticateEveGateway(denied, fallback)).toBeNull();
  expect(fallback).not.toHaveBeenCalled();
  denied.headers.set("authorization", "Bearer another-identity");
  await authenticateEveGateway(denied, fallback);
  expect(fallback).toHaveBeenCalledOnce();
});

it("rechecks each operation on the app after revocation without a worker database or profile fallback", async () => {
  vi.stubEnv("CHAT_APP_ORIGIN", "https://chat.example.test");
  const fallback = vi.fn().mockResolvedValue(null);
  const worker = request("/eve/v1/session/room/stream?startIndex=2", "GET");
  worker.headers.delete("x-chatjs-deletion");
  const fetchAccess = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(true))
    .mockResolvedValueOnce(Response.json(false))
    .mockResolvedValueOnce(Response.json({ allowed: true }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetchAccess);

  expect(await authenticateEveGateway(worker, fallback)).toMatchObject({
    principalId: "owner",
  });
  expect(await authenticateEveGateway(worker, fallback)).toBeNull();
  expect(await authenticateEveGateway(worker, fallback)).toBeNull();
  await expect(authenticateEveGateway(worker, fallback)).rejects.toThrow();
  expect(fallback).not.toHaveBeenCalled();
  expect(mocks.owns).not.toHaveBeenCalled();
  expect(mocks.child).not.toHaveBeenCalled();
  const [call] = fetchAccess.mock.calls;
  expect(await new Request(...call).json()).toEqual({
    operation: "access",
    input: {
      ownerId: "owner",
      method: "GET",
      path: "/eve/v1/session/room/stream",
      deletion: false,
    },
  });
});

it("sends only the operation identity to authorize a new session", async () => {
  vi.stubEnv("CHAT_APP_ORIGIN", "https://chat.example.test");
  const access = vi.fn<typeof fetch>().mockResolvedValue(Response.json(true));
  vi.stubGlobal("fetch", access);
  const command = request("/eve/v1/session", "POST");
  command.headers.delete("x-chatjs-deletion");
  const send = new Request(command.url, {
    body: JSON.stringify({
      operationId: reservationId,
      message: "private draft",
    }),
    headers: command.headers,
    method: "POST",
  });
  expect(await authenticateEveGateway(send)).toMatchObject({
    attributes: { chatjsReservationId: reservationId },
  });
  expect(mocks.mapping).not.toHaveBeenCalled();
  const [call] = access.mock.calls;
  expect(await new Request(...call).json()).toEqual({
    operation: "access",
    input: {
      ownerId: "owner",
      method: "POST",
      path: "/eve/v1/session",
      deletion: false,
      reservationId,
    },
  });
});
