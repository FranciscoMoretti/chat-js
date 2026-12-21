import { defineConfig } from "oxlint";
import { globSync, readFileSync } from "node:fs";
import playwright from "ultracite/oxlint/playwright/js-plugins";

// Chat also uses .e2e.ts for Vitest database tests.
const playwrightImport =
  /from\s+["'](?:@?playwright\/test|@uiverify\/playwright)["']/u;
const chatTests = globSync("apps/chat/tests/**/*.e2e.ts").filter((file) =>
  playwrightImport.test(readFileSync(file, "utf-8"))
);

export default defineConfig({
  // The main Ultracite pass already runs the native rules with type information.
  categories: { correctness: "off" },
  jsPlugins: playwright.jsPlugins,
  overrides: [
    {
      files: [...chatTests, "apps/site/tests/*.spec.mts"],
      rules: {
        "playwright/missing-playwright-await": "error",
        "playwright/no-focused-test": "error",
        "playwright/no-identical-title": "error",
        "playwright/no-page-pause": "error",
        "playwright/no-unsafe-references": "error",
        "playwright/no-unused-locators": "error",
        "playwright/prefer-web-first-assertions": "error",
        "playwright/valid-expect": "error",
        "playwright/valid-expect-in-promise": "error",
      },
    },
  ],
});
