import { mkdir, readFile, writeFile } from "node:fs/promises";
import pathModule from "node:path";
import boardPackage from "./package.json";

const boardRoot = new URL("./", import.meta.url);

export const boardSourcePath = (path: string) =>
  new URL(
    path.startsWith("components/factory-board/") ? path : `scaffold/${path}`,
    boardRoot
  );

const factoryItems = {
  "factory-board": {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    type: "registry:item",
    name: "factory-board",
    title: "Factory Board interface",
    description:
      "The ChatJS Factory Board interface, server routes, and application configuration.",
    dependencies: [
      `@vercel/board@${boardPackage.dependencies["@vercel/board"]}`,
    ],
    registryDependencies: ["context-menu", "toggle"],
    files: [
      "app/api/factory-board/[...path]/route.ts",
      "app/board/[[...path]]/installed-board.tsx",
      "app/board/[[...path]]/page.tsx",
      "application.config.ts",
      "integrations/factory/lib/board-origin.ts",
      "next.config.ts",
      "proxy.ts",
      "scripts/install-factory.mts",
      "scripts/seed-factory-board.ts",
      "vercel.json",
      "components/factory-board/board-attachments.tsx",
      "components/factory-board/board-client.ts",
      "components/factory-board/board-composer.tsx",
      "components/factory-board/board-content.tsx",
      "components/factory-board/board-location.ts",
      "components/factory-board/board-message.tsx",
      "components/factory-board/board-search-props.ts",
      "components/factory-board/board-sidebar.tsx",
      "components/factory-board/board-thread.tsx",
      "components/factory-board/channel-glyph.tsx",
      "components/factory-board/factory-board.tsx",
      "components/factory-board/new-channel.tsx",
      "components/factory-board/use-board-view.ts",
    ],
  },
  "factory-worker": {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    type: "registry:item",
    name: "factory-worker",
    title: "Named Factory Eve worker",
    description:
      "Factory's agent project, Board trigger and worker host, with the original Eve distribution.",
    files: [
      "app/api/board/[[...path]]/route.ts",
      "app/api/board-scheduler/route.ts",
      "app/api/launcher/steps/route.ts",
      "integrations/factory/LICENSE",
      "integrations/factory/agent/agent.ts",
      "integrations/factory/agent/channels/eve.ts",
      "integrations/factory/agent/extensions/browser.ts",
      "integrations/factory/agent/hooks/credentials.ts",
      "integrations/factory/agent/hooks/research-report.ts",
      "integrations/factory/agent/instructions/board.ts",
      "integrations/factory/agent/instrumentation/otel.ts",
      "integrations/factory/agent/lib/board-client.ts",
      "integrations/factory/agent/lib/board.ts",
      "integrations/factory/agent/lib/direct-reply.ts",
      "integrations/factory/agent/lib/mentions.ts",
      "integrations/factory/agent/lib/publish-text.ts",
      "integrations/factory/agent/lib/credentials.ts",
      "integrations/factory/agent/lib/git/git",
      "integrations/factory/agent/lib/git/git-push.mjs",
      "integrations/factory/agent/lib/identity.ts",
      "integrations/factory/agent/lib/instructions.ts",
      "integrations/factory/agent/lib/policy.ts",
      "integrations/factory/agent/lib/research-report.ts",
      "integrations/factory/agent/lib/services.ts",
      "integrations/factory/agent/lib/tokens.ts",
      "integrations/factory/agent/lib/vb-tool.ts",
      "integrations/factory/agent/lib/wake.ts",
      "integrations/factory/agent/sandbox.ts",
      "integrations/factory/agent/skills/add-service/SKILL.md",
      "integrations/factory/agent/skills/board/SKILL.md",
      "integrations/factory/agent/skills/check-ins/SKILL.md",
      "integrations/factory/agent/skills/feedback/SKILL.md",
      "integrations/factory/agent/skills/onboard-repo/SKILL.md",
      "integrations/factory/agent/skills/open-pr/SKILL.md",
      "integrations/factory/agent/skills/pr-lifecycle/SKILL.md",
      "integrations/factory/agent/skills/reproduce-bug/SKILL.md",
      "integrations/factory/agent/skills/review-pr/SKILL.md",
      "integrations/factory/agent/skills/try-it/SKILL.md",
      "integrations/factory/agent/skills/ui-demo/SKILL.md",
      "integrations/factory/agent/skills/ui-demo/scripts/ui-demo",
      "integrations/factory/agent/tools/agent.ts",
      "integrations/factory/agent/tools/bash.ts",
      "integrations/factory/agent/tools/edit_file.ts",
      "integrations/factory/agent/tools/end_turn.ts",
      "integrations/factory/agent/tools/grep.ts",
      "integrations/factory/agent/tools/narrate.ts",
      "integrations/factory/agent/tools/read_fixture_policy.ts",
      "integrations/factory/agent/tools/setup_steps.ts",
      "integrations/factory/agent/tools/vb.ts",
      "integrations/factory/app/api/board/[[...path]]/channels.ts",
      "integrations/factory/app/api/board/[[...path]]/factory.ts",
      "integrations/factory/app/api/board/[[...path]]/github.ts",
      "integrations/factory/app/api/board/[[...path]]/route.ts",
      "integrations/factory/bun.lock",
      "integrations/factory/lib/dispatch-wake.ts",
      "integrations/factory/lib/first-task.ts",
      "integrations/factory/lib/fixture-slack.ts",
      "integrations/factory/lib/github.ts",
      "integrations/factory/lib/launcher.ts",
      "integrations/factory/lib/local-board.ts",
      "integrations/factory/lib/markdown.ts",
      "integrations/factory/lib/onboard.ts",
      "integrations/factory/lib/overview.ts",
      "integrations/factory/lib/page-board.ts",
      "integrations/factory/lib/project.ts",
      "integrations/factory/lib/running.ts",
      "integrations/factory/lib/setup.ts",
      "integrations/factory/package.json",
      "scripts/dev-factory.mts",
      "integrations/factory/lib/agent-settings.ts",
      "integrations/factory/lib/gateway.ts",
      "integrations/factory/lib/account-schema.ts",
      "integrations/factory/lib/board-account.ts",
      "integrations/factory/lib/board-storage.ts",
    ],
  },
  "factory-agent": {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    name: "factory-agent",
    type: "registry:item",
    title: "Factory agent preset",
    description:
      "Editable capabilities supported by Factory’s pinned Eve worker.",
    files: [
      "integrations/factory/agent-preset.json",
      "scripts/factory-agent.mts",
    ],
  },
} as const;

export const readFactoryItem = async (id: keyof typeof factoryItems) => {
  const { files, ...metadata } = factoryItems[id];
  return {
    ...metadata,
    files: await Promise.all(
      files.map(async (path) => ({
        type: "registry:file" as const,
        path,
        target: `~/${path}`,
        content: await readFile(boardSourcePath(path), "utf-8"),
      }))
    ),
  };
};

export const writeBoardTemplate = async (destination: string) => {
  const { files: board } = await readFactoryItem("factory-board");
  const { files: worker } = await readFactoryItem("factory-worker");
  const { files: agent } = await readFactoryItem("factory-agent");
  const appFiles = [
    "integrations/database.ts",
    "lib/eve/worker-dependencies.ts",
  ];
  const host = await Promise.all(
    appFiles.map(async (file) => ({
      path: file,
      content: await readFile(boardSourcePath(file), "utf-8"),
    }))
  );
  await Promise.all(
    [...board, ...worker, ...agent, ...host]
      .filter(({ path: file }) => file !== "scripts/install-factory.mts")
      .map(async ({ path: file, content }) => {
        const target = pathModule.join(destination, file);
        await mkdir(pathModule.dirname(target), { recursive: true });
        await writeFile(target, content);
      })
  );
};
