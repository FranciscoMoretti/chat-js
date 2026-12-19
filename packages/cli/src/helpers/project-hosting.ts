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
    "Set BOARD_OWNER_EMAIL to your verified sign-in email. Generate separate BOARD_SECRET and BOARD_WORKER_SECRET values with `openssl rand -hex 32` for each. Keep secrets out of source control. Grant teammates access from Workspace settings.",
    "Run `bun run setup` before `bun run dev`. The web app starts the EVE worker. Use the printed app URL for sign-in and keep the worker port private.",
    plan.app.backend === "managed" &&
      "With BOARD_LOCAL=1, local messages and files stay in .board/. To try sample content, run `bun run board:seed` once from a second terminal while an empty local Board is running.",
    plan.selfHosted &&
      "For production set APP_URL to your HTTPS origin. Build with `bun run board:build` and serve with `bun run start`. Test /api/health and send an @agent mention. If tools need the default sandbox, provide Docker at build time and runtime.",
  ];
};

export const renderHostingGuide = (selection: InstallationSelection) => {
  const plan = resolveInfrastructure(selection);
  const board = plan.app.kind === "board" ? plan.app.backend : undefined;
  const persistentWorker = !plan.web && plan.workflows === "postgres";
  const instructions = [
    "# Project hosting",
    plan.selfHosted
      ? "Run on a persistent Node.js 24 server. Build with the project's build script and run the start script behind HTTPS."
      : "Deploy the project to Vercel. Set production environment variables in project settings.",
    selection.eve?.includes("integration/board-repository") === true &&
      "See FACTORY.md for the repository sandbox and thread permissions.",
    plan.storage === "fs" &&
      !board &&
      "The Files SDK disk adapter is intended for development on a single host. Choose private object storage for production.",
    plan.web
      ? "Copy .env.example to .env.local for local development. Configure the sign-in providers and generate separate authentication and worker secrets."
      : "Copy .env.example to .env for local development. Run agent:info to verify EVE discovery.",
    ...boardSetup(plan),
    plan.database &&
      `## PostgreSQL · ${databaseChoices[plan.database].label}\n\n${databaseChoices[plan.database].note} Set ${persistentWorker ? "WORKFLOW_POSTGRES_URL" : "DATABASE_URL"} and run the ${persistentWorker ? "db:migrate" : "setup"} script before starting.`,
    board &&
      (board === "managed"
        ? "Managed Board stores messages, tasks and files. PostgreSQL stores accounts, workspace settings and delivery receipts."
        : "Board uses the board_data schema by default. Set BOARD_DATABASE_URL to use a separate database."),
    plan.storage !== undefined &&
      (plan.storage === "fs"
        ? "Mount a persistent private volume at CHATJS_FILES_DIR. Keep it outside the public directory and use a single server."
        : `File provider · ${plan.storage === "memory" ? "temporary memory, cleared on restart" : "see chatjs/providers/storage-options.ts and .env.example"}.`),
    {
      local:
        "EVE stores workflows on local disk. Mount .eve/.workflow-data on persistent storage and run a single instance.",
      postgres:
        "Workflows use PostgreSQL. Use a direct or session connection and run migrations before upgrading.",
      vercel: "Vercel manages deployed workflows.",
    }[plan.workflows],
    plan.redis &&
      "WhatsApp uses persistent Redis. Set REDIS_URL and follow CHANNELS.md for credentials.",
  ];
  return `${instructions.filter(Boolean).join("\n\n")}\n`;
};

export const writeProjectHosting = async (
  cwd: string,
  selection: InstallationSelection
) => {
  const plan = resolveInfrastructure(selection);
  if (plan.issues.length) {
    throw new Error(plan.issues.join("\n"));
  }
  const persistentWorker = !plan.web && plan.workflows === "postgres";
  if (persistentWorker) {
    const file = path.join(cwd, "package.json");
    const pkg = parseJsonObject(
      await readFile(file, "utf-8"),
      "Agent manifest"
    );
    requireJsonObject(pkg.dependencies, "Agent dependencies")[
      "@workflow/world-postgres"
    ] = "5.1.1";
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
