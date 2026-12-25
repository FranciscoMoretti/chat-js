import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/auth/[...all]/route";
import { getAuth } from "./auth";
import { getDb } from "./db/client";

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
  const response = await GET(
    new Request("http://localhost:3000/api/auth/get-session")
  );
  expect(response.ok).toBe(true);
  expect(await response.json()).toBeNull();
  expect(getAuth()).toBe(getAuth());
  expect(getDb).toHaveBeenCalledTimes(1);
});
