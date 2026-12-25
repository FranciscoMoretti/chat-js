import { expect, test, spyOn } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { pluginDefinitionSchema } from "../../../registry/metadata";
import {
  inspectPluginMounts,
  mountWarnings,
  warnMissingPluginMounts,
} from "./plugin-mounts";

test.each([
  ["chat", "orders", "OrderActions"],
  ["board", "board", "ThreadSearch"],
  ["board", "files", "FileViewerActions"],
  ["chat", "layout", "LayoutEffects"],
  ["chat", "account", "AccountSummary"],
  ["chat", "chat", "SidebarActions"],
])(
  "%s checks moved, missing and forwarded %s bindings",
  async (kind, surface, name) => {
    const root = await mkdtemp(path.join(tmpdir(), "mount-check-"));
    const plugin = "chatjs/plugins/fixture";
    const target = `${plugin}/${surface}.slots.tsx`;
    const source = `@/integrations/${surface}/slots`;
    const page = path.join(root, "custom.tsx");
    const check = (proposed?: ReadonlyMap<string, string>) => {
      warnMissingPluginMounts(
        root,
        [
          {
            id: "fixture",
            kind: "plugin",
            contractVersion: 4,
            files: [target],
          },
        ],
        { kind },
        proposed
      );
    };
    const warning = spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      await mkdir(path.dirname(path.join(root, target)), { recursive: true });
      const proposal = `export { View as ${name} } from "./actions";`;
      await writeFile(page, "export const Page=()=>null;");
      check(new Map([[path.join(root, target), proposal]]));
      expect(warning).toHaveBeenCalledWith(
        expect.stringContaining(`fixture: could not find <${name} />`)
      );
      warning.mockClear();
      await writeFile(path.join(root, target), proposal);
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
    contractVersion: 4,
    kind: "plugin",
    files: [`${root}/layout.slots.tsx`, `${root}/files.slots.tsx`],
  });
  const warnings = () =>
    mountWarnings(inspectPluginMounts(cwd, [plugin], { kind: "board" }));
  try {
    await mkdir(path.join(cwd, root), { recursive: true });
    await writeFile(
      path.join(cwd, root, "layout.slots.tsx"),
      "export const Actions = () => null;"
    );
    await writeFile(
      path.join(cwd, root, "files.slots.tsx"),
      "export { View as Actions } from './view';"
    );
    const file = path.join(cwd, "custom.tsx");
    await writeFile(
      file,
      `
import type {Actions} from "@/integrations/layout/slots";
import * as Viewer from "@/integrations/files/slots";
type Props = typeof Actions;
Viewer.Actions.useHasContent();`
    );
    expect(warnings()).toHaveLength(2);
    await writeFile(
      file,
      `
export * from "@/integrations/layout/slots";
import { Actions } from "@/integrations/files/slots";
type Props = typeof Actions;
Actions.useHasContent();`
    );
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0]).toContain("@/integrations/files/slots");
    await writeFile(
      file,
      `
import * as Shell from "./integrations/layout/slots";
import { Actions as Controls } from "./integrations/files/slots";
const Custom = () => <Shell.Actions />;
export const Attachment = wrap(Controls);`
    );
    expect(warnings()).toEqual([]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
