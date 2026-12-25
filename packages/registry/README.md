# @chat-js/registry

Code-first authoring and generated shadcn registry distribution for ChatJS.

Author gateways, tools, plugins and sandboxes in `src/<kind>/<id>/item.ts` with the [public helpers](authoring.ts). Put runtime files in the adjacent `src/` and plugin variants in `apps/<app>/`. Run `bun demo:sync` to regenerate catalogs and the reference application.

```sh
bun run test:types
bun run test:unit
bun run build
```

`build.ts` serializes the catalog and tool descriptors, then runs published `shadcn@4.21.0 build`. shadcn reads the source files and emits `dist/r/*.json`. Both the intermediate `registry.json` and output are generated, never edited. The output directory is cleared first, so deleted items cannot survive a build.

The npm package publishes the authoring helpers and `dist/r/`. The root and `base/` namespaces provide Base UI source. The `radix/` namespace provides Radix source and `eve/` contains standalone EVE items. Each CLI release pins a tested registry version.

## Tools

Tool items install `tool.ts`, an optional `renderer.tsx` and a generated `chatjs.json` under `~/chatjs/tools/<id>/`. The descriptor uses version 1 by default and version 2 with an explicit UI base. The builder derives named exports from the file conventions unless the item declares a bundle.

`chat-js add` delegates installation to shadcn, then generates typed server and client indexes. Direct `shadcn add` installs are supported by running `chat-js sync` afterward. Custom registrations belong in `integrations/tools/execution.ts` and `integrations/tools/ui.ts`. Third-party items use the same shape and standard namespaces in `components.json`.

See [gateway authoring](./src/gateways/README.md) for adapter-specific metadata.

## Organization and naming

A gateway owns its dependencies, environment requirements, capabilities and model defaults in `item.ts`. Its adapter lives in `src/gateway.ts`. See [OpenAI](src/gateways/openai/item.ts) for an example.

`meta.chatjs.kind` identifies a gateway or tool independently of its public name. Registry namespace aliases such as `@chatjs` identify a configured registry source. Public item names remain `vercel-gateway`, `deep-research`, and the other existing names. Source folders do not determine registry addresses or installation targets.

The selected gateway installs into the app's `chatjs/providers/gateway.ts` slot. Tools install under `chatjs/tools/<id>/` with generated installation inputs and app-owned integration modules. Third-party destination namespacing is not inferred from registry aliases and is not added by this source reorganization.

`apps/chat/chatjs/core/gateway/` contains the shared gateway runtime and types shipped with each app. `packages/cli` owns installation and configuration. `apps/chat` is the reference consumer and app template source. New categories such as layouts and caches should introduce source folders and contracts when their first implementation is added, rather than empty scaffolding.

## Ownership inventory

From the repository root, run `bun architecture:inventory` for a summary or `bun architecture:inventory --json` for every file's owners, source paths and cross-module imports. The inventory derives installable ownership from the current demo selection, local registry dependencies, explicit targets and generated tool/plugin descriptors. Core is the complement. It does not mutate installations or replace source receipts.

The scope is present Git-tracked and non-ignored untracked files in `apps/chat` plus all claimed installation targets, including absent targets marked `present: false`. Records include a `templateCopyEligible` flag for the initial template copy filter (which omits demo migration history). This flag does not describe the final scaffold: creation removes reference installables and providers before installing the selected items. The import audit describes the current reference app, not a simulated fresh installation. A file owned by an installable retains that owner even when its framework entrypoint lives outside the plugin folder. Generated composition remains core with a separate role, using generator headers and the demo baseline; app-owned customization files remain core. Inventory counts include tests/assets, while the import audit excludes test files and repository-only source. Static imports, type imports, re-exports, literal dynamic imports and literal `require` calls use the app's TypeScript resolver. Computed imports, external packages and external registry URLs are outside this audit.

`--check` exits nonzero for shared or missing targets, unresolved local imports, or import crossings needing review. Crossings through generated composition, direct declared registry dependencies, and explicitly reviewed public core contracts are distinguished from unresolved findings. This is an audit command, not yet a required CI gate: existing crossings must be reviewed before enforcing it globally. Do not accept them by recording a blanket baseline.

