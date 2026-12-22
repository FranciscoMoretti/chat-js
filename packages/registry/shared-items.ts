import type { RegistryItem } from "shadcn/schema";

// Install ordinary source once even when several features depend on it.
const shared = (
  name: string,
  files: readonly string[],
  registryDependencies: string[] = [],
  dependencies: string[] = []
): RegistryItem => ({
  name,
  type: "registry:item",
  registryDependencies,
  dependencies,
  files: files.map((file) => ({
    path: `src/${file}`,
    target: `~/chatjs/${file}`,
    type: "registry:file" as const,
  })),
});

export const sharedItems = [
  shared(
    "board-generation",
    ["shared/board/generation-queries.ts", "shared/board/generation-client.ts"],
    [],
    ["drizzle-orm", "zod"]
  ),
  shared("postgres-lock", ["shared/postgres/lock.ts"], [], ["postgres"]),
  shared("popover-button", ["ui/popover-button.tsx"], ["button", "popover"]),
  shared("image-artifacts", ["shared/artifacts/images.ts"], [], ["zod"]),
  shared("chat-transcript", ["shared/chat/chat-transcript.tsx"]),
  shared("required-credentials", ["shared/setup/required-credentials.ts"]),
  shared("scoped-sessions", [
    "shared/chat/scoped-sessions.ts",
    "shared/chat/session-client.ts",
    "shared/chat/session-operations.ts",
    "shared/chat/session-credentials.ts",
    "shared/chat/session-address.ts",
  ]),
  shared(
    "conversation-maintenance",
    ["shared/chat/conversation-maintenance.ts"],
    [],
    ["drizzle-orm"]
  ),
  shared("electron-protocol", ["shared/chat/electron-protocol.ts"]),
  shared("generated-files", ["shared/chat/generated-files.ts"]),
  shared(
    "media-generation",
    [
      "shared/media/media-generation.ts",
      "shared/media/tool-context.ts",
      "shared/media/tool-cost.ts",
      "shared/media/tool-models.ts",
    ],
    ["@chatjs/generated-files"]
  ),
  shared("settings-page", [
    "shared/chat/settings-page.tsx",
    "shared/chat/preload-query.ts",
  ]),
  shared("model-features", ["ui/features-config.ts"], [], ["lucide-react"]),
  shared(
    "image-actions",
    ["shared/artifacts/image-actions.tsx"],
    [],
    ["sonner"]
  ),
  shared("viewer-action", ["ui/viewer-action.tsx"], ["button", "dialog"]),
  shared("video-player", ["shared/artifacts/video-player.tsx"]),
  shared(
    "artifact-download",
    ["shared/artifacts/artifact-download-action.tsx"],
    [],
    ["sonner"]
  ),
  shared(
    "file-artifact-card",
    ["shared/artifacts/file-artifact-card.tsx"],
    ["@chatjs/artifact-download"]
  ),
];
