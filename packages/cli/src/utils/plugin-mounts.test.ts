import { expect, test, spyOn } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { warnMissingPluginMounts } from "./plugin-mounts";

test.each([
  ["board", "board", "ThreadSearch", "app-ui.ts"],
  ["board", "files", "FileViewerActions", "app-ui.ts"],
  ["chat", "layout", "LayoutEffects", "layout-ui.ts"],
  ["chat", "account", "AccountSummary", "app-ui.ts"],
  ["chat", "chat", "SidebarActions", "app-ui.ts"],
])(
  "%s checks moved, missing and forwarded %s bindings",
  async (kind, surface, name, entry) => {
    const root = await mkdtemp(path.join(tmpdir(), "mount-check-"));
    const plugin = "chatjs/plugins/fixture";
    const target = `${plugin}/${entry}`;
    const source = `@/integrations/${surface}/slots`;
    const page = path.join(root, "custom.tsx");
    const check = (proposed?: ReadonlyMap<string, string>) => {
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
        { kind },
        proposed
      );
    };
    const warning = spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      await mkdir(path.join(root, plugin), { recursive: true });
      const proposal = `import {slot as bind} from "@/chatjs/core/ui/slots"; import * as ui from "${source}"; bind(ui.${name}, View);`;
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
