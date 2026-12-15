import type { Application } from "./define-application";
// Names are a consumer contract; versions come from the normalized app manifest.
// Includes shipped core source, styles, configuration and supported executable scripts.
export const coreDependencyNames: readonly string[] = [
  "@ai-sdk/provider",
  // Keep AI SDK schema identity stable when Bun adds MCP to an existing app.
  "@ai-sdk/provider-utils",
  "@base-ui/react",
  "@better-auth/core",
  "@playwright/test",
  "@radix-ui/react-accordion",
  "@radix-ui/react-alert-dialog",
  "@radix-ui/react-avatar",
  "@radix-ui/react-checkbox",
  "@radix-ui/react-collapsible",
  "@radix-ui/react-dialog",
  "@radix-ui/react-dropdown-menu",
  "@radix-ui/react-hover-card",
  "@radix-ui/react-label",
  "@radix-ui/react-popover",
  "@radix-ui/react-progress",
  "@radix-ui/react-scroll-area",
  "@radix-ui/react-select",
  "@radix-ui/react-separator",
  "@radix-ui/react-slider",
  "@radix-ui/react-slot",
  "@radix-ui/react-switch",
  "@radix-ui/react-tabs",
  "@radix-ui/react-toggle",
  "@radix-ui/react-tooltip",
  "@radix-ui/react-use-controllable-state",
  "@shadcn/react",
  "@streamdown/code",
  "@t3-oss/env-nextjs",
  "@tailwindcss/postcss",
  "@tailwindcss/typography",
  "@tanstack/react-query",
  "@trpc/client",
  "@trpc/server",
  "@trpc/tanstack-react-query",
  "@types/json-schema",
  "@types/node",
  "@types/react",
  "@types/react-dom",
  "@vercel/oidc",
  "@workflow/world-postgres",
  "ai",
  "better-auth",
  "class-variance-authority",
  "clsx",
  "cmdk",
  "cn",
  "date-fns",
  "dotenv",
  "drizzle-kit",
  "drizzle-orm",
  "eve",
  "files-sdk",
  "lucide-react",
  "nanoid",
  "next",
  "next-themes",
  "oxfmt",
  "oxlint",
  "oxlint-tsgolint",
  "pino",
  "pino-pretty",
  "postcss",
  "postgres",
  "react",
  "react-dom",
  "server-only",
  "shadcn",
  "shiki",
  "sonner",
  "streamdown",
  "superjson",
  "tailwind-merge",
  "tailwindcss",
  "tsx",
  "tw-animate-css",
  "typescript",
  "ultracite",
  "use-stick-to-bottom",
  "usehooks-ts",
  "vaul",
  "vite-tsconfig-paths",
  "vitest",
  "zod",
];

// Registry source may inherit only these host platform packages without declaring them.
// Adding a package to coreDependencyNames does not extend this contract.
export const inheritedRegistryDependencies: readonly string[] = [
  "react",
  "react-dom",
  "next",
  "ai",
  "eve",
  "zod",
  "@ai-sdk/provider",
];

export const selectCoreDependencies = (
  dependencies: Readonly<Record<string, string>>,
  app?: Application
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(dependencies).filter(
      ([name]) =>
        coreDependencyNames.includes(name) ||
        app?.packages?.includes(name) === true
    )
  );
