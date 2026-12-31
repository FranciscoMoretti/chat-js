import type { AppPlugins } from "../../../registry/infrastructure";
import { applications } from "../../../registry/applications";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  databaseChoices,
  resolveInfrastructure,
} from "../../../registry/infrastructure";
import type { InstallationSelection } from "../../../registry/installation";
import { parseJsonObject, requireJsonObject } from "./json-object";

const boardSetup = (plan: ReturnType<typeof resolveInfrastructure>) => {
  if (plan.app.kind !== "board") {
    return [];
  }
  return [
    "## Board workspace",
    "Run `bun run board:connect docs` for the team channel path and independent client setup. See [Board operations](https://www.chatjs.dev/docs/deployment/board#connect-an-independent-agent) for grants, credentials and revocation.",
    "Each verified account gets a private workspace. BOARD_OWNER_EMAIL is only needed for the original shared Board. Generate separate BOARD_SECRET and BOARD_WORKER_SECRET values with `openssl rand -hex 32` for each. Keep secrets out of source control. Invite teammates from Workspace settings and send the workspace link yourself. Board does not send email.",
    plan.app.connectAgent === true
      ? "Install [Board threads](https://www.chatjs.dev/docs/plugins/board-threads) on your trusted standalone EVE or Chat worker. Set BOARD_APP_ORIGIN there and EVE_INTERNAL_ORIGIN here. Share a dedicated BOARD_WORKER_SECRET. Keep the databases, BOARD_SECRET and gateway credentials separate. Run `bun run setup` and `bun run dev`. Test /api/health and an @agent mention. Only direct text replies are supported."
      : "Run `bun run setup` before `bun run dev`. The web app starts the EVE worker. Use the printed app URL for sign-in and keep the worker port private.",
    plan.app.backend === "managed" &&
      "With BOARD_LOCAL=1, local messages and files stay in .board/. The optional `bun run board:seed` command targets only the original shared Board with BOARD_OWNER_EMAIL configured.",
    plan.selfHosted &&
      "For production set APP_URL to your HTTPS origin. Build with `bun run board:build` and serve with `bun run start`. Test /api/health and send an @agent mention.",
    plan.selfHosted &&
      !plan.channelOnly &&
      "If tools need the default sandbox, provide Docker at build time and runtime.",
  ];
};

const workerConnectionGuide = (
  plan: ReturnType<typeof resolveInfrastructure>
) =>
  plan.app.kind === "chat" &&
  plan.app.connectAgent &&
  "## Connect to the running agent\n\nNext.js runs only the Chat web app. Set EVE_INTERNAL_ORIGIN to the trusted worker’s HTTPS origin (HTTP only on loopback) and EVE_GATEWAY_SECRET to the gateway secret shared by these two services. Set CHAT_APP_ORIGIN on the worker to this Chat server. Match the Chat integration, plugins and gateway. The worker owns workflow storage. Chat owns its database, file storage and billing. Configure gateway credentials on Chat only for plugins that generate content there. A plain EVE or Board endpoint cannot serve as Chat’s account gateway. Restrict the private proxy to /eve/v1/* for Chat and keep Workflow delivery routes private. Run `bun run eve:check` and send a test message. Worker changes require a separate deployment.";

