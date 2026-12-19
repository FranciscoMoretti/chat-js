import { expect, test, spyOn } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { pluginDefinitionSchema } from "../../../registry/metadata";
import { missingPluginMounts, warnMissingPluginMounts } from "./plugin-mounts";

test.each([
  ["board", "board-slots", "ThreadSearch", "app-ui.ts"],
  ["board", "file-viewer-actions", "FileViewerActions", "app-ui.ts"],
  ["chat", "layout-slots", "LayoutEffects", "layout-ui.ts"],
  ["chat", "account-slots", "AccountSummary", "app-ui.ts"],
  ["chat", "chat-slots", "SidebarHeaderItems", "app-ui.ts"],
])(
  "%s checks moved, missing and forwarded %s bindings",
  async (kind, surface, name, entry) => {
    const root = await mkdtemp(path.join(tmpdir(), "mount-check-"));
    const plugin = "chatjs/plugins/fixture";
    const target = `${plugin}/${entry}`;
    const source = `@/components/${surface}`;
    const page = path.join(root, "custom.tsx");
    const check = () => {
      warnMissingPluginMounts(
        root,
        [
          {
            id: "fixture",
            kind: "plugin",
            contractVersion: 3,
            files: [target],
          },
        ],
        { kind }
      );
    };
    const warning = spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      await mkdir(path.join(root, plugin), { recursive: true });
      await writeFile(
        path.join(root, target),
        `import {slot as bind} from "@/chatjs/core/ui/slots"; import * as ui from "${source}"; bind(ui.${name}, View);`
      );
      const header = `import {${name} as Moved} from "${source}"; Moved.useHasContent();`;
      await writeFile(page, `${header} const View = () => <Moved />;`);
      check();
      expect(warning).not.toHaveBeenCalled();
      await writeFile(page, header);
      check();
      expect(warning).toHaveBeenCalledWith(
        expect.stringContaining(
          `fixture: could not find <${name} /> in application code. Restore the typed mount from ${source}`
        )
      );
      warning.mockClear();
      await writeFile(page, `export {${name} as Wrapped} from "${source}";`);
      check();
      expect(warning).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
      await rm(root, { recursive: true, force: true });
    }
  }
);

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
