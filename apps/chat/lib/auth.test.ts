import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/auth/[...all]/route";
import { getAuth } from "./auth";
import { getDb } from "./db/client";

vi.mock("./config", () => ({
  config: {
    appUrl: "http://localhost:3000",
    authentication: { github: true, google: false, vercel: false },
  },
}));
vi.mock("./db/client", () => ({ getDb: vi.fn(() => ({})) }));
vi.mock("./env", () => {
  throw new Error("Loading auth must not validate unrelated worker settings.");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

it("defers auth setup until a request, then shares a configured instance", async () => {
  expect(getDb).not.toHaveBeenCalled();
  vi.stubEnv("DATABASE_URL", "postgres://localhost/chatjs");
  vi.stubEnv("AUTH_SECRET", "");
  expect(getAuth).toThrow(/AUTH_SECRET/u);
  expect(getDb).not.toHaveBeenCalled();

  vi.stubEnv("AUTH_SECRET", "test-only-secret-for-local-session-requests");
  vi.stubEnv("AUTH_GOOGLE_ID", "disabled-client");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "disabled-secret");
  vi.stubEnv("AUTH_GITHUB_ID", "enabled-client");
  vi.stubEnv("AUTH_GITHUB_SECRET", "enabled-secret");
  const response = await GET(
    new Request("http://localhost:3000/api/auth/get-session")
  );
  expect(response.ok).toBe(true);
  expect(await response.json()).toBeNull();
  expect(getAuth()).toBe(getAuth());
  expect(getAuth().options.socialProviders?.google).toBeUndefined();
  expect(getAuth().options.socialProviders?.github).toMatchObject({
    clientId: "enabled-client",
  });
  expect(getDb).toHaveBeenCalledTimes(1);
});