export const renderHostingGuide = (selection: InstallationSelection) => {
  const plan = resolveInfrastructure(selection);
  const board = plan.app.kind === "board" ? plan.app.backend : undefined;
  const persistentWorker = !plan.web && plan.workflows === "postgres";
  const instructions = [
    "# Project hosting",
    plan.selfHosted
      ? "Run on a persistent Node.js 24 server. Build with the project's build script and run the start script behind HTTPS."
      : "Deploy the project to Vercel. Set production environment variables in project settings.",
    board &&
      applications.board.optional.some(
        (item) =>
          "files" in item &&
          item.files.some((file) => file === "FACTORY.md") &&
          selection.eve?.includes(item.id) === true
      ) &&
      "See FACTORY.md for the repository sandbox and thread permissions.",
    plan.storage === "fs" &&
      !board &&
      "The Files SDK disk adapter is intended for development on a single host. Choose private object storage for production.",
    plan.web
      ? "Copy .env.example to .env.local for local development. Configure the sign-in providers and generate separate authentication and worker secrets."
      : "Copy .env.example to .env for local development. Run agent:info to verify EVE discovery.",
    selection.restrictAccess === true &&
      "Set AUTH_ALLOWED_DOMAINS or AUTH_ALLOWED_EMAILS on the server before signing in. Use comma-separated exact domains or addresses. AUTH_BLOCKED_EMAILS overrides both lists. Run `bun run check-env` to check your settings.",
    ...boardSetup(plan),
    workerConnectionGuide(plan),
    plan.database &&
      `## PostgreSQL · ${databaseChoices[plan.database].label}\n\n${databaseChoices[plan.database].note} Set ${persistentWorker ? "WORKFLOW_POSTGRES_URL" : "DATABASE_URL"} and run the ${persistentWorker ? "db:migrate" : "setup"} script before starting.`,
    board &&
      (board === "managed"
        ? "Managed Board stores messages, tasks and files. PostgreSQL stores accounts, workspace settings and delivery receipts. Review Vercel team access and native project grants separately from app membership."
        : "Each personal workspace uses a separate PostgreSQL schema. Grant permission to create schemas and use a connection that honors search_path. Set BOARD_DATABASE_URL to use a separate database."),
    plan.storage !== undefined &&
      (plan.storage === "fs"
        ? "Mount a persistent private volume at CHATJS_FILES_DIR. Keep it outside the public directory and use a single server."
        : `File provider · ${plan.storage === "memory" ? "temporary memory, cleared on restart" : "see chatjs/providers/storage-options.ts and .env.example"}.`),
    {
      local:
        "EVE stores workflows on local disk. Mount .eve/.workflow-data on persistent storage and run a single instance.",
      postgres:
        "Workflows use PostgreSQL. Use a direct or session connection and run migrations before upgrading.",
      external: plan.channelOnly
        ? "The connected worker owns workflows, model configuration and provider credentials. Keep these on the worker. Plugins that generate content locally use Board’s own gateway settings. Run `bun run eve:check` to verify the Board channel."
        : "Run workflow setup on the worker. Chat setup only migrates the app database. Run `bun run eve:check` to verify the worker and Chat gateway.",
      vercel: "Vercel manages deployed workflows.",
    }[plan.workflows],
    plan.redis &&
      "WhatsApp uses persistent Redis. Set REDIS_URL and follow CHANNELS.md for credentials.",
  ];
  return `${instructions.filter(Boolean).join("\n\n")}\n`;
};

export const writeProjectHosting = async (
  cwd: string,
  selection: InstallationSelection,
  plugins?: AppPlugins
) => {
  const plan = resolveInfrastructure(selection, plugins);
  if (plan.issues.length) {
    throw new Error(plan.issues.join("\n"));
  }
  const persistentWorker = !plan.web && plan.workflows === "postgres";
  if (selection.restrictAccess === true) {
    await appendFile(
      path.join(cwd, ".env.example"),
      "\n# Set at least one comma-separated allowlist. Exact domains only, without @.\nAUTH_ALLOWED_DOMAINS=\nAUTH_ALLOWED_EMAILS=\n# Optional exclusions override both lists.\nAUTH_BLOCKED_EMAILS=\n"
    );
  }
  if (plan.workflows === "external") {
    const file = path.join(cwd, ".env.example");
    const sample = await readFile(file, "utf-8");
    await writeFile(
      file,
      sample
        .replace(
          /^# <chatjs-worker>[^]*?^# <\/chatjs-worker>/mu,
          plan.channelOnly
            ? "# Separate EVE worker origin (HTTPS, or HTTP on loopback).\n# Configure BOARD_APP_ORIGIN on the worker and share only BOARD_WORKER_SECRET.\nEVE_INTERNAL_ORIGIN="
            : "# Separate Chat worker (HTTPS, or HTTP on loopback).\n# Configure CHAT_APP_ORIGIN and workflows on the worker. Share only EVE_GATEWAY_SECRET.\nEVE_GATEWAY_SECRET=\nEVE_INTERNAL_ORIGIN="
        )
        .replace(
          /^# <chatjs-gateway-provider>[^]*?^# <\/chatjs-gateway-provider>/mu,
          plan.appGateway
            ? "# Gateway for local application plugins only.\n$&"
            : ""
        )
    );
  }
  if (persistentWorker) {
    const file = path.join(cwd, "package.json");
    const pkg = parseJsonObject(
      await readFile(file, "utf-8"),
      "Agent manifest"
    );
    requireJsonObject(pkg.dependencies, "Agent dependencies")[
      "@workflow/world-postgres"
    ] = "5.9.0";
    requireJsonObject(pkg.scripts, "Agent scripts")["db:migrate"] = "bootstrap";
    await writeFile(file, `${JSON.stringify(pkg, null, 2)}\n`);
    await appendFile(
      path.join(cwd, ".env.example"),
      "\n# Direct PostgreSQL connection for durable EVE workflows\nWORKFLOW_POSTGRES_URL=\n"
    );
  }
  if (plan.storage === "fs") {
    await appendFile(path.join(cwd, ".gitignore"), "\n.chatjs-files/\n");
    await appendFile(
      path.join(cwd, ".env.example"),
      "\n# Persistent private volume outside public/\nCHATJS_FILES_DIR=.chatjs-files\n"
    );
  }
  await writeFile(path.join(cwd, "HOSTING.md"), renderHostingGuide(selection));
};
