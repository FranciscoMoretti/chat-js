import { selectHostingTarget } from "../../../registry/project-configuration";
import { test, expect } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { installationSelectionSchema } from "../../../registry/installation";
import { resolveInfrastructure } from "../../../registry/infrastructure";
import { decodeAppPreset, encodeAppPreset } from "../../../registry/app-preset";
import { createSelectionFromFlags } from "./create-menu";
import { renderHostingGuide, writeProjectHosting } from "./project-hosting";
import { writeAgentConfiguration } from "./agent-configuration";

test.each([false, true])(
  "connected Board keeps provider variables when app-side generation is %s",
  async (required) => {
    const selection = await createSelectionFromFlags(".", {
      app: "board",
      connectAgent: true,
    });
    const cwd = await mkdtemp(path.join(tmpdir(), "board-connection-"));
    const sample = path.join(cwd, ".env.example");
    try {
      const source = await Bun.file(
        path.join(import.meta.dir, "../../../web/starter/.env.example")
      ).text();
      await writeFile(sample, source);
      await writeProjectHosting(
        cwd,
        selection,
        required ? [{ requiresGateway: true }] : []
      );
      const example = await Bun.file(sample).text();
      expect(example.includes("AI_GATEWAY_API_KEY=")).toBe(required);
      expect(example).toContain("EVE_INTERNAL_ORIGIN=");
      expect(example).not.toContain("EVE_GATEWAY_SECRET=");
      expect(example).not.toContain("WORKFLOW_POSTGRES_URL=");
      expect(example).toContain("AUTH_GITHUB_ID=");
      expect(example).not.toMatch(
        /AUTH_GOOGLE|VERCEL_APP_CLIENT|CRON_SECRET|EVE_SANDBOX_IMAGE_TAG|Guest admissions/u
      );
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  }
);

test.each(["chat", "board"] as const)(
  "%s defaults to private disk on a Node host and preserves explicit storage",
  async (app) => {
    const project = await createSelectionFromFlags(".", {
      app,
      hosting: "self-hosted",
      database: "neon",
    });
    const plan = resolveInfrastructure(project);
    expect(plan).toMatchObject({
      database: "neon",
      workflows: "postgres",
      storage: "fs",
      sandbox: app === "chat",
    });
    expect(
      resolveInfrastructure(selectHostingTarget(project, "vercel").selection)
        .storage
    ).toBe("vercel-blob");
    const memory = await createSelectionFromFlags(".", {
      app,
      hosting: "self-hosted",
      storageProvider: "memory",
    });
    expect(resolveInfrastructure(memory).storage).toBe("memory");
    const remote = { source: "r2", options: { bucket: "shared" } };
    expect(
      selectHostingTarget({ ...project, storage: remote }, "vercel").selection
        .storage
    ).toEqual(remote);
  }
);

test("managed Board includes storage but keeps the accounts database", async () => {
  const project = await createSelectionFromFlags(".", {
    app: "board",
    database: "supabase",
  });
  expect(resolveInfrastructure(project)).toMatchObject({
    database: "supabase",
    app: { kind: "board", backend: "managed" },
    storage: undefined,
    sandbox: false,
  });
  expect(project.storage).toBeUndefined();
  expect(
    resolveInfrastructure({ ...project, storage: { source: "memory-storage" } })
      .issues
  ).toEqual([]);
  expect(project.sandbox).toBeUndefined();
  const guide = renderHostingGuide(project);
  expect(guide).toContain("BOARD_OWNER_EMAIL");
  expect(guide).toContain("board:seed");
  expect(guide).not.toContain("FACTORY.md");
  const selfHosted = renderHostingGuide(
    selectHostingTarget(project, "self-hosted").selection
  );
  expect(selfHosted).toContain("board:build");
  expect(selfHosted).not.toContain("board:seed");
  expect(selectHostingTarget(project, "self-hosted").selection.app).toEqual({
    kind: "board",
    backend: "postgres",
  });
});

test("a native worker only requests dependencies used by the selected channels and world", async () => {
  const project = await createSelectionFromFlags(".", {
    app: "none",
    hosting: "self-hosted",
  });
  expect(resolveInfrastructure(project)).toMatchObject({
    database: undefined,
    storage: undefined,
    workflows: "local",
    web: false,
    redis: false,
  });
  expect(
    resolveInfrastructure({ ...project, channels: ["whatsapp"] }).redis
  ).toBe(true);
  const hosted = await createSelectionFromFlags(".", {
    app: "none",
    hosting: "self-hosted",
    workflows: "postgres",
    database: "railway",
  });
  const selection = decodeAppPreset(encodeAppPreset(hosted));
  expect(selection.hosting).toEqual({
    target: "self-hosted",
    database: "railway",
    workflows: "postgres",
  });
  const cwd = await mkdtemp(path.join(tmpdir(), "native-hosting-"));
  try {
    await writeFile(
      path.join(cwd, "package.json"),
      JSON.stringify({
        scripts: { dev: "eve dev" },
        dependencies: { eve: "1.33.0" },
      })
    );
    await writeProjectHosting(cwd, selection);
    await writeAgentConfiguration(cwd, selection.agent, {
      postgres: resolveInfrastructure(selection).workflows === "postgres",
    });
    const contents = async (file: string) =>
      await Bun.file(path.join(cwd, file)).text();
    expect(JSON.parse(await contents("package.json"))).toMatchObject({
      scripts: { dev: "eve dev", "db:migrate": "bootstrap" },
      dependencies: { "@workflow/world-postgres": "5.9.0" },
    });
    expect(await contents("HOSTING.md")).toContain("Railway");
    expect(await contents(".env.example")).toContain("WORKFLOW_POSTGRES_URL=");
    expect(await contents("agent/agent.ts")).toContain(
      'world: "@workflow/world-postgres"'
    );
    expect(await contents("agent/agent.ts")).not.toContain("projectAgent");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test.each([
  { app: { kind: "board", backend: "managed" }, storage: { source: "s3" } },
  { storage: { source: "fs" } },
  { storage: { source: "@chatjs/fs-storage" } },
  { storage: { source: "fs-storage" } },
  {
    app: { kind: "none" },
    hosting: { target: "vercel", workflows: "postgres" },
  },
  {
    app: { kind: "none" },
    hosting: { target: "self-hosted", database: "neon" },
  },
  {
    app: { kind: "chat" },
    hosting: { target: "self-hosted", workflows: "local" },
  },
  { app: { kind: "board", backend: "postgres", hosting: "self-hosted" } },
  {
    app: { kind: "board", backend: "managed" },
    hosting: { target: "self-hosted" },
  },
  { hosting: { target: "self-hosted", databaseUrl: "secret" } },
])("rejects incompatible or unsupported infrastructure %j", (input) => {
  expect(installationSelectionSchema.safeParse(input).success).toBe(false);
});

test("web setup includes credentials only for selected sign-in providers", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "chat-auth-example-"));
  try {
    await writeProjectHosting(cwd, {
      app: { kind: "chat" },
      plugins: [],
      tools: [],
      auth: ["google"],
    });
    const sample = await Bun.file(path.join(cwd, ".env.example")).text();
    expect(sample).toContain("AUTH_GOOGLE_ID=");
    expect(sample).toContain("AUTH_GOOGLE_SECRET=");
    expect(sample).not.toMatch(/AUTH_GITHUB|VERCEL_APP_CLIENT/u);
    expect(sample).toContain("CRON_SECRET=");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
