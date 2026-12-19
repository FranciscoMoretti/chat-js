import { expect, test, spyOn } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { warnMissingPluginMounts } from "./plugin-mounts";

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
