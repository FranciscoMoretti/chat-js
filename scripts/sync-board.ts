import { readFile } from "node:fs/promises";
import path from "node:path";
import { applications } from "../packages/registry/applications";
import { application } from "../apps/board/app.config";
import { resolveInfrastructure } from "../packages/registry/infrastructure";
import { nextHost } from "../packages/web/next-host";
import { generateInstallation } from "../packages/registry/scripts/installation-generator";
import { publishFiles } from "../packages/registry/scripts/registry-mirror/publish";
import { withMirrorLock } from "../packages/registry/scripts/registry-mirror/lock";
import { boardSources } from "./board-sources";

const root = path.resolve(import.meta.dir, "..");
const board = path.join(root, "apps/board");
const manifestPath = path.join(board, ".host-manifest.json");
await withMirrorLock(`${manifestPath}.lock`, async () => {
  const app = { kind: "board", backend: application.boardBackend } as const;
  const hosting = { target: application.boardHosting };
  const plan = resolveInfrastructure({ app, hosting });
  const installation = await generateInstallation({
    app,
    hosting,
    gateway: "vercel",
    storage: { source: plan.storage ?? "memory" },
    plugins: [...applications.board.plugins.defaults],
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
    [...boardSources].map(async ([file, source]) => {
      if (files.has(file)) {
        throw new Error(`Shared host overlaps Board source: ${file}`);
      }
      ownedPaths.push(file);
      files.set(file, await readFile(source));
    })
  );
  await publishFiles({
    destinationRoot: board,
    manifestPath,
    ownedPaths,
    items: installation.items.map(({ name }) => name),
    files,
    check: process.argv.includes("--check"),
  });
});
