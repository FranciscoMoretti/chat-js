import type { RegistryItem } from "shadcn/schema";

// Shared dependencies are ordinary shadcn source bundles. They have no
// ChatJS metadata, application entry points or runtime registration.
const shared = (
  name: string,
  files: readonly string[],
  options: Pick<
    RegistryItem,
    "description" | "dependencies" | "registryDependencies"
  > = {}
): RegistryItem => ({
  name,
  type: "registry:item",
  ...options,
  files: files.map((file) => ({
    path: `src/${file}`,
    target: `~/chatjs/${file}`,
    type: "registry:file" as const,
  })),
});

export const boardThreadFiles = [
  "shared/board/thread-protocol.ts",
  "shared/board/thread-channel.ts",
  "shared/board/thread-model.ts",
  "shared/board/direct-reply.ts",
] as const;

export const boardDependencies = ["ai", "zod", "@ai-sdk/provider"];

export const connectedBoardFiles = [
  ...boardThreadFiles,
  "shared/board/connection.ts",
  "shared/board/participation.ts",
] as const;

export const sharedItems = [
  shared("board-thread-channel", connectedBoardFiles, {
    dependencies: boardDependencies,
  }),
  shared(
    "board-generation",
    ["shared/board/generation-queries.ts", "shared/board/generation-client.ts"],
    { dependencies: ["drizzle-orm", "zod"] }
  ),
  shared("postgres-lock", ["shared/postgres/lock.ts"], {
    dependencies: ["postgres"],
  }),
  shared("popover-button", ["ui/popover-button.tsx"], {
    registryDependencies: ["button", "popover"],
  }),
  shared("image-modal", ["shared/artifacts/image-modal.tsx"], {
    dependencies: ["lucide-react"],
    registryDependencies: ["dialog", "@chatjs/image-actions"],
  }),
  shared("image-artifacts", ["shared/artifacts/images.ts"], {
    dependencies: ["zod"],
  }),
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
    { dependencies: ["drizzle-orm"] }
  ),
  shared("electron-protocol", ["shared/chat/electron-protocol.ts"]),
  shared("generated-files", ["shared/chat/generated-files.ts"], {
    dependencies: ["files-sdk"],
  }),
  shared(
    "media-generation",
    [
      "shared/media/media-generation.ts",
      "shared/media/tool-context.ts",
      "shared/media/tool-cost.ts",
      "shared/media/tool-models.ts",
    ],
    { registryDependencies: ["@chatjs/generated-files"] }
  ),
  shared("settings-page", [
    "shared/chat/settings-page.tsx",
    "shared/chat/preload-query.ts",
  ]),
  shared("model-features", ["ui/features-config.ts"], {
    dependencies: ["lucide-react"],
  }),
  shared("image-actions", ["shared/artifacts/image-actions.tsx"], {
    dependencies: ["sonner"],
  }),
  shared("viewer-action", ["ui/viewer-action.tsx"], {
    registryDependencies: ["button", "dialog"],
  }),
  shared("video-player", ["shared/artifacts/video-player.tsx"]),
  shared(
    "artifact-download",
    ["shared/artifacts/artifact-download-action.tsx"],
    { dependencies: ["sonner"] }
  ),
  shared("file-artifact-card", ["shared/artifacts/file-artifact-card.tsx"], {
    registryDependencies: ["@chatjs/artifact-download"],
  }),
  shared("spreadsheet-grid", ["ui/spreadsheet/grid.tsx"], {
    description:
      "Shared spreadsheet grid for document editing and read-only file previews.",
    dependencies: [
      "papaparse",
      "@types/papaparse",
      "react-data-grid",
      "next-themes",
    ],
  }),
  shared("model-logo", ["ui/model-logo.tsx"], {
    description: "Display the provider logo of a chat model.",
  }),
  shared(
    "model-selector-ui",
    [
      "ui/model-selector/model-selector-view.tsx",
      "ui/model-selector/use-optimistic-model-selection.ts",
    ],
    {
      description:
        "Model search, filters and option rows shared by the composer pickers.",
      registryDependencies: [
        "badge",
        "button",
        "checkbox",
        "input-group",
        "label",
        "popover",
        "@chatjs/model-logo",
      ],
      dependencies: ["@base-ui/react", "cmdk", "lucide-react"],
    }
  ),
  shared(
    "chat-model-selector",
    ["shared/chat/login-cta-banner.tsx", "shared/chat/model-selector.tsx"],
    {
      description:
        "Connect the model picker to Chat's session and model catalog.",
      registryDependencies: [
        "@chatjs/model-selector-ui",
        "@chatjs/model-features",
        "@chatjs/popover-button",
      ],
      dependencies: ["motion"],
    }
  ),
  shared(
    "search-core",
    [
      "ui/search/use-search.ts",
      "ui/search/search-command.tsx",
      "ui/search/use-debounced-search.ts",
    ],
    {
      description: "Search queries, debouncing and keyboard navigation.",
      registryDependencies: ["command"],
      dependencies: ["@tanstack/react-query"],
    }
  ),
  shared(
    "search-ui",
    ["ui/search/search.tsx", "ui/search/search-results-view.tsx"],
    {
      description: "Search dialog and results panel.",
      registryDependencies: [
        "@chatjs/search-core",
        "dialog",
        "alert",
        "button",
        "empty",
        "skeleton",
      ],
      dependencies: ["lucide-react"],
    }
  ),
];
