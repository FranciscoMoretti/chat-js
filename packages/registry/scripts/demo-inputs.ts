// ChatJS generator inputs only. Installed output and the ownership manifest
// cannot invalidate their producer. Selection stays in installation.ts.
export const demoInputs = [
  "packages/registry/*.{ts,json}",
  "packages/registry/scripts/**/*.ts",
  "packages/registry/src/**",
  "apps/{chat,board}/application.mts",
  "packages/agent/application.mts",
  "packages/agent/presets/**",
  "packages/observability/pino/**",
  "packages/hosting/worker.mts",
  "packages/hosting/{runtime,adapters}/**",
  "packages/{agent,hosting,ui,web}/next/**",
  "packages/web/next-host.ts",
  "packages/registry-validation/src/**",
  "packages/registry-validation/package.json",
  "packages/cli/src/**",
  "packages/cli/package.json",
  "apps/chat/{components.json,oxfmt.config.ts}",
  "{package.json,bun.lock,oxfmt.config.ts}",
  "patches/**",
  "!packages/registry/mirror-manifest.json",
  "!packages/registry/registry.json",
];
