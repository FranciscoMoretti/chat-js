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
    [
      "integrations/board/generation-queries.ts",
      "integrations/board/generation-client.ts",
    ],
    [],
    ["drizzle-orm", "zod"]
  ),
  shared("popover-button", ["ui/popover-button.tsx"], ["button", "popover"]),
  shared("image-artifacts", ["integrations/artifacts/images.ts"], [], ["zod"]),
  shared("chat-transcript", ["integrations/chat/chat-transcript.tsx"]),
  shared("required-credentials", [
    "integrations/setup/required-credentials.ts",
  ]),
  shared("scoped-sessions", [
    "integrations/chat/scoped-sessions.ts",
    "integrations/chat/session-client.ts",
    "integrations/chat/session-operations.ts",
    "integrations/chat/session-credentials.ts",
    "integrations/chat/session-address.ts",
  ]),
  shared(
    "conversation-maintenance",
    ["integrations/chat/conversation-maintenance.ts"],
    [],
    ["drizzle-orm"]
  ),
  shared("electron-protocol", ["integrations/chat/electron-protocol.ts"]),
  shared("generated-files", ["integrations/chat/generated-files.ts"]),
  shared(
    "media-generation",
    [
      "integrations/media/media-generation.ts",
      "integrations/media/tool-context.ts",
      "integrations/media/tool-cost.ts",
      "integrations/media/tool-models.ts",
    ],
    ["@chatjs/generated-files"]
  ),
  shared("settings-page", [
    "integrations/chat/settings-page.tsx",
    "integrations/chat/preload-query.ts",
  ]),
  shared("model-features", ["ui/features-config.ts"], [], ["lucide-react"]),
  shared(
    "image-actions",
    ["integrations/artifacts/image-actions.tsx"],
    [],
    ["sonner"]
  ),
  shared("viewer-action", ["ui/viewer-action.tsx"], ["button", "dialog"]),
  shared("video-player", ["integrations/artifacts/video-player.tsx"]),
  shared(
    "artifact-download",
    ["integrations/artifacts/artifact-download-action.tsx"],
    [],
    ["sonner"]
  ),
  shared(
    "file-artifact-card",
    ["integrations/artifacts/file-artifact-card.tsx"],
    ["@chatjs/artifact-download"]
  ),
];
