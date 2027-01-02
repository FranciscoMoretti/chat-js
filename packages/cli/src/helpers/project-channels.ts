import agentPackage from "../../../agent/package.json";
import type { ApplicationId } from "../../../registry/applications";
import { applications } from "../../../registry/applications";
import { cp, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { projectChannelCredentials } from "../../../registry/project-channels";
import type { ProjectChannelId } from "../../../registry/project-channels";
import type { PackageManager } from "#cli/types";
import { optionalFile } from "#cli/utils/installation-files";
import { requireTemplateDir } from "./template-directory";
import { parseJsonObject, requireJsonObject } from "./json-object";

const agentTemplate = () => requireTemplateDir(applications.none.template);

export const scaffoldAgentProject = async (cwd: string, name: string) => {
  await cp(path.join(agentTemplate(), "scaffold"), cwd, { recursive: true });
  await rename(path.join(cwd, "gitignore"), path.join(cwd, ".gitignore"));
  const file = path.join(cwd, "package.json");
  const manifest = parseJsonObject(
    await readFile(file, "utf-8"),
    "Agent package manifest"
  );
  manifest.name = name;
  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`);
};

const setup = {
  slack:
    "In Slack app settings, use the webhook for Event Subscriptions and Interactivity. Add the app_mention and message.im events and their matching scopes, plus chat:write, then install the app. An @mention in a thread continues its EVE session.",
  teams:
    "Set the Azure Bot messaging endpoint to the webhook. If the app is single-tenant, also set MICROSOFT_TENANT_ID. Send a personal message or mention the bot in a team channel.",
  whatsapp:
    "Use the webhook as the Meta app callback, set the same verification token on both sides, and subscribe to messages. Supply a persistent Redis URL. Incoming direct messages continue the sender's conversation.",
} as const;

export const installProjectChannels = async (
  projectRoot: string,
  channels: readonly ProjectChannelId[],
  packageManager: PackageManager,
  starter: ApplicationId,
  external = false
): Promise<void> => {
  if (channels.length === 0) {
    return;
  }
  const mounts = path.join(projectRoot, "agent", "channels");
  await mkdir(mounts, { recursive: true });
  const sources = path.join(agentTemplate(), "channels");
  await Promise.all(
    channels.map(async (id) => {
      const target = path.join(mounts, `${id}.ts`);
      if ((await optionalFile(target)) === null) {
        await cp(path.join(sources, `${id}.ts`), target);
      }
    })
  );
  if (channels.includes("whatsapp")) {
    const file = path.join(projectRoot, "package.json");
    const manifest = parseJsonObject(
      await readFile(file, "utf-8"),
      "Worker package manifest"
    );
    const dependencies = requireJsonObject(
      manifest.dependencies,
      "Worker dependencies"
    );
    const version = agentPackage.devDependencies.chat;
    for (const name of [
      "chat",
      "@chat-adapter/whatsapp",
      "@chat-adapter/state-redis",
    ]) {
      dependencies[name] ??= version;
    }
    await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`);
  }

  const envFile = path.join(projectRoot, ".env.example");
  const existingEnv = await optionalFile(envFile);
  const env = existingEnv?.toString("utf-8") ?? "";
  const additions = channels.flatMap((id) =>
    projectChannelCredentials[id].filter(
      (name) => !new RegExp(`^${name}=`, "mu").test(env)
    )
  );
  if (!external && additions.length > 0) {
    await writeFile(
      envFile,
      `${env.trimEnd()}\n\n# Messaging channel credentials\n${additions.map((name) => `${name}=`).join("\n")}\n`
    );
  }
  const run = {
    bun: "bun run",
    npm: "npm exec --",
    pnpm: "pnpm exec",
    yarn: "yarn",
  }[packageManager];
  const envName = applications[starter].web ? ".env.local" : ".env";
  const sections = channels.map((id) =>
    [
      `## ${id}`,
      `Configure the public worker URL with path \`/eve/v1/${id}\`. ${setup[id]}`,
      `Self-managed configuration requires ${projectChannelCredentials[id].map((name) => `\`${name}\``).join(", ")}.`,
      ...(id === "whatsapp"
        ? []
        : [
            `For managed credentials, run \`${run} eve add channel/${id}\` from this worker and complete the provider setup.`,
          ]),
    ].join("\n\n")
  );
  await writeFile(
    path.join(projectRoot, "CHANNELS.md"),
    [
      "# Messaging channels",
      ...(external
        ? [
            "Deploy these channel files with the Chat worker. Set the following credentials only on that worker. The web server does not receive messaging events.",
          ]
        : []),
      `From the project root, run \`${run} eve info --json\` to check discovery. Set credentials in \`${envName}\` at the project root or in the hosting environment, then restart the worker. Confirm each connection with a message from that provider.`,
      ...sections,
      "",
    ].join("\n\n")
  );
};
