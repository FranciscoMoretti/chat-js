import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { uiverifyPlugin } from "@uiverify/vitest/plugin";
import { defineConfig } from "vitest/config";
import type { Alias, AliasOptions } from "vite";
import {
  uiImplementations,
  uiSourcePath,
} from "../registry/ui-implementations";
import { uiBases } from "../registry/ui-bases";
import interactions from "../registry/visual/vitest.config";
import pages from "./vitest.config";

const app = process.env.CHATJS_RADIX_APP;
if (app === undefined || !path.isAbsolute(app)) {
  throw new Error(
    "CHATJS_RADIX_APP must identify a generated ChatJS app by absolute path."
  );
}
const nativeConfig: unknown = JSON.parse(
  readFileSync(path.join(app, "components.json"), "utf-8")
);
const style =
  typeof nativeConfig === "object" &&
  nativeConfig !== null &&
  "style" in nativeConfig &&
  typeof nativeConfig.style === "string"
    ? nativeConfig.style
    : "";
const uiBase = uiBases.find((base) => style.startsWith(`${base}-`));
if (!uiBase) {
  throw new Error(`Unsupported ChatJS fixture style: ${style}`);
}
const interactionMode = process.env.CHATJS_RADIX_INTERACTIONS === "1";
const reference = interactionMode ? interactions : pages;
const root = fileURLToPath(new URL("../../", import.meta.url));
const primitives = path.join(app, "components/ui");
const nativeAliases = readdirSync(primitives)
  .filter((name) => name.endsWith(".tsx") && !name.includes("fixture"))
  .map((name) => ({
    find: `@/components/ui/${name.slice(0, -4)}`,
    replacement: path.join(primitives, name),
  }));

const isAliasList = (value: AliasOptions): value is readonly Alias[] =>
  Array.isArray(value);
const referenceAliases: AliasOptions = reference.resolve?.alias ?? {};

// Compare the same routes, state, tokens and capture identities using native
// shadcn primitives. Compositions select the authored native source used by the installer.
export default defineConfig({
  ...reference,
  define: {
    ...reference.define,
    "process.env.CHATJS_NATIVE_UI_BASE": JSON.stringify(uiBase),
    "process.env.CHATJS_NATIVE_UI_DIRECTION": JSON.stringify(
      typeof nativeConfig === "object" &&
        nativeConfig !== null &&
        "rtl" in nativeConfig &&
        nativeConfig.rtl === true
        ? "rtl"
        : "ltr"
    ),
  },
  cacheDir: path.join(
    root,
    `node_modules/.vite/chat-${uiBase}-${interactionMode ? "interactions" : "pages"}`
  ),
  resolve: {
    ...reference.resolve,
    // Generated sources and the shared test harness must use one native context.
    dedupe: ["@base-ui/react", ...(reference.resolve?.dedupe ?? [])],
    alias: [
      ...nativeAliases,
      ...(isAliasList(referenceAliases)
        ? referenceAliases
        : Object.entries(referenceAliases).map(([find, replacement]) => ({
            find,
            replacement,
          }))),
    ],
  },
  plugins: [
    {
      name: "chatjs-native-ui-fixture",
      enforce: "pre",
      transform(source, id) {
        if (
          id.endsWith("packages/registry/src/tools/_shared/visual.css") ||
          id.endsWith("apps/chat/tests/visual/sandbox.css")
        ) {
          return `${source}\n@source ${JSON.stringify(path.join(app, "components"))};\n`;
        }
        if (
          id.endsWith(".tsx") &&
          (id.startsWith(path.join(root, "apps/chat")) ||
            id.startsWith(path.join(root, "packages/registry/src")))
        ) {
          const implementation = uiImplementations.find(
            (entry) =>
              id === path.join(root, entry.source) ||
              id === path.join(root, "apps/chat", entry.target)
          );
          if (implementation) {
            return readFileSync(
              path.join(root, uiSourcePath(implementation, uiBase)),
              "utf-8"
            );
          }
          return null;
        }
        return null;
      },
    },
    uiverifyPlugin({
      outDir:
        process.env.UIVERIFY_ARCHIVE_DIR ??
        fileURLToPath(
          new URL(
            interactionMode
              ? "uiverify-radix-interactions"
              : "uiverify-radix-archive",
            import.meta.url
          )
        ),
    }),
  ],
  test: {
    ...reference.test,
    include: interactionMode
      ? [
          "../../apps/chat/tests/visual/direction.browser.tsx",
          "../../apps/chat/tests/visual/native-feature-boundaries.browser.tsx",
          "../../apps/chat/tests/visual/native-compositions.browser.tsx",
          "../../apps/chat/tests/visual/composer-interactions.browser.tsx",
          "../../apps/chat/tests/visual/composer-menu.browser.tsx",
          "../../apps/chat/tests/visual/conversation-native.browser.tsx",
          "../../apps/chat/tests/visual/eve-message-actions.browser.tsx",
          "../../apps/chat/tests/visual/eve-artifact.browser.tsx",
          "../../apps/chat/tests/visual/model-selector.browser.tsx",
          "../../apps/chat/tests/visual/model-selector-actions.browser.tsx",
          "../../apps/chat/tests/visual/reasoning.browser.tsx",
          "../../apps/chat/tests/visual/sidebar-chat-item-sharing.browser.tsx",
          "../../apps/chat/tests/visual/sidebar-sign-out.browser.tsx",
          "../../apps/chat/tests/visual/share-dialog.browser.tsx",
          "../../apps/chat/tests/visual/mcp-settings.browser.tsx",
        ]
      : reference.test?.include,
    setupFiles: interactionMode
      ? interactions.test?.setupFiles
      : ["pages/setup.tsx"],
  },
});
