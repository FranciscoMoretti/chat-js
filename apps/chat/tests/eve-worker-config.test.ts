import { afterAll, expect, test, vi } from "vitest";
import { agentConfig } from "@/lib/agent-config";
import { resolveAccountedEveModel } from "@/lib/eve/model-accounting";
import { findSessionProfile } from "@/lib/eve/session-profile";

vi.hoisted(() => {
  vi.stubEnv("DATABASE_URL", "postgres://localhost:1/fixture");
  vi.stubEnv("AUTH_SECRET", "");
});
afterAll(() => {
  vi.unstubAllEnvs();
});

// The worker can load its project policy and accounting without browser sessions.
vi.mock("@/app.config", () => {
  throw new Error("Worker loaded app.config.ts");
});
vi.mock("@/lib/config", () => {
  throw new Error("Worker loaded the web configuration");
});
vi.mock("@/lib/env", () => {
  throw new Error("Worker loaded the web environment");
});

test("model accounting and session profiles load without web authentication", () => {
  expect(agentConfig.workflows.chat).toBeTruthy();
  expect(resolveAccountedEveModel).toBeTypeOf("function");
  expect(findSessionProfile).toBeTypeOf("function");
});
