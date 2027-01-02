import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import {
  applications,
  webApplicationIds,
  defaultPlugins,
  appSelectionSchema,
} from "../packages/registry/applications";
import {
  hostingSchema,
  resolveInfrastructure,
} from "../packages/registry/infrastructure";
import { nextHost } from "../packages/web/next-host";
import { generateInstallation } from "../packages/registry/scripts/installation-generator";
import { publishFiles } from "../packages/registry/scripts/registry-mirror/publish";
import { withMirrorLock } from "../packages/registry/scripts/registry-mirror/lock";

const boardSettings = async () => {
  const { default: project } = await import("../apps/board/package.json", {
    with: { type: "json" },
  });
  const { boardSources } = await import("./board-sources");
  return {
    app: applications.board.selection.parse({
      kind: "board",
      backend: project.chatjs.backend,
    }),
    hosting: hostingSchema.parse({ target: project.chatjs.hosting }),
    adapters: boardSources,
  };
};

const root = path.resolve(import.meta.dir, "..");
const destinationRoot = await realpath(process.cwd());
const directory = path.basename(destinationRoot);
const id = webApplicationIds.find((candidate) => candidate === directory);
if (!id || id === "chat" || path.join(root, "apps", id) !== destinationRoot) {
  throw new Error(
    "Run host:sync in a registered web starter. Chat uses bun demo:sync."
  );
}
const manifestPath = path.join(destinationRoot, ".host-manifest.json");
await withMirrorLock(`${manifestPath}.lock`, async () => {
  const { app, hosting, adapters } =
    id === "board"
      ? await boardSettings()
      : {
          app: appSelectionSchema.parse({ kind: id }),
          hosting: undefined,
          adapters: new Map<string, URL>(),
        };
  const plan = resolveInfrastructure({ app, hosting });
  const installation = await generateInstallation({
    app,
    hosting,
    gateway: "vercel",
    storage: { source: plan.storage ?? "memory", options: {} },
    plugins: [...defaultPlugins(applications[id])],
    eve: applications[id].optional
      .filter((item) => "plugins" in item)
      .map((item) => item.id),
    tools: [],
  });
  const host = await nextHost();
  const ownedPaths = [...host.keys(), ...installation.ownedPaths];
  const files = new Map<string, Uint8Array>();
  const encoder = new TextEncoder();
  for (const [file, source] of host) {
    if (installation.files.has(file)) {
      throw new Error(`Registry overlaps host source: ${file}`);
    }
    files.set(file, encoder.encode(source));
  }
  for (const [file, source] of installation.files) {
    files.set(file, encoder.encode(source));
  }
  // Tailwind does not discover ignored mirror output automatically.
  const styles = host.get("app/globals.css");
  if (styles === undefined) {
    throw new Error("Missing host styles");
  }
  files.set(
    "app/globals.css",
    encoder.encode(`${styles}
@source "./layout.tsx";
@source "./(auth)";
@source "./settings";
@source "../components/*.tsx";
@source "../components/{ai-elements,composer,ui}/*.tsx";
@source "../chatjs";
@source "../providers";
`)
  );
  await Promise.all(
    [...adapters].map(async ([file, source]) => {
      if (files.has(file)) {
        throw new Error(`Shared host overlaps ${id} source: ${file}`);
      }
      ownedPaths.push(file);
      files.set(file, await readFile(source));
    })
  );
  await publishFiles({
    destinationRoot,
    manifestPath,
    ownedPaths,
    items: installation.items.map(({ name }) => name),
    files,
    check: process.argv.includes("--check"),
  });
});
