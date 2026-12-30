import type { Page } from "playwright";
import { createRequire } from "node:module";
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { playwright } from "@vitest/browser-playwright";
import { uiverifyPlugin } from "@uiverify/vitest/plugin";

const appRequire = createRequire(
  new URL("../../../apps/chat/package.json", import.meta.url)
);

// Resolve an exported entry so font aliases work with both hoisted and local
// installs. The exports map blocks direct woff2 imports.
const geistFonts = path.join(
  path.dirname(createRequire(import.meta.url).resolve("geist/font")),
  "fonts"
);

// Vitest may reuse a Playwright page across files. Install each fixture once.
const pagesWithVisualAssets = new WeakSet<Page>();

export default defineConfig({
  css: {
    postcss: fileURLToPath(new URL("../../../apps/chat", import.meta.url)),
  },
  define: { IS_REACT_ACT_ENVIRONMENT: "true", "process.env": "{}" },
  optimizeDeps: {
    include: [
      "@shadcn/react/message-scroller",
      "@tanstack/react-query-devtools",
      "@base-ui/react/button",
      "@base-ui/react/dialog",
      "@base-ui/react/menu",
      "@base-ui/react/popover",
      "@base-ui/react/tooltip",
      "@base-ui/react/preview-card",
      "@base-ui/react/select",
      "@base-ui/react/checkbox",
      "@base-ui/react/switch",
      "@base-ui/react/drawer",
      "clsx",
      "cn",
      "tailwind-merge",
      "react-dom/server",
      "@trpc/server/observable",
      "next/dist/shared/lib/app-router-context.shared-runtime",
      "next/dist/shared/lib/hooks-client-context.shared-runtime",
      "next/link",
      "next/navigation",
      "cmdk",
      "nanoid",
      "next/dist/client/image-component",
      "react",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "react-dom/client",
      "shiki",
      "shiki/core",
      "shiki/engine/javascript",
      "shiki/langs/css.mjs",
      "shiki/langs/diff.mjs",
      "shiki/langs/html.mjs",
      "shiki/langs/javascript.mjs",
      "shiki/langs/json.mjs",
      "shiki/langs/jsx.mjs",
      "shiki/langs/markdown.mjs",
      "shiki/langs/python.mjs",
      "shiki/langs/shellscript.mjs",
      "shiki/langs/sql.mjs",
      "shiki/langs/tsx.mjs",
      "shiki/langs/typescript.mjs",
      "shiki/langs/yaml.mjs",
      "shiki/themes/github-dark.mjs",
      "shiki/themes/github-light.mjs",
      "react-dom",
      "sonner",
    ],
  },
  oxc: { jsx: { runtime: "automatic" } },
  plugins: [uiverifyPlugin()],
  resolve: {
    alias: {
      "@/integrations/board/agents": fileURLToPath(
        new URL(
          "../../../apps/board/integrations/board/agents.ts",
          import.meta.url
        )
      ),
      "@/integrations/board/slots": fileURLToPath(
        new URL(
          "../../../apps/board/integrations/board/slots.tsx",
          import.meta.url
        )
      ),
      "@/lib/workspace": fileURLToPath(
        new URL("../../../apps/board/lib/workspace", import.meta.url)
      ),
      "@": fileURLToPath(new URL("../../../apps/chat", import.meta.url)),
      // Both capture workspaces render the app's opted-in query inspector.
      "@tanstack/react-query-devtools": path.dirname(
        appRequire.resolve("@tanstack/react-query-devtools/package.json")
      ),
      "geist-mono.woff2": path.join(
        geistFonts,
        "geist-mono/GeistMono-Variable.woff2"
      ),
      "geist-sans.woff2": path.join(
        geistFonts,
        "geist-sans/Geist-Variable.woff2"
      ),
      "next/image": fileURLToPath(new URL("next-image.ts", import.meta.url)),
      react: path.dirname(appRequire.resolve("react/package.json")),
      "react-dom": path.dirname(appRequire.resolve("react-dom/package.json")),
    },
    dedupe: [
      "react",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "react-dom",
    ],
  },
  test: {
    setupFiles: [fileURLToPath(new URL("setup.ts", import.meta.url))],
    browser: {
      commands: {
        visualAssets: async ({
          page,
        }: {
          readonly page: Page;
        }): Promise<void> => {
          if (pagesWithVisualAssets.has(page)) {
            return;
          }
          await page.route(
            /^https:\/\/(?:favicon\.example\.test|www\.google\.com)\//u,
            async (route): Promise<void> => {
              await route.fulfill({
                body: route.request().url().endsWith("/broken.svg")
                  ? "Invalid image"
                  : '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" rx="3" fill="#2563eb"/></svg>',
                contentType: "image/svg+xml",
              });
            }
          );
          await page.route(
            "https://models.dev/**",
            async (route): Promise<void> => {
              await route.fulfill({
                body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect x="2" y="2" width="12" height="12" fill="currentColor"/></svg>',
                contentType: "image/svg+xml",
              });
            }
          );
          const cdp = await page.context().newCDPSession(page);
          await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.TEST_CPU_RATE) });
          pagesWithVisualAssets.add(page);
        },
      },
      enabled: true,
      headless: true,
      instances: [{ browser: "chromium" }],
      provider: playwright(),
      viewport: { height: 900, width: 1000 },
    },
    include: [
      "src/tools/*/src/renderer.visual.tsx",
      "src/plugins/*/src/*.visual.tsx",
      "src/plugins/*/apps/*/*.visual.tsx",
      "visual/*.browser.test.tsx",
      "../../apps/chat/tests/visual/*.browser.tsx",
    ],
  },
});
