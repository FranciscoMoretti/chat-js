import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";

export { workerRoot as boardWorkerPath } from "./scaffold/lib/eve/worker-root";

export const boardTemplateFiles = [
  "FACTORY.md",
  "app/api/board-scheduler/route.ts",
  "app/api/board/[[...path]]/route.ts",
  "app/api/factory-board/[...path]/route.ts",
  "app/api/launcher/steps/route.ts",
  "app/board/[[...path]]/installed-board.tsx",
  "app/board/[[...path]]/page.tsx",
  "app/page.tsx",
  "application.config.ts",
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
  "integrations/database.ts",
  "integrations/factory/LICENSE",
  "integrations/factory/agent-preset.json",
  "integrations/factory/agent/agent.ts",
  "integrations/factory/agent/channels/eve.ts",
  "integrations/factory/agent/extensions/browser.ts",
  "integrations/factory/agent/hooks/credentials.ts",
  "integrations/factory/agent/instructions/board.ts",
  "integrations/factory/agent/instrumentation/otel.ts",
  "integrations/factory/agent/lib/board-client.ts",
  "integrations/factory/agent/lib/board.ts",
  "integrations/factory/agent/lib/credentials.ts",
  "integrations/factory/agent/lib/direct-reply.ts",
  "integrations/factory/agent/lib/git/git",
  "integrations/factory/agent/lib/git/git-push.mjs",
  "integrations/factory/agent/lib/identity.ts",
  "integrations/factory/agent/lib/instructions.ts",
  "integrations/factory/agent/lib/mentions.ts",
  "integrations/factory/agent/lib/policy.ts",
  "integrations/factory/agent/lib/publish-answer.ts",
  "integrations/factory/agent/lib/publish-text.ts",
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
  "integrations/factory/agent/tools/github_issue.ts",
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
  "integrations/factory/lib/account-schema.ts",
  "integrations/factory/lib/agent-settings.ts",
  "integrations/factory/lib/board-account.ts",
  "integrations/factory/lib/board-membership.ts",
  "integrations/factory/lib/board-origin.ts",
  "integrations/factory/lib/board-storage.ts",
  "integrations/factory/hosting/backend.ts",
  "integrations/factory/hosting/direct-github.ts",
  "integrations/factory/hosting/storage.ts",
  "integrations/factory/hosting/sync.ts",
  "integrations/factory/lib/dispatch-wake.ts",
  "integrations/factory/lib/first-task.ts",
  "integrations/factory/lib/fixture-slack.ts",
  "integrations/factory/lib/gateway.ts",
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
  "lib/eve/worker-dependencies.ts",
  "lib/eve/worker-root.ts",
  "next.config.ts",
  "proxy.ts",
  "scripts/dev-factory.mts",
  "scripts/factory-agent.mts",
  "scripts/seed-factory-board.ts",
  "vercel.json",
] as const;

const templateSource = (file: (typeof boardTemplateFiles)[number]): URL => {
  if (file === "integrations/factory/agent-preset.json") {
    return new URL("agent-preset.json", import.meta.url);
  }
  if (file.startsWith("integrations/factory/hosting/")) {
    return new URL(
      `../../packages/hosting/board/${path.basename(file)}`,
      import.meta.url
    );
  }
  return new URL(
    file.startsWith("components/factory-board/") ? file : `scaffold/${file}`,
    import.meta.url
  );
};

export const writeBoardTemplate = async (destination: string) => {
  await Promise.all(
    boardTemplateFiles.map(async (file) => {
      const target = path.join(destination, file);
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(templateSource(file), target);
    })
  );
};
