import { expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pluginDefinitionSchema } from "../../../registry/metadata";
import { missingPluginMounts } from "./plugin-mounts";

test("slot diagnostics follow value bindings across layouts and distinguish same-named exports", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "mounts-"));
  const root = "chatjs/plugins/studio";
  const plugin = pluginDefinitionSchema.parse({
    id: "studio",
    contractVersion: 3,
    kind: "plugin",
    files: [`${root}/layout-ui.ts`, `${root}/app-ui.ts`],
  });
  const warnings = () => missingPluginMounts(cwd, [plugin]);
  try {
    await mkdir(path.join(cwd, root), { recursive: true });
    await writeFile(
      path.join(cwd, root, "layout-ui.ts"),
      `
import * as ui from "@/chatjs/core/ui/slots";
import * as global from "@/shell/nav";
ui.slot(global.Actions,View);`
    );
    await writeFile(
      path.join(cwd, root, "app-ui.ts"),
      `
import { slot as bind } from "@/chatjs/core/ui/slots";
import { Actions as Attachment } from "@/components/file-viewer-actions";
bind(Attachment,View);`
    );
    const file = path.join(cwd, "custom.tsx");
    await writeFile(
      file,
      `
import type {Actions} from "@/shell/nav";
import * as Viewer from "@/components/file-viewer-actions";
type Props = typeof Actions;
Viewer.Actions.useHasContent();`
    );
    expect(warnings()).toHaveLength(2);
    await writeFile(
      file,
      `
export * from "@/shell/nav";
import { Actions } from "@/components/file-viewer-actions";
type Props = typeof Actions;
Actions.useHasContent();`
    );
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0]).toContain("@/components/file-viewer-actions");
    await writeFile(
      file,
      `
import * as Shell from "./shell/nav";
import { Actions as Controls } from "./components/file-viewer-actions";
const Custom = () => <Shell.Actions />;
export const Attachment = wrap(Controls);`
    );
    expect(warnings()).toEqual([]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
