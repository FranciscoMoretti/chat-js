import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { boardSourcePath, readFactoryItem } from "../../board/registry-source";
import { format } from "oxfmt";
import ts from "typescript";
import { z } from "zod";
import installedBoard from "@vercel/board/package.json";
import formatter from "../../../oxfmt.config";
import sitePackage from "../package.json";
import boardPackage from "../../board/package.json";

const version = boardPackage.dependencies["@vercel/board"];
const boardPin = `@vercel/board@${version}`;
const check = process.argv.includes("--check");
if (
  installedBoard.version !== version ||
  sitePackage.dependencies["@vercel/board"] !== version
) {
  throw new Error(
    `Factory preview has Board ${installedBoard.version}, expected ${version}. Run bun install.`
  );
}

const fromRoot = (path: string) => new URL(`../../../${path}`, import.meta.url);
const output = (name: string) =>
  new URL(`../public/create/factory/${name}.json`, import.meta.url);
const sourceFile = async (path: string) => ({
  type: "registry:file",
  path,
  target: `~/${path}`,
  content: await readFile(fromRoot(`apps/chat/${path}`), "utf-8"),
});

const hostFiles = await Promise.all(
  [
    "app/api/health/route.ts",
    "components/ai-elements/response.tsx",
    "components/attachment-card-view.tsx",
    "components/chat/chat-account.tsx",
    "components/chat/chat-composer.tsx",
    "components/composer/prompt-form.tsx",
    "lib/auth.ts",
    "lib/db/client.ts",
    "lib/db/runtime-client.ts",
    "lib/eve/connection-options.ts",
    "lib/eve/worker-dispatch.ts",
    "lib/eve/worker-endpoint.ts",
    "scripts/build-eve.ts",
    "scripts/start-eve.mts",
    "scripts/worker-cli.mts",
    "scripts/eve-setup.ts",
    "lib/url.ts",
  ].map(sourceFile)
);
const runtimeFiles = [
  ...hostFiles,
  {
    type: "registry:file",
    path: "lib/eve/worker-dependencies.ts",
    target: "~/lib/eve/worker-dependencies.ts",
    content: await readFile(
      boardSourcePath("lib/eve/worker-dependencies.ts"),
      "utf-8"
    ),
  },
];
const [board, worker, agent] = await Promise.all([
  readFactoryItem("factory-board"),
  readFactoryItem("factory-worker"),
  readFactoryItem("factory-agent"),
]);
const workerFile = (path: string) => {
  const file = worker.files.find(
    (entry) => entry.path === `integrations/factory/${path}`
  );
  if (!file) {
    throw new Error(`Missing Factory worker ${path}.`);
  }
  return file.content;
};
const manifest = z
  .object({ dependencies: z.object({ "@vercel/board": z.literal(version) }) })
  .safeParse(JSON.parse(workerFile("package.json")));
const lock = ts.parseConfigFileTextToJson("bun.lock", workerFile("bun.lock"));
const lockSchema = z.object({
  workspaces: z.object({
    "": z.object({
      dependencies: z.object({ "@vercel/board": z.literal(version) }),
    }),
  }),
  packages: z.object({
    "@vercel/board": z.tuple([z.literal(boardPin)]).rest(z.unknown()),
  }),
});
if (
  !manifest.success ||
  lock.error ||
  !lockSchema.safeParse(lock.config).success
) {
  throw new Error(
    `Pin the Factory worker and its Bun lockfile to Board ${version}.`
  );
}

const items = {
  "factory-board": { ...board, files: [...board.files, ...runtimeFiles] },
  "factory-worker": worker,
  "factory-agent": agent,
};

const generated = await Promise.all(
  Object.entries(items).map(async ([name, item]) => {
    const { code: source, errors } = await format(
      `${name}.json`,
      JSON.stringify(item),
      formatter
    );
    if (errors.length > 0) {
      throw new Error(`Could not format ${name}.`);
    }
    return { name, target: output(name), source };
  })
);

const appearance = await readFile(
  new URL("../public/create/appearance.json", import.meta.url),
  "utf-8"
);
const release = createHash("sha256")
  .update(
    JSON.stringify([...generated.map(({ source }) => source), appearance])
  )
  .digest("hex");
await Promise.all(
  [
    ...generated,
    {
      name: "Factory registry revision",
      target: output("revision.generated"),
      source: `${JSON.stringify({ release }, null, 2)}\n`,
    },
  ].map(async ({ name, target, source }) => {
    if (!check) {
      await writeFile(target, source);
    } else if ((await readFile(target, "utf-8")) !== source) {
      throw new Error(
        `${name} is stale. Run bun --cwd apps/site run sync:create.`
      );
    }
  })
);
