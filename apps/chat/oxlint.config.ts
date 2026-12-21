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
    // shadcn-installed Code Block dependencies; keep upstream source unchanged.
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
  overrides: [
    // EVE uses discovered tool filenames verbatim as public tool IDs.
    {
      files: ["agent/tools/deepResearch.ts"],
      rules: { "unicorn/filename-case": "off" },
    },
  ],
});
