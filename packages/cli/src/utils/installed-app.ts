import path from "node:path";
import { z } from "zod";
import { appKinds } from "../../../registry/app-kind";
import type { AppKind } from "../../../registry/app-kind";
import { optionalFile } from "./installation-files";
import { preflight } from "./preflight";

export const readInstalledApp = async (
  cwd: string
): Promise<{ kind: AppKind; hasArtifactViewers: boolean }> => {
  const manifest = "chatjs/application.json";
  await preflight(cwd, [manifest]);
  const installed = await optionalFile(path.join(cwd, manifest));
  if (installed !== null) {
    const { kind } = z
      .object({ kind: z.enum(appKinds) })
      .parse(JSON.parse(installed.toString("utf-8")));
    return { kind, hasArtifactViewers: true };
  }
  const entry = "app/board/[[...path]]/installed-board.tsx";
  await preflight(cwd, [entry]);
  const board = await optionalFile(path.join(cwd, entry));
  return board === null
    ? { kind: "chat", hasArtifactViewers: true }
    : { kind: "board", hasArtifactViewers: false };
};
