import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { expect, test } from "bun:test";
import {
  shouldCopyChatAppFile,
  shouldCopyProductFile,
  shouldCopyElectronFile,
} from "./scaffold-content";
import chatTests from "./chat-starter-tests.json";
import { nextHost } from "../../../web/next-host";
import path from "node:path";
import { tmpdir } from "node:os";

test("the web host contains shared source and no app-owned routes or tables", async () => {
  const host = await nextHost();
  expect(host.has("app/api/health/route.ts")).toBe(true);
  expect(host.has("lib/readiness.ts")).toBe(true);
  for (const app of ["chat", "board"] as const) {
    expect(shouldCopyProductFile(app, "application.mts", host)).toBe(false);
  }
  expect(host.has("components/composer/composer.tsx")).toBe(true);
  expect(host.has("lib/db/auth-schema.ts")).toBe(true);
  for (const file of [
    "app/page.tsx",
    "integrations/database.ts",
    "lib/db/schema.ts",
    "lib/eve/single-turn.ts",
    "lib/eve/model-selection.ts",
  ]) {
    expect(host.has(file)).toBe(false);
  }
});

test.each([
  {
    excluded: [
      "agent/channels/slack.ts",
      "agent/connections/notion.ts",
      "chatjs/installed-source.json",
      "chatjs/installed-dependencies.json",
      "chatjs/retained-plugin-schemas.json",
      "chatjs/removed-plugins/prior/source.ts.bak",
      "chatjs/replaced-prior/config.ts",
      "evals/my-eval.eval.ts",
      "components/ui/example-visual-fixture.tsx",
      "tests/visual/eve-tool-results.browser.tsx",
      "tests/opaque-fixture.ts",
      "tests/helpers/maintainer-only.ts",
      "vitest.another-suite.config.ts",
      "playwright.config.ts",
      "tests/visual/sandbox.css",
      "tests/layout-primitives.visual.css",
      "tests/visual/pages/chat.browser.tsx",
      "lib/db/eve-subagents.test.ts",
      "lib/db/eve-guest-rate.test.ts",
      "lib/db/eve-query-lookups.test.ts",
      "lib/db/mcp-oauth-lock.test.ts",
      "app/api/mcp/oauth/callback/route.test.ts",
      "lib/eve/research-availability.test.ts",
      "lib/eve/research-delivery.test.ts",
      "lib/eve/tool-usage.test.ts",
      "lib/eve/model-runtime.test.ts",
      "docs/single-agent-verification.md",
      "scripts/worktree-setup.sh",
      "components/test-dom-harness.ts",
      "tests/native-research-runtime.ts",
      "tests/fixtures/eve-oauth-mcp-server.ts",
      "tests/fixtures/eve-oauth-mcp-server.test.ts",
      "scripts/db-branch-create.sh",
      "scripts/db-branch-delete.sh",
      "scripts/db-branch-use.sh",
      "scripts/with-db.sh",
    ],
    filter: shouldCopyChatAppFile,
    name: "ChatJS",
  },
  {
    excluded: [
      "release/app.zip",
      "out/ChatJS.app/Contents/Resources/app.asar",
      "branding.json",
    ],
    filter: shouldCopyElectronFile,
    name: "Electron",
  },
])(
  "copying $name excludes private environments and generated artifacts at any depth",
  async ({ filter, excluded }) => {
    const root = await mkdtemp(path.join(tmpdir(), "scaffold-content-"));
    const source = path.join(root, "source");
    const destination = path.join(root, "app");
    const privateFiles = [
      ".env",
      ".env.local",
      ".env.production.local",
      ".env.worktree.local",
      "nested/.env.test",
      "tsconfig.tsbuildinfo",
      "nested/custom.tsbuildinfo",
      ".devtools/session.json",
      ".next/cache.json",
      "uiverify-archive/snapshots/capture.json",
      "nested/uiverify-archive/resources/asset.png",
      ".vercel/project.json",
      "guest/.vercel/output/config.json",
      ...excluded,
    ];
    const retainedFiles = [
      ".env.example",
      "nested/.env.example",
      "app/page.tsx",
      "agent/channels/eve.ts",
      "lib/eve/message-delivery.test.ts",
      "tests/chat.e2e.ts",
      "tests/helpers/eve-tool-context.ts",
      "playwright.chat.config.ts",
      "chatjs/generated/tools.ts",
      "chatjs/core/ui/slots.tsx",
      "chatjs/plugins/example/app-ui.ts",
      "chatjs/tools/example/tool.ts",
      "chatjs/providers/gateway.ts",
    ];
    try {
      await Promise.all(
        [...privateFiles, ...retainedFiles].map(async (file) => {
          const target = path.join(source, file);
          await mkdir(path.dirname(target), { recursive: true });
          await writeFile(target, "synthetic fixture");
        })
      );
      await cp(source, destination, {
        filter: (file) => filter(path.relative(source, file)),
        recursive: true,
      });
      const privateCopies = await Promise.all(
        privateFiles.map(
          async (file) => await Bun.file(path.join(destination, file)).exists()
        )
      );
      expect(privateCopies).toEqual(privateFiles.map(() => false));
      const retainedCopies = await Promise.all(
        retainedFiles.map(
          async (file) => await readFile(path.join(destination, file), "utf-8")
        )
      );
      expect(retainedCopies).toEqual(
        retainedFiles.map(() => "synthetic fixture")
      );
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  }
);

test("Board distributes new product modules and keeps local state and mirrored UI out", async () => {
  const host = await nextHost();
  const include = (file: string) =>
    shouldCopyProductFile("board", path.normalize(file), host);
  for (const file of [
    "app/calendar/page.tsx",
    "lib/new-feature.ts",
    "integrations/factory/bun.lock",
    "integrations/factory/agent/lib/git/git",
  ]) {
    expect(include(file)).toBe(true);
  }
  for (const file of [
    "app/layout.tsx",
    "components/ui/button.tsx",
    "components/account-menu.tsx",
    "tests/config.ts",
    "lib/db/migrations/0000.sql",
    ".board/store.sqlite",
    "integrations/factory/.env.local",
    "integrations/factory/.eve/build/index.js",
    "chatjs/generated/installed.ts",
    "integrations/factory/hosting/backend.ts",
  ]) {
    expect(include(file)).toBe(false);
  }
});

test("only opted-in tests ship, and every listed file exists", async () => {
  for (const file of [
    "lib/eve/new-research.test.ts",
    "app/experimental.spec.tsx",
    "lib/ai/next.test.mts",
  ]) {
    expect(shouldCopyChatAppFile(file)).toBe(false);
  }
  expect(new Set(chatTests).size).toBe(chatTests.length);
  await Promise.all(
    chatTests.map(async (file) => {
      expect(shouldCopyChatAppFile(file)).toBe(true);
      expect(
        await Bun.file(
          path.resolve(import.meta.dir, "../../../../apps/chat", file)
        ).exists()
      ).toBe(true);
    })
  );
});
