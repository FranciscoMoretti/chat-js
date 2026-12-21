import core from "ultracite/oxlint/core";
import { defineConfig } from "oxlint";
import next from "ultracite/oxlint/next";
import react from "ultracite/oxlint/react";
import tanstack from "ultracite/oxlint/tanstack";
import typedJavascript from "ultracite/oxlint/typed-javascript";

export default defineConfig({
  env: core.env,
  extends: [core, typedJavascript, react, next, tanstack],
  // Oxlint does not inherit ignorePatterns from extended configs.
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    // Keep native shadcn files unchanged.
    "hooks/use-mobile.ts",
    "hooks/use-highlighted-code.ts",
    "lib/highlighter.tsx",
    // Library-installed components and generator-owned registrations.
    "**/components/{ai-elements,ui}/**",
    "!**/components/{ai-elements,ui}/**/",
    "!**/components/{ai-elements,ui}/extra/**",
    "!**/components/{ai-elements,ui}/**/*.{test,spec}.*",
    "!**/components/{ai-elements,ui}/**/__tests__/**",
    "**/chatjs/generated/{installed,installed-routers,installed-uploads,installed-layout,installed-instrumentation}.ts",
    "**/chatjs/generated/*.ts",
    ".eve/**",
    "tests/eve-results/**",
  ],
  options: { typeAware: true },
  overrides: [
    // EVE discovers tools by filename, including overrides of its built-in tools.
    {
      files: [
        "agent/tools/deepResearch.ts",
        "agent/tools/edit_file.ts",
        "agent/tools/read_file.ts",
        "agent/tools/web_fetch.ts",
        "agent/tools/web_search.ts",
        "agent/tools/write_file.ts",
        "agent/tools/end_turn.ts",
        "agent/tools/github_issue.ts",
        "agent/tools/read_fixture_policy.ts",
        "agent/tools/setup_steps.ts",
      ],
      rules: { "unicorn/filename-case": "off" },
    },
  ],
});
