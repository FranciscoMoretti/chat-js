import { realpathSync } from "node:fs";
import type { Page } from "playwright";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import registry from "../registry/visual/vitest.config";
import { uiverifyPlugin } from "@uiverify/vitest/plugin";

const root = fileURLToPath(new URL("../../", import.meta.url));
const packedApp =
  process.env.CHATJS_PACKED_CHAT === undefined
    ? undefined
    : realpathSync(process.env.CHATJS_PACKED_CHAT);
const appIcon = `${packedApp ?? `${root}apps/chat`}/app/icon.svg`;

// Resolve every application import from the temporary installation. Only the
// test harness itself (including primitive-mount) lives in this workspace.
const packedOptions = (app: string) => ({
  // Its aliases resolve to a different installation. Re-optimizing this graph
  // must not invalidate lazy imports served to the reference app's browser.
  cacheDir: `${app}/.next/vite`,
  server: { fs: { allow: [root, app] } },
  optimizeDeps: {
    ...registry.optimizeDeps,
    // The fixture mocks Next's CJS Link.
    exclude: ["next/link"],
    include: [
      ...(registry.optimizeDeps?.include ?? []).filter(
        (id) => id !== "next/link"
      ),
      "next/server",
    ],
  },
  resolve: {
    ...registry.resolve,
    alias: {
      "@/tests/visual/primitive-mount": `${root}apps/chat/tests/visual/primitive-mount.ts`,
      ...Object.fromEntries(Object.entries(registry.resolve?.alias ?? {})),
      "@": app,
    },
    dedupe: [
      ...(registry.resolve?.dedupe ?? []),
      "nuqs",
      "next",
      "eve",
      "@tanstack/react-query",
      "@trpc/client",
      "@trpc/server",
      "@trpc/tanstack-react-query",
      "motion",
      "sonner",
    ],
  },
});

// The chat app's pages, on the registry's browser setup (aliases, fonts, CSS),
// captured into this repository-only package's archive and UI Verify project.
export default defineConfig({
  ...registry,
  // Pages load their data after mount; tests wait for content instead of wrapping in act().
  define: { ...registry.define, IS_REACT_ACT_ENVIRONMENT: "false" },
  resolve: {
    ...registry.resolve,
    // The app and this workspace must share the testing adapter's context.
    dedupe: [...(registry.resolve?.dedupe ?? []), "nuqs"],
  },
  ...(packedApp === undefined ? {} : packedOptions(packedApp)),
  plugins: [
    uiverifyPlugin({
      outDir:
        packedApp === undefined
          ? fileURLToPath(new URL("uiverify-archive", import.meta.url))
          : `${packedApp}/.next/uiverify-archive`,
    }),
  ],
  test: {
    ...registry.test,
    browser: {
      ...registry.test?.browser,
      commands: {
        ...registry.test?.browser?.commands,
        // Next serves app/icon.svg at /icon.svg, which the sidebar shows as the logo.
        appIcon: async ({ page }: { readonly page: Page }): Promise<void> => {
          const body = await readFile(appIcon, "utf-8");
          await page.route("**/icon.svg", async (route): Promise<void> => {
            await route.fulfill({ body, contentType: "image/svg+xml" });
          });
        },
        galleryImage: async (
          { page }: { readonly page: Page },
          key: string,
          base64: string
        ): Promise<void> => {
          await page.route(
            `**/api/files/${key}`,
            async (route): Promise<void> => {
              await route.fulfill({
                body: Buffer.from(base64, "base64"),
                contentType: "image/png",
              });
            }
          );
        },
      },
    },
    include:
      packedApp === undefined
        ? ["pages/*.browser.tsx"]
        : ["packed.browser.tsx"],
    restoreMocks: true,
    setupFiles: ["pages/setup.tsx"],
    unstubGlobals: true,
  },
});
