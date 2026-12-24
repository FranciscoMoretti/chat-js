import { defineApplication } from "../../packages/registry/define-application";

const gateway = "lib/gateway.ts";
const boardBackends = ["managed", "postgres"] as const;
export const application = defineApplication((z) => ({
  selection: z.strictObject({
    kind: z.literal("board"),
    backend: z.enum(boardBackends).default("managed"),
  }),
  label: "Board",
  installer: "custom",
  reports: "thread",
  plugins: {
    capabilities: ["file-viewer-actions", "markdown", "desktop"],
    defaults: [
      "search",
      "image-viewer",
      "video-viewer",
      "attachment-uploads",
      "reactions",
      "device-notifications",
    ],
  },
  dependencies: ["database", "board"],
  infrastructure: {
    database: true,
    files: true,
    sandbox: false,
    managedBackend: {
      name: "managed",
      storageLabel: "Included with Vercel Board",
      choices: {
        managed: {
          label: "Vercel-managed",
          databaseNote: "PostgreSQL is required for ChatJS accounts.",
          caption: "Team Board",
          description:
            "Vercel stores Board conversations and tasks and runs scheduled work.",
        },
        postgres: {
          label: "Bring your own Postgres",
          databaseNote:
            "ChatJS and Board share one PostgreSQL database by default. Each personal workspace uses a separate schema. Set BOARD_DATABASE_URL only if you want a separate Board database.",
          caption: "Your database",
          description: "On Vercel, Queues handles Board schedules and retries.",
        },
      },
      selfHosted: "postgres",
      targetIssue: "Select Postgres for self-hosted Board.",
      storageIssue:
        "Managed Board includes file storage. Select the Postgres backend for a separate provider.",
    },
  },
  guidance: {
    storageNote: (source) =>
      ["memory", "vercel-blob", "fs"].includes(source)
        ? undefined
        : "Board uploads up to 4 MiB per file with this provider.",
    account: {
      note: "Each verified account gets a private workspace. Owners invite teammates from Members in workspace settings.",
      variables: [],
    },
    deployment: (selfHosted) => [
      {
        title: "Run locally",
        note: selfHosted
          ? "Use Node.js 24 or newer, Bun, Postgres, and Docker. Generate two different service secrets, then run bun run setup and bun run dev."
          : "Use Node.js 24 or newer and Bun. Generate a separate Board secret. Run bun run setup, then bun run dev. For a local demo, set BOARD_LOCAL=1 and BOARD_DEMO=1 before first sign-in.",
        variables: selfHosted
          ? ["BOARD_SECRET", "BOARD_WORKER_SECRET"]
          : ["BOARD_SECRET"],
      },
      {
        title: "Hosted access",
        note: selfHosted
          ? "Set your public HTTPS URL. Generate two distinct service secrets, then run bun run setup, bun run board:build, and bun run start on a persistent host with Docker."
          : "Use your production URL and register it with your sign-in providers. If you enable Vercel Deployment Protection, enable Trusted Sources for worker callbacks.",
        variables: selfHosted
          ? ["APP_URL", "BOARD_SECRET", "BOARD_WORKER_SECRET"]
          : ["APP_URL"],
      },
      ...(selfHosted
        ? [
            {
              title: "GitHub App (optional)",
              note: "Install your GitHub App on the repository, map it to a Board channel, and send signed events to /api/board/webhooks/github. See FACTORY.md in your app.",
              variables: [
                "BOARD_GITHUB_APP_ID",
                "BOARD_GITHUB_INSTALLATION_ID",
                "BOARD_GITHUB_PRIVATE_KEY",
                "BOARD_GITHUB_WEBHOOK_SECRET",
                "BOARD_GITHUB_APP_SLUG",
              ],
            },
          ]
        : []),
    ],
    connectionNote:
      "Board-triggered turns use a service identity. Connections that default to per-user OAuth need app-scoped credentials where supported, or a channel that authenticates a user.",
    memoryNote:
      "Memory providers manage retention independently of Board threads.",
    channelNote:
      "Choose Slack here for direct EVE replies. Slack sync mirrors threads only from the original team workspace.",
  },
  registryTools: false,
  modelPicker: false,
  setup: [
    "Sign in with a verified email to open your private workspace.",
    "Generate separate BOARD_SECRET and BOARD_WORKER_SECRET values with openssl rand -hex 32.",
  ],
  web: true,
  template: "board-app",
  packages: [
    "@agent-browser/eve",
    "@ai-sdk/gateway",
    "@chat-adapter/github",
    "@chat-adapter/slack",
    "@types/pg",
    "@vercel/blob",
    "@vercel/board",
    "@vercel/connect",
    "@vercel/queue",
    "@vercel/sandbox",
    "chat",
    "just-bash",
    "mdast-util-from-markdown",
    "pg",
  ],
  interactiveApproval: false,
  optional: [
    {
      // The UI demo recorder and the browser tools must share a named session.
      id: "extension/agent-browser",
      packages: ["@agent-browser/eve"],
      files: ["agent/extensions/browser.ts"],
      registryItem: true,
      title: "Agent Browser",
      description: "Use the browser tools in the agent sandbox.",
    },
    {
      id: "tool/narrate",
      files: ["agent/tools/narrate.ts", gateway],
      title: "Narrate",
      description:
        "Add voice and captions to an active Agent Browser recording. Requires Chromium and FFmpeg in the sandbox.",
    },
    {
      // Board uses deployment-owned sessions and an explicit trace policy.
      id: "instrumentation/otel",
      files: ["agent/instrumentation/otel.ts"],
      registryItem: true,
      title: "OpenTelemetry",
      description: "Record agent turns and outgoing requests in Agent Runs.",
    },
    {
      id: "skill/add-service",
      title: "Add Service",
      description: "Board workflow skill.",
    },
    { id: "skill/board", title: "Board", description: "Board workflow skill." },
    {
      id: "skill/check-ins",
      title: "Check Ins",
      description: "Board workflow skill.",
    },
    {
      id: "skill/feedback",
      title: "Feedback",
      description: "Board workflow skill.",
    },
    {
      id: "skill/onboard-repo",
      title: "Onboard Repo",
      description: "Board workflow skill.",
    },
    {
      id: "skill/open-pr",
      title: "Open PR",
      description: "Board workflow skill.",
    },
    {
      id: "skill/pr-lifecycle",
      title: "PR Lifecycle",
      description: "Board workflow skill.",
    },
    {
      id: "skill/reproduce-bug",
      title: "Reproduce Bug",
      description: "Board workflow skill.",
    },
    {
      id: "skill/review-pr",
      title: "Review PR",
      description: "Board workflow skill.",
    },
    {
      id: "skill/try-it",
      title: "Try It",
      description: "Board workflow skill.",
    },
    {
      id: "skill/ui-demo",
      title: "UI Demo",
      description: "Board workflow skill.",
    },
    {
      id: "integration/board-github",
      packages: ["@chat-adapter/github", "@vercel/connect"],
      syncProvider: "github",
      title: "GitHub sync",
      description: "Sync issues and pull requests into mapped Board channels.",
      files: [
        "hosting/direct-github.ts",
        "lib/board/github.ts",
        "lib/board/channels.ts",
      ],
    },
    {
      id: "integration/board-slack",
      packages: ["@chat-adapter/slack"],
      syncProvider: "slack",
      plugins: ["slack-delivery"],
      conflictsWith: {
        id: "channel/slack",
        message:
          "Choose either Slack sync in Integrations or direct Slack in Channels.",
      },
      title: "Slack sync",
      description: "Mirror mapped Slack channels and their threads in Board.",
      files: [
        "app/api/workspace/slack-delivery/route.ts",
        "hosting/sync.ts",
        "lib/board/slack.ts",
      ],
    },
    {
      id: "integration/board-repository",
      override: {
        id: "tool/bash",
        file: "agent/tools/bash.ts",
        reason:
          "Renew credentials for the authenticated Board thread before running EVE bash.",
      },
      packages: ["@vercel/sandbox"],
      requires: "integration/board-github",
      files: [
        "FACTORY.md",
        "app/api/launcher",
        "lib/setup.ts",
        "lib/launcher.ts",
        "lib/onboard.ts",
        "lib/github.ts",
        "lib/board/services.ts",
        gateway,
        "agent/sandbox.ts",
        "agent/lib/git",
        "agent/lib/credentials.ts",
        "agent/lib/tokens.ts",
        "agent/lib/policy.ts",
        "agent/hooks/credentials.ts",
        "agent/tools/setup_steps.ts",
        "agent/tools/github_issue.ts",
        "agent/tools/read_fixture_policy.ts",
      ],
      title: "Repository sandbox",
      description:
        "Use a development sandbox with repository permissions scoped to the Board thread.",
    },
    {
      id: "instructions/board-workflow",
      files: ["agent/instructions/factory.ts", "agent/lib/instructions.ts"],
      requires: "integration/board-repository",
      title: "Board workflow",
      description:
        "Guide repository setup and development work in Board threads.",
    },
  ],
  required: [
    {
      id: "channel/board",
      title: "Board tools and triggers",
      description:
        "Mention the agent for a text reply. Task tools and scheduling require the original team workspace.",
    },
  ],
  unavailable: {
    "tool/agent": "Subagents cannot inherit a Board thread’s credentials.",
    "tool/ask_question": "Board asks for input in the Board thread.",
    "extension/board": "Board already supplies the Board integration.",
    "channel/web":
      "This installs a separate web app. The generated app already has a primary interface.",
    "channel/web-tanstack":
      "This installs a separate web app. The generated app already has a primary interface.",
  },
  registries: ["@skills", "@chatjs"],
}));
