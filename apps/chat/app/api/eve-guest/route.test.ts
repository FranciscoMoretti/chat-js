import { beforeEach, expect, test, vi } from "vitest";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { readGuestCredential } from "@/chatjs/plugins/guest-chat/guest-credential";
import { z } from "zod";

import { POST } from "@/chatjs/plugins/guest-chat/routes/create-session";

const HTTP_STATUS = {
  badGateway: 502,
  badRequest: 400,
  forbidden: 403,
  internalServerError: 500,
  ok: 200,
  serviceUnavailable: 503,
};

// Keep the native HeadersInit tuple-array contract when passing captured headers
// to the Headers constructor; the remaining request fields are deeply readonly.
type ReadonlyFetchInit = Omit<ReadonlyNativeSurface<RequestInit>, "headers"> & {
  readonly headers?: RequestInit["headers"];
};

const mocks = vi.hoisted(() => ({
  fetch:
    vi.fn<
      (
        input: ReadonlyNativeSurface<RequestInfo | URL>,
        init: ReadonlyFetchInit
      ) => Response | Promise<Response>
    >(),
  model: vi.fn(),
  create: vi.fn(),
  bind: vi.fn(),
  ip: vi.fn(),
}));
const settings = vi.hoisted(
  (): {
    APP_URL: string | undefined;
    EVE_GATEWAY_SECRET: string;
    EVE_INTERNAL_ORIGIN: string;
    VERCEL: string;
    VERCEL_URL: string;
  } => ({
    APP_URL: "https://chat.example",
    EVE_GATEWAY_SECRET: "test-guest-signing-secret-at-least-32-characters",
    EVE_INTERNAL_ORIGIN: "https://separate-worker.example",
    VERCEL: "",
    VERCEL_URL: "",
  })
);
vi.mock("@/lib/eve/connection-env", () => ({ getEveEnv: () => settings }));
vi.mock("@/lib/env", () => ({ env: settings }));
vi.mock("@vercel/oidc", () => ({
  getVercelOidcTokenSync: () => "invocation-token",
}));
vi.mock("@/chatjs/plugins/guest-chat/guest-queries", () => ({
  createGuestRuntimeSession: mocks.create,
  bindGuestRuntimeSession: mocks.bind,
}));
vi.mock("@/chatjs/integrations/chat/session-address", () => ({
  sessionRequestIpHash: mocks.ip,
}));
vi.mock("@/lib/auth", () => {
  throw new Error("Guest creation must not load account authentication");
});
vi.mock("@/lib/eve/model-selection", () => ({
  loadEveModelDefinition: mocks.model,
}));

vi.mock("@/lib/eve/deletion-lifecycle", () => {
  throw new Error("Guest admission must not load the account purge lifecycle");
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.create.mockResolvedValue({
    status: "ready",
    guest: { id: "00000000-0000-4000-8000-000000000001" },
  });
  mocks.bind.mockResolvedValue(true);
  mocks.ip.mockReturnValue("a".repeat(64));
  settings.VERCEL_URL = "";
  settings.VERCEL = "";
  settings.APP_URL = "https://chat.example";
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.fetch.mockImplementation(() =>
    Response.json({ sessionId: "owned-session" })
  );
});
const request = (body: unknown, origin = "https://chat.example"): Request =>
  new Request("https://chat.example/api/eve-guest", {
    body: JSON.stringify(body),
    headers: { origin },
    method: "POST",
  });

test("creates a native session without account state, returning only its scoped credential", async () => {
  const response = await POST(request({ modelId: "openai/gpt-5-nano" }));
  expect(response.status).toBe(HTTP_STATUS.ok);
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = z
    .object({ credential: z.string(), sessionId: z.string() })
    .parse(await response.json());
  expect(readGuestCredential(body.credential)).toMatchObject({
    modelId: "openai/gpt-5-nano",
    sessionId: body.sessionId,
  });
  const [[, init]] = mocks.fetch.mock.calls;
  const creation = readGuestCredential(
    (new Headers(init.headers).get("authorization") ?? "").slice(
      "Bearer ".length
    )
  );
  expect(creation?.sessionId).toBeUndefined();
  expect(creation?.ownerId).toBe(readGuestCredential(body.credential)?.ownerId);
});

test("rejects cross-origin and unauthorized model creation before calling EVE", async () => {
  const crossOrigin = await POST(
    request({ modelId: "openai/gpt-5-nano" }, "https://evil.example")
  );
  const premium = await POST(request({ modelId: "premium-model" }));
  const arbitrarySession = await POST(
    request({ modelId: "openai/gpt-5-nano", sessionId: "victim" })
  );
  expect(crossOrigin.status).toBe(HTTP_STATUS.forbidden);
  expect(premium.status).toBe(HTTP_STATUS.badRequest);
  expect(arbitrarySession.status).toBe(HTTP_STATUS.badRequest);
  expect(mocks.fetch).not.toHaveBeenCalled();
});

test("failed native creation never issues a browser credential", async () => {
  mocks.fetch.mockResolvedValue(
    new Response(null, { status: HTTP_STATUS.internalServerError })
  );
  const response = await POST(request({ modelId: "openai/gpt-5-nano" }));
  expect(response.status).toBe(HTTP_STATUS.badGateway);
  expect(await response.json()).not.toHaveProperty("credential");
});

test("rejects an unsafe session identifier before binding or issuing browser access", async () => {
  mocks.fetch.mockResolvedValue(Response.json({ sessionId: "session/other" }));
  const response = await POST(request({ modelId: "openai/gpt-5-nano" }));
  expect(response.status).toBe(HTTP_STATUS.badGateway);
  expect(mocks.bind).not.toHaveBeenCalled();
  expect(await response.json()).not.toHaveProperty("credential");
});

test("protected custom-domain bootstrap uses this deployment rather than a separate registered worker", async () => {
  settings.VERCEL = "1";
  settings.VERCEL_URL = "deployment.vercel.app";
  await POST(request({ modelId: "openai/gpt-5-nano" }));
  const [[url, init]] = mocks.fetch.mock.calls;
  expect(url).toEqual(new URL("https://deployment.vercel.app/eve/v1/session"));
  expect(new Headers(init.headers).get("x-vercel-trusted-oidc-idp-token")).toBe(
    "invocation-token"
  );
});
test("non-Vercel guest bootstrap stays on the application origin without leaking project identity", async () => {
  await POST(request({ modelId: "openai/gpt-5-nano" }));
  const [[url, init]] = mocks.fetch.mock.calls;
  expect(url).toEqual(new URL("https://chat.example/eve/v1/session"));
  expect(
    new Headers(init.headers).get("x-vercel-trusted-oidc-idp-token")
  ).toBeNull();
});

test("never sends a creation credential to a request-derived host", async () => {
  settings.APP_URL = undefined;
  const response = await POST(
    new Request("https://attacker.example/api/eve-guest", {
      body: JSON.stringify({ modelId: "openai/gpt-5-nano" }),
      headers: { origin: "https://attacker.example" },
      method: "POST",
    })
  );
  expect(response.status).toBe(HTTP_STATUS.serviceUnavailable);
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.fetch).not.toHaveBeenCalled();
});
