# Chat application instructions

These instructions apply to this application directory.

## Stack and structure

- Use Next.js App Router, React, the Vercel AI SDK, Tailwind CSS 4, and shadcn/ui.
- Keep shadcn primitives in `components/ui`; its config is `components.json`.
- EVE is the only chat runtime. Browser commands enter through `app/api/eve/[...path]/route.ts`; agent hooks and tools live in `agent/`.
- Keep core tables in `lib/db/schema.ts` and core routers in `trpc/routers/_app.ts`. Follow the [plugin schema rules](../docs/reference/plugin-api.mdx#storage-and-installation) and [tRPC workflow](../../.agents/skills/trpc-patterns/SKILL.md) for plugin-owned tables, queries and routers.
- Keep framework entrypoints thin. Edit [canonical sources](../../packages/registry/DEVELOPMENT.md#sources-and-ownership) for mirrored features. Local edits to installed copies are overwritten.

## Commands

- Run the [repository checks](../../AGENTS.md#repository) for TypeScript, React, JSON and CSS changes. Use `bun format` only when formatting changes are in scope.
- For authenticated browser checks, follow [local sign-in](../../.agents/skills/dev-auth-bypass/SKILL.md) on the discovered development server.

## Database changes

1. Change the owning core or plugin schema.
2. Run `bun db:generate`.
3. Review the generated migration.
4. Run `bun db:migrate` only when applying the migration is in scope.

## Environment and configuration

- Define core variables in `lib/env-schema.ts`. Use `lib/env.ts` for full web validation. Worker modules and shared helpers should read only the settings their operation needs. Declare installable credentials in the item for `scripts/check-env.ts` and validate formats in its server code.
- Follow the [database access rules](../docs/reference/slots/server.mdx#database-access). In app code, use `getAppSession` for account checks. Keep `getAuth()` inside operations that need the underlying auth service.
- Keep session lookups in `lib/db/eve-session-binding.ts` independent of creation, deletion and plugin callbacks. Use `accountTurn` for [metering an existing turn](../docs/reference/slots/server.mdx#host-services). Use `resolveEveConversationScope` to confirm bindings. Only a trusted initial root delivery can claim a pending reservation. Metered child calls register their own lineage.
- Route worker requests for Chat data through `callChatApp` and the handlers in `lib/eve/operations/`. Test local and [connected execution](../docs/deployment/index.mdx#connect-a-running-worker). Reject unavailable or unauthorized operations without falling back to local storage or another identity.
- Keep EVE behavior in `agent/options.ts`, model policy in `lib/model-policy.ts` and web settings in `app.config.ts`. Choose [feature models](../docs/customization/models.mdx#tool-and-plugin-model-defaults) inside the owning item. Verify that removal preserves a valid app configuration. Keep credential readers out of browser code.

## TypeScript and React

- Avoid `any` and type assertions, including `as unknown as`. Fix the types instead of suppressing them.
- Do not create barrel files. Use direct imports and named exports for helpers. Follow the [plugin entry table](../docs/reference/plugin-api.mdx#entry-points) for named slot components and fixed default exports. Preserve native EVE and Next.js exports.
- Define one-off object parameter types inline on the function instead of creating a separate interface.
- Use function components and keep non-interactive work in Server Components. Add `"use client"` only for interactive components.
- Follow the Rules of Hooks; never call hooks conditionally or in loops.
- Derive values instead of duplicating them in state. Keep effects narrowly focused on side effects.
- Use `react-hook-form` with Zod and shadcn Form primitives for non-trivial forms. Co-locate schemas that are not reused.
- Prefer responsive Tailwind classes over JavaScript viewport checks when CSS can express the behavior.
- Use the shared `cn` helper for conditional classes.

## Code quality

- Use `const` by default, `for...of` for iteration, optional chaining, nullish coalescing, and descriptive names instead of magic values.
- Await promises and handle errors deliberately. Do not use async promise executors or `done` callbacks.
- Prefer early returns and named conditions over deeply nested logic or nested ternaries.
- Keep regular expressions at module scope when reused or evaluated in loops.
- Avoid spread-based accumulators in loops.
- Remove `console.log`, `debugger`, and `alert` from production code.
- Use semantic HTML, meaningful alt text, proper headings, input labels, and keyboard support for interactive elements. Add `rel="noopener"` with `target="_blank"`.
- Avoid `dangerouslySetInnerHTML`, `eval`, and direct `document.cookie` assignments unless the task explicitly requires and secures them.
- Use Next.js `Image` instead of raw `img` elements.
- Keep test assertions inside test cases. Do not commit `.only` or `.skip`.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
