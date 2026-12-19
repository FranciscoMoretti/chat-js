import { defineApplication } from "../../packages/registry/define-application";

const workerRoot = "integrations/worker";
const agent = `${workerRoot}/agent`;
const gateway = `${workerRoot}/lib/gateway.ts`;
const boardBackends = ["managed", "postgres"] as const;
export const application = defineApplication((z) => ({
  selection: z.strictObject({
    kind: z.literal("board"),
    backend: z.enum(boardBackends).default("managed"),
  }),
  label: "Board",
  backends: boardBackends,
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
    host: "board",
  },
  dependencies: ["database", "board"],
  infrastructure: {
    database: true,
    files: true,
    sandbox: false,
    managedBackend: {
      name: "managed",
      selfHosted: "postgres",
      targetIssue: "Select Postgres for self-hosted Board.",
      storageIssue:
        "Managed Board includes file storage. Select the Postgres backend for a separate provider.",
    },
  },
  modelPicker: false,
  setup: [
    "Set BOARD_OWNER_EMAIL to your verified sign-in email.",
    "Generate separate BOARD_SECRET and BOARD_WORKER_SECRET values with openssl rand -hex 32.",
  ],
  web: true,
  template: "board-app",
  workerRoot,
  chatSdk: "4.45.0",
  interactiveApproval: false,
  requiresBun: true,
  optional: [
    {
      id: "extension/agent-browser",
      workerDependencies: ["@agent-browser/eve"],
      files: [`${agent}/extensions/browser.ts`],
      registryItem: true,
      title: "Agent Browser",
      description: "Use the browser tools in the agent sandbox.",
    },
    {
      id: "tool/narrate",
      workerDependencies: ["ai"],
      files: [`${agent}/tools/narrate.ts`, gateway],
      title: "Narrate",
      description:
        "Add voice and captions to an active Agent Browser recording. Requires Chromium and FFmpeg in the sandbox.",
    },
    {
      id: "instrumentation/otel",
      files: [`${agent}/instrumentation/otel.ts`],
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
      workerDependencies: ["@chat-adapter/github", "@vercel/connect"],
      syncProvider: "github",
      title: "GitHub sync",
      description: "Sync issues and pull requests into mapped Board channels.",
      files: [
        `${workerRoot}/hosting/direct-github.ts`,
        `${workerRoot}/lib/board/github.ts`,
        `${workerRoot}/lib/board/channels.ts`,
      ],
    },
    {
      id: "integration/board-slack",
      workerDependencies: ["@chat-adapter/slack"],
      syncProvider: "slack",
      uiPlugin: "slack-delivery",
      conflictsWith: {
        id: "channel/slack",
        message:
          "Choose either Slack sync in Integrations or direct Slack in Channels.",
      },
      title: "Slack sync",
      description: "Mirror mapped Slack channels and their threads in Board.",
      files: [
        "integrations/slack-delivery.tsx",
        "app/api/workspace/slack-delivery/route.ts",
        `${workerRoot}/hosting/sync.ts`,
        `${workerRoot}/lib/board/slack.ts`,
      ],
    },
    {
      id: "integration/board-repository",
      workerDependencies: ["@vercel/sandbox"],
      requires: "integration/board-github",
      files: [
        "FACTORY.md",
        "app/api/launcher",
        `${workerRoot}/lib/setup.ts`,
        `${workerRoot}/lib/launcher.ts`,
        `${workerRoot}/lib/onboard.ts`,
        `${workerRoot}/lib/github.ts`,
        `${workerRoot}/lib/board/services.ts`,
        gateway,
        `${agent}/sandbox.ts`,
        `${agent}/lib/git`,
        `${agent}/lib/credentials.ts`,
        `${agent}/lib/tokens.ts`,
        `${agent}/lib/policy.ts`,
        `${agent}/hooks/credentials.ts`,
        `${agent}/tools/setup_steps.ts`,
        `${agent}/tools/github_issue.ts`,
        `${agent}/tools/read_fixture_policy.ts`,
      ],
      title: "Repository sandbox",
      description:
        "Use a development sandbox with repository permissions scoped to the Board thread.",
    },
    {
      id: "instructions/board-workflow",
      files: [
        `${agent}/instructions/factory.ts`,
        `${agent}/lib/instructions.ts`,
      ],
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
        "Read tasks, reply in Board threads and schedule follow-ups.",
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
