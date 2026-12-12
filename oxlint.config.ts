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
    // Keep the installed Factory sources in their original form during the move.
    "apps/board/app/**",
    "apps/board/integrations/factory/**",
    "apps/board/lib/eve/worker-dependencies.ts",
    "apps/board/{app.config,next.config,proxy}.ts",
    "apps/board/scripts/{dev-factory.mts,seed-factory-board.ts}",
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
  options: { reportUnusedDisableDirectives: "error", typeAware: true },
});