Session identity (`lib/eve/session-identity.ts`) is a core contract. MCP and research consume it; neither installs or overwrites it. The minimal scaffold retains it independently of those selections.

## Plugin database schemas

The builder records `database/tables.ts` in the selected plugin’s `databaseSchemas` list. Declare additional schema paths relative to the app root under `chatjs/plugins/<id>/`. Sync validates the selected descriptors and files, then generates `chatjs/generated/installed-database.ts`. Drizzle consumes that list alongside `lib/db/schema.ts`. This is composition metadata, not a barrel that core runtime modules import. MCP contributes `chatjs/plugins/mcp/database/tables.ts` and consumes the core user table for its foreign key.

Fresh scaffolds exclude the demo's historical migrations. After installing dependencies, create runs the offline `db:generate` script to generate the selected schema's initial migration. Only create generates a baseline, and it refuses a nonempty migration directory. Add and sync preserve the app's migration history. Schema generation and applying migrations remain separate actions. ChatJS supports new installations, without migration support for older template versions.

## Tool configuration

Tools can declare `config: { key }` and export `configSchema` from their own `configuration-schema.ts`. Sync generates `chatjs/generated/installed-config.ts` from installed descriptors, rejecting duplicate or reserved keys. The core composes those schemas under `ai.tools`, deriving both input and output types. The editable interface remains `agent.config.ts`. Unknown tool keys are rejected at the type and runtime boundaries.

Gateways supply `roles.smart`, `roles.balanced`, `roles.fast`, and optional `roles.image`/`roles.video`. Tool schemas own their defaults and choose from these roles through the pure `lib/config-models.ts` core contract. They must not import runtime configuration or credentials. Document assistant actions similarly belong to document bundles and enter core through a generated registration. Follow-up suggestions and attachment limits remain core because core runtime code consumes them independently of installable tools.

## Plugins and composition

`definePluginItem` derives the installed `plugin.json` from the selected files. Plugin descriptors use contract version 4. Sync generates static imports for the [documented entries](../../apps/docs/reference/plugin-api.mdx).

Plugins own their installed files under `chatjs/plugins/<id>/` and the Next and EVE files mapped from `src/adapters/` or `apps/<app>/adapters/`.

Generated tool and plugin registrations live under `chatjs/generated/`. App-owned tool and renderer composition lives in `integrations/tools/execution.ts` and `integrations/tools/ui.ts`. `composer-controls.ts`, app layout JSX, `app.config.ts`, and `agent.config.ts` remain app-owned. Adding a plugin with existing contribution kinds requires no CLI whitelist change. New contribution kinds require an explicit host contract and generator support.

Export React components by slot name in `<surface>.slots.tsx`. Sync matches them to `integrations/<surface>/slots.tsx` and keeps shell contributions in a separate list. See [client slots](../../apps/docs/reference/slots/client.mdx) for Markdown and dynamic results. App-owned layouts place slot components beside ordinary JSX. Composer attachment and extension slots surround app-owned tool controls. Plugin components and wrappers remain editable source, with normal dynamic imports and Suspense for deferred UI. Installation and synchronization do not patch these files. Global layout plugins use their own list so authentication routes do not import chat plugins.

Keep plugin-owned queries and behavior inside the plugin. The supported host seams are the typed contracts in `chatjs/core/chat/contracts.ts`, and `chatjs/core/installation/contracts.ts`, together with the host's shared UI primitives, session provider, navigation helpers, and tRPC client. Core consumers import generated composition instead of optional plugins. New host interactions should extend a specific contract rather than introducing a general service locator. Server entries must stay outside client import graphs.

Declare plugin prerequisites in `requiresPlugins`. `chat-js remove <id>` uses this ownership and the installed-source receipt to disconnect contributions safely. It retains schema modules and their local dependencies for future migration generation. See [CLI removal and composition](../cli/README.md#removing-plugins) for customization and recovery behavior.
