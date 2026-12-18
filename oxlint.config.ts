import core from "ultracite/oxlint/core";
import { defineConfig } from "oxlint";
import next from "ultracite/oxlint/next";
import react from "ultracite/oxlint/react";
import tanstack from "ultracite/oxlint/tanstack";

export default defineConfig({
  extends: [core, react, next, tanstack],
  // Oxlint does not inherit ignorePatterns from extended configs.
  ignorePatterns: [
    // These sources are checked at their Chat mount paths, where imports resolve to the installed adapters and runtime.
    "packages/{web,agent,hosting,ui}/next/**",
    "packages/hosting/adapters/postgres/drizzle*.ts",
    "packages/hosting/adapters/postgres/scripts/**",
    // Generated from the typed brand sources.
    "packages/brand/assets/runtime/*.js",
    ...(core.ignorePatterns ?? []),
    // shadcn-installed Code Block dependencies; keep upstream source unchanged.
    "apps/chat/hooks/use-highlighted-code.ts",
    "apps/chat/lib/highlighter.tsx",
    "examples/**",
    "apps/site/components/create-preview/ui/**",
    "apps/site/components/create-preview/application-icons.generated.tsx",
    // Vendored MIT shadcn Create source; preserve upstream formatting and patterns.
    "apps/site/vendor/shadcn-create/**",
    "**/chatjs/generated/*.ts",
    // Library-installed components and generator-owned registrations.
    "**/components/{ai-elements,ui}/**",
    "!**/components/{ai-elements,ui}/**/",
    "!**/components/{ai-elements,ui}/extra/**",
    "!**/components/{ai-elements,ui}/**/*.{test,spec}.*",
    "!**/components/{ai-elements,ui}/**/__tests__/**",
    "**/.eve/**",
    "**/tests/eve-results/**",
  ],
  overrides: [
    // EVE derives these public Board tool IDs from their filenames.
    {
      files: [
        "apps/board/integrations/factory/agent/tools/edit_file.ts",
        "apps/board/integrations/factory/agent/tools/end_turn.ts",
        "apps/board/integrations/factory/agent/tools/github_issue.ts",
        "apps/board/integrations/factory/agent/tools/read_fixture_policy.ts",
        "apps/board/integrations/factory/agent/tools/setup_steps.ts",
      ],
      rules: { "unicorn/filename-case": "off" },
    },
  ],
  options: { reportUnusedDisableDirectives: "error", typeAware: true },
});
