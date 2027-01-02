# Registry mirror development

Run `bun dev` from the repository root and edit canonical registry source. **registry-mirror** publishes the selected installation into `apps/chat`, then starts the app after successful reconciliation. Saves update the running preview through Next and EVE's own watchers. `dev:query`, `dev:scan`, `dev:debug` and the development supervisor use the same launcher.

Installed registry files in **our reference app** are disposable generated output. Local changes to those files are overwritten on the next reconciliation. Consumers installing the registry into their own applications still own and customize their installed source; this mirror is a repository development tool.

## Check both sides of an integration

1. Start with [Slots and APIs](../../apps/docs/core/composition.mdx). Keep feature-specific code in the item. Compose it through discovered files. Do not query the generated plugin list from a feature or special-case a built-in ID in core.
2. Give contributions the smallest useful context. For instance, Chat binds title operations to one creation. The scoped sessions integration parses requests and the plugin checks credentials and policy. Keep browser and server imports separate.
3. Run `bun architecture:inventory --check` and the installation tests in `packages/registry/test/installation-validation.test.ts`. Check empty, isolated, removal and reinstall cases. Verify a public contract with another plugin ID in `packages/cli/scripts/test-registry-authoring.sh`. Test stored results with the renderer present and absent.
4. Review the actual generated files. The static checks flag direct imports, common literal plugin checks, tagged result names and feature-named implementation files. They cannot establish whether an arbitrary helper belongs to a feature. Inspect generic filenames and computed decisions during review.

## Sources and ownership

- Plugins use `packages/registry/src/plugins/<id>/src/` for shared source and `apps/<app>/` beside it for variants. Put Next.js and EVE adapters in the corresponding `adapters/` directory.
- Each `item.ts` declares dependencies and capabilities. The builder discovers [plugin tables](../../apps/docs/reference/plugin-api.mdx#storage-and-installation) in `database/tables.ts`. The registry discovers implementation files under `src/` and maps `adapters/` relative to the app root.
- Tools, gateways and sandboxes follow the same `item.ts` and `src/` layout. Storage providers come from the Files SDK.
- Declare shared source bundles in [shared-items.ts](shared-items.ts). These are ordinary shadcn dependencies with no ChatJS runtime contract. Install them through `registryDependencies` only when a consumer needs them.
- Chat selection lives in `demoInstallation` in `packages/registry/installation.ts`. The [Board reference app](../../apps/board/README.md) has its own selection in `scripts/sync-web-app.ts`.
- The shared Next host is assembled by [nextHost](../web/next-host.ts) from `packages/{ui,web,agent,hosting}/next/` and `packages/hosting/runtime/`. Runtime files mount under `lib/` and use relative imports. The web adapter owns the health route. Other sources use install-relative paths. Each path must have one owner. The web apps supply their own database schema and worker adapters. The Chat mirror tracks their installed copies. Board generates its own ignored copies on startup.
- Each web starter declares its capabilities in `apps/<id>/application.mts`. Template sync discovers these declarations before loading the browser registry. The CLI bundles the corresponding installers separately.
- [Agent presets](agent-presets.ts) expand to editable choices. [resolveProject](project-plan.ts) separates these choices from what the destination installs. Save `selection` in a preset or recipe. Use `distribution` for files and `capabilities.native` for the EVE installer. Account and thread permissions stay in their respective publication handlers.
- Application-owned files: credentials, dependency manifests, `app.config.ts`, `lib/model-policy.ts` and `agent/options.ts`, UI ordering and custom extensions stay in the application.

`bun demo:sync` performs one reconciliation. `bun demo:check` verifies current output without changing it. Commit generated source and `packages/registry/mirror-manifest.json` together. The manifest contains **paths only**: it grants cleanup ownership for previously generated files. Missing generated files are restored; edited generated files are overwritten; previously recorded files absent from the next installation are deleted. Unrecorded files are never swept from a directory. There is no content baseline or `--discard` option.

The ChatJS adapter derives current output ownership from the resolved installation plan, plus composition-generator and provider-configuration outputs. The mirror rejects unauthorized current outputs, path traversal and symlinked destinations before publishing. Treat the manifest as ownership configuration: adding a path authorizes its later deletion. It is not an inventory of every app file.

## Starter contracts

### Add a web starter

Use a lowercase directory name such as `apps/help-desk`. Export a browser-safe descriptor from `application.mts`. The directory, selection kind and command-line ID must agree. The ID `none` is reserved for standalone EVE.

```ts
import { defineWebApplication } from "../../packages/registry/define-application";

export const application = defineWebApplication("help-desk", {
  label: "Help Desk",
  packages: ["your-app-dependency"],
});
```

1. Supply your own Next routes, app and agent configs, `agent/agent.ts`, `package.json`, `tsconfig.json` and `next.config.ts`. Declare the versions of extra packages in your manifest. List their names in `packages` so they survive dependency selection. The standard installer configures auth, PostgreSQL, file storage and a root EVE worker. The worker imports `agentOptions` from `agent/options.ts`. Register health checks in `lib/eve/worker-dependencies.ts`.
2. Implement `lib/db/schema.ts`, `integrations/database.ts`, `lib/db/migrate.ts` and the `db:generate` script for your schema. Provide `lib/eve/worker-dependencies.ts` for the root worker’s database readiness check. Keep your routes and business logic outside the shared [host files](../web/next-host.ts).
3. Add `"host:sync": "bun ../../scripts/sync-web-app.ts"` to the app scripts. Ignore its disposable files and `.host-manifest.json*` in Git. Run `bun template:sync` at the root, then `bun run --cwd apps/help-desk host:sync`. Commit both generated indexes with the starter. Run `bun template:check` and test `bun packages/cli/src/index.ts create sample --app help-desk --yes` from the checkout. A published CLI only offers the apps bundled into that release.
4. Declare the starter's supported services, agent capabilities and plugin defaults in `application.mts`. Set `registryTools` only when the starter supplies the [tool APIs](src/ownership-policy.ts) for tool usage, image context and model output, plus the file storage and upload support needed by its tools. This opt-in applies to direct and transitive dependencies. Each web app exports `config`, `AppConfig` and `Config` from `lib/config.ts` and a resolved `modelPolicy` from `lib/model-policy.ts`. Define the app's typed `defineModelPolicy` in `lib/ai/model-policy.ts` using `catalogPolicySchema` from `lib/ai/gateways/models.ts`. Enable `modelPicker` only when the app enforces `app.modelIds` for conversations, including requests without a picker plugin. Use `renderModelPolicy` to write the starter's policy during creation. Later provider changes preserve the file. Create and the CLI offer composer choices only for compatible plugin implementations. Native EVE items follow the agent capability policy. Create and the CLI use [the installation plan](project-plan.ts), [infrastructure](infrastructure.ts) and [provider defaults and edits](create-catalog.ts). Share changes to these rules across both interfaces. Keep model, gateway and presets in Agent, hosting and providers in Setup, and appearance and plugins in App. Use the resolved selection for display and export. Keep inactive choices in the builder draft.
5. Create shows the worker by default. For a live preview, put `<id>-project.ts` and `<id>-preview.tsx` in `apps/site/components/create-preview/`. Run `bun run --cwd apps/site sync:create`. Custom migrations like Board’s still require a dedicated installer. Use [defineApplication](define-application.ts) for those cases.

Use [selectApplication](project-configuration.ts) when changing applications. Only the active selection goes into the installation code. The editor retains unsupported choices separately for a return trip. Use [agent presets](agent-presets.ts) and [setup presets](setup-presets.ts) to apply editable choices. Create, CLI flags and interactive prompts share the same provider and hosting policies. Put app-specific notes and deployment requirements in the descriptor’s optional `guidance` field. Resolve it against the catalog before export. Only an `exportable` result may become a command. Test fresh and imported selections in [Create parity](../../scripts/create-parity.test.ts), including switching applications and CLI replay.

The project module default-exports a [PreviewDefinition](../../apps/site/components/create-project.ts). Declare unique names in `scenes`, starting with a scene that works without plugins. The preview file default-exports a React component. Keep plugin controllers in the preview and out of project metadata. Create imports only local modules for registered starters. External metadata can request only reviewed local examples. See [Board](../../apps/site/components/create-preview/board-project.ts) and [Chat](../../apps/site/components/create-preview/chat-project.ts).

A starter opts into plugins with `plugins: {}` in `application.mts`. Set `chatjs.app` in its package manifest to the starter ID. A plugin using an application-specific slot declares `requiresApp`, for example `"board"` for `ThreadSearch`. Shared entries can specify just `requiresCapabilities`. A new slot needs no CLI wiring. Keep preview code out of the installed app.

Run `bun architecture:inventory --check` after syncing the reference apps. Use `--json` for file-level evidence. Chat uses its demo installation. Other web starters record the resolved item names and files in `.host-manifest.json` when publishing the local mirror. [The import policy](src/ownership-policy.ts) recognizes shared UI primitives, named contracts, provider bindings and direct registry dependencies. [Existing private imports](src/private-imports.json) remain review debt. New edges and stale entries fail the check. Remove a matching entry when cutting an import. Use the Drizzle client in query modules, server actions, operator commands and Chat transaction callbacks. Reference core tables only from schema declarations. Keep database access out of UI modules. Use the app’s tRPC client, session provider and owner-scoped procedures for authenticated calls. Image and video generation share `chatjs/shared/media/media-generation.ts` for model selection, usage settlement and file storage.

### Change a plugin contract

1. For a discovery change, edit [plugin-entry.ts](plugin-entry.ts) and its purpose in [authoring-docs.ts](scripts/authoring-docs.ts). Keep the React, server or EVE implementation in its own runtime. Document the [slot rules](../../apps/docs/reference/slots/server.mdx#slot-contracts), including conflicts, retries and permissions.
2. When exposing an operation, add its exact export to the appropriate contract in [ownership-policy.ts](src/ownership-policy.ts). Explain when to call it in the runtime reference. Run `bun docs:authoring` at the repository root and review the generated [API index](../../apps/docs/reference/application-apis.mdx).
3. Run `bun run --cwd packages/cli test:registry-authoring` and `bun run --cwd packages/registry test:installation`. Test a published item against each supported starter with `chat-js registry check --target <app> --item <name>`. Verify behavior in a customized app, including removal and reinstall. A passing metadata check alone cannot establish compatibility.

### Module loading

Use ordinary imports for [lifecycle callbacks](../../apps/docs/reference/slots/server.mdx#after-creation) and other known dependencies. Keep work such as opening connections, reading credentials or calling a model inside the operation that needs it. Installation already excludes unselected plugins. Follow the [database access rules](../../apps/docs/reference/slots/server.mdx#database-access) and run `eve info --json` without database credentials before testing a configured worker.

Use `import()` when the module path is known only at runtime, an optional payload is expensive, or an eager import would cross a runtime boundary. For example, native EVE sessions can skip loading a web session provider that requires a database. Put the import behind the relevant check and test the path that skips it. If a cycle forces a dynamic import, fix the dependency direction first.

### Shared source

Keep application-owned mounts under `integrations/`. Keep feature-specific code under the plugin or tool that uses it. Put reusable registry code in `packages/registry/src/shared/` for installation into `chatjs/shared/`. Declare shared implementations in `shared-items.ts` and depend on them through `registryDependencies`. For example, Guest Chat and Sharing both install `@chatjs/chat-transcript`. Standalone Chat keeps its viewport and sidebar slots even when neither plugin is present. A plugin may ship its own `src/README.md`.

The CLI checks static imports when removing a plugin. It retires an unchanged file in `chatjs/shared/` or `chatjs/ui/` when the removed source was its last importer. Use direct imports so the CLI can see local consumers. Locally edited shared files stay in the app.

### Support multiple apps in one plugin

Follow [Build a plugin](../../apps/docs/plugins/build.mdx) for the public contract. Start with the usual `src/` and `src/adapters/` directories.

When the same entry can run across apps, use a shared capability. For example, [Image Viewer](src/plugins/image-viewer/item.ts) declares `requiresCapabilities: ["file-viewer-actions"]`. Each supporting starter lists that capability under `plugins.capabilities` in `application.mts` and renders [FileViewerActions](../ui/next/integrations/files/slots.tsx) with its authorized URL. One manifest and one binding work across apps. Keep optional controls in registry dependencies such as `@chatjs/viewer-action`. Test adding and removing the plugin in each starter. A descriptor can require both an app and capabilities. Both constraints must match.

Split out an integration when a second app needs different slots, queries or navigation.

- Keep one plugin directory and one public ID. Put differences under `apps/<app>/`, using the application ID. The source index includes common files and the selected integration. Both install under `chatjs/plugins/<id>/`. An `adapters/` directory at either level maps to the app root. Duplicate destinations fail during catalog generation.
- Use one `definePluginItem` call in [item.ts](src/plugins/search/item.ts). Follow the [app variant rules](../../apps/docs/reference/registry/plugin.mdx#application-variants). Check the generated dependencies and schema paths in each concrete item and the metadata-only selector.
- Use ordinary props and callbacks for app data. Search shares [one hook](src/ui/search/use-search.ts) through `@chatjs/search-core`. Board maps its existing thread API to pages. Chat contributes an index and a router. Neither starter needs Search code to render an empty slot.
- Run `bun demo:sync`, the other starter's `host:sync`, and `bun run --cwd apps/site sync:create`. Check empty and isolated installs, data access, selection, and removal with the packed CLI. Run `bun architecture:inventory --check` to catch private imports.

### Conversation creation

Use the shared fields and validation in `lib/conversations/contracts.ts` for new conversation inputs. Keep the serialized field order stable. Use `eveMutationProcedure` for owner-scoped mutations that require the same origin. On the server, `startConversation` returns the original HTTP response and an admission outcome. Only a waiting outcome allows automatic progress. An unresolved attempt must keep its operation ID. Call `scheduleCreationEffects` once with all outcomes. It schedules root enrichment for the first bound candidate or `afterBranch` for each bound fork. Forks inherit the source title.

An installed `conversation/create.ts` resolves the saved request. Save any remaining plugin recovery work before returning the binding. Chat clears the matching pending operation after the handler succeeds. Plugins must leave the composer's storage key alone.

### Registry dependencies and server access

Use `registryDependencies` to install source. A `requiresPlugins` entry checks installed identity and does not select a source. Use the same [dependency traversal](installation-graph.ts) for catalog metadata, CLI plans, manual exports and ownership checks. Keep source fetching and installed-project inspection in the CLI.

Follow the [database access rules](../../apps/docs/reference/slots/server.mdx#database-access) for plugin-owned storage. Restrict core table references to foreign keys in schema files. Keep connection pools in server integrations. For advisory locks use `@chatjs/postgres-lock` and namespace the key in the consumer.

### Operator commands

Place executable scripts under the plugin's `commands/` directory. Import the [optional maintenance iterator](src/shared/chat/conversation-maintenance.ts) only from a command and declare `@chatjs/conversation-maintenance` in the relevant Chat item. Keep shared per-branch work separate so worker hooks can use it without importing cross-owner enumeration. See [maintenance commands](../../apps/docs/reference/slots/server.mdx#maintenance-commands).

### Settings and connectors

Render settings inside the app's `SettingsPage` components. Use `HydrateQuery` for a page that streams after the layout and needs a separate query cache. MCP validates credentials in `chatjs/plugins/mcp/setup.ts` using `@chatjs/required-credentials` at `chatjs/shared/setup/required-credentials.ts`. The PostgreSQL adapter's `createPostgresPool` supports an independent connection limit for waiters whose callback uses the main pool. MCP owns its advisory key, timeout, cancellation and refresh policy. MCP owns tool identifiers and result envelopes in `chatjs/plugins/mcp/result.ts`. Its `tool-results.ts` contributes a validated [dynamic tool result](../../apps/docs/reference/slots/client.mdx#dynamic-tool-results). Chat's fallback displays the public output of a saved envelope after uninstall.

### Create previews

Run `bun run --cwd apps/site sync:create` after `bun demo:sync` when adding UI entries. Create reuses Chat's installed modules and generates static imports for other built-in UI entries. The iframe mounts only the plugins in the resolved selection. Provide fixture data and scenes in the site for new app behavior. External registry modules are never loaded into the preview.

## File discovery

Use the [public authoring helpers](authoring.ts) in `src/{gateways,tools,sandboxes,plugins}/<id>/item.ts`. Put installable code in the adjacent `src/` directory. Plugin variants may also supply `apps/<app>/`. Only local builds load declarations. The CLI and the built-in registry share [discovery](scripts/discover.ts) and [compilation](scripts/compile.ts). Publish compatible shadcn JSON directly if you use another authoring tool.

Run `bun demo:sync` after a change. Commit each generated `catalog.ts` and the reference mirror. The catalogs contain metadata and file targets. Create reads this static data and never runs external entries. `bun demo:check` detects stale catalogs. The packed CLI test rebuilds the built-ins outside this repo and compares the results.

For a single tool such as `generate-image`, `tool.ts` exports `generateImageTool`, `renderer.tsx` exports `GenerateImageRenderer`, and an optional `availability.ts` exports `generateImageAvailability`. Use the `composer` field in `item.ts` for the menu label and icon. Multi-tool bundles specify export mappings explicitly. Native EVE workflow files stay under `agent/`.

Keep tests, runner configuration and fixtures in the authoring repository. The [source filter](test-source.ts) applies to the built-in templates and registry authoring. The CLI leaves existing project tests alone. Verify generated apps from outside the project with [the packed CLI fixture](../cli/test/installation-parity.ts). Web starters retain `test:types` for Next route types and TypeScript.

Keep feature decisions callable without booting a framework. For example, [Follow-up Suggestions](src/plugins/followup-suggestions/apps/chat/suggest-for-turn.ts) receives a claim function. A successful claim gives it one generation operation and one save operation. The [adapter](src/plugins/followup-suggestions/apps/chat/generate-suggestions.ts) binds both to the authorized completion. Test the decision with local functions, then check durable claims and accounting through the real integration.

## Hosting and observability

The Next host mounts these additional sources when it assembles Chat and Board.

- `packages/hosting/adapters/{eve,postgres}/` supply deployment settings, authentication and database access.
- `packages/observability/pino/` provides structured logging under `lib/`.
- `packages/web/next/lib/eve/` owns EVE client requests, the worker health probe and web worker configuration. The standalone scaffold calls `defineAgent` directly.

The web health route passes the EVE probe and application dependencies to the shared readiness check. The runtime in `packages/hosting/runtime/` runs independently of the host and database.

## Extending an app-owned slot

The app decides where a slot renders and what props it receives. In Chat, keep the `SidebarActions` mount and its renderer in the sidebar when rearranging the menu. Search and Gallery can then be added or removed without rewriting the sidebar.

To include a local component, edit the slot declaration in `integrations/chat/slots.tsx` and import the component from your app.

```tsx
export const SidebarActions = defineSlot<{
  readonly render: (action: SidebarAction) => ReactElement | null;
  readonly ownerId?: string;
  readonly onChatSelect: (id: string) => void;
}>({ CompanySearch });
```

Local items render in declaration order after installed items, including when the installed list is empty. Their names are stable React keys. The slot's `useHasContent()` reports whether it has registered items. Each item still decides whether to render for the current session. Keep optional plugin imports out of local declarations so removal can leave app code intact.

Search exports `SearchChats` as `SidebarActions` in [chat.slots.tsx](src/plugins/search/apps/chat/chat.slots.tsx). Follow the [named slot rules](../../apps/docs/reference/slots/client.mdx#named-slot-modules) when using this form. Sync updates the installed list under `chatjs/generated/`. The closest `Plugins` provider supplies the installed items for its subtree. Local items belong to the slot in every subtree.

## Native UI variants

Feature state, queries, mutations and library-independent presentation stay shared. `ui-implementations.ts` explicitly declares the few feature-level boundaries that need different native composition. Each entry names an installed target, its canonical Base source (the unsuffixed reference implementation), and a neighboring `.radix.tsx` implementation. Boundaries that need different UI SDK composition also declare a `.ui-sdk.tsx` file. The remaining UI SDK boundaries share the unsuffixed implementation. Ordinary components import shadcn directly. Repeated compositions such as hints, action buttons and navigation links have small native implementations, rather than duplicating application state or translating JSX.

`selectUiSources` resolves a complete batch before publication and validates that both implementations exist and are nonempty. Selection copies authored source verbatim; there is no Base-to-Radix source transformer. Their callers import the unsuffixed destination; consumers receive only the chosen implementation there, without a runtime library switch or internal variant imports. Keep a pair's feature interface small: data, callbacks and shared content. App-owned state, permissions, persistence and server calls belong in the shared integration.

Registry generation selects **per item**, because different gateway/storage items intentionally install to identical paths. It validates both libraries' dependency contracts before replacing build output. The scaffold uses the same selector on its canonical app-owned sources, then removes the alternative source files. Plugin manifests list the shared source and unsuffixed implementation; the reference mirror installs Base. Add new installed paths to those manifests and run `bun demo:sync`. The native variants use the core's existing native shadcn dependencies; any new external dependencies must pass the per-item dependency audit for both libraries.

`bun run build` emits complete `dist/r/base/`, `dist/r/radix/`, and `dist/r/ui-sdk/` namespaces. The original `dist/r/<name>.json` remains Base-compatible, and the Base namespace is a byte-for-byte copy. Item IDs, destination paths and `@chatjs/` dependencies stay unchanged. Plugin descriptors use contract version 4. UI-specific plugins and version 2 tools declare their native `uiBase`. The installer validates versions and UI compatibility before writing. Scaffold setup forwards shadcn preset/theme arguments unchanged and selects the registry namespace, so later installation uses the same generated sources. Selection never runs against consumer customizations during add/sync.

The native boundaries are search dialog nesting/backdrop/trigger composition, editable-bubble fallback DOM, context hover timing, and tool/connector/project/share menu activation and dismissal. Search content and keyboard shortcut state, edit handlers, usage calculations, authorization and menu mutations remain shared. The app and registry TypeScript projects exclude `.radix.tsx` and `.ui-sdk.tsx` because their aliases resolve Base UI primitives. Standalone generated apps type-check the selected files against their native primitives. Browser fixtures use the same explicit manifest with the generated app's native components.

This follows shadcn/ui's authored `registry/bases/base` and `registry/bases/radix` sources at commit `481d523374745e77d0cf9c53a4115ab5dd7c8481`. Library-specific slots, direction context, selection indicators, transport options and state selectors live in native source files. Shared compositions are copied unchanged. No AST pass renames props, removes options, synthesizes children or translates CSS selectors. The regular registry build and shadcn's own styling/import transformations remain responsible for packaging and installation.

For an additional boundary, declare the exact source paths in `ui-implementations.ts`, author the required native files, register the unsuffixed target and shared files in its owner, and add meaningful browser coverage. Validate fresh scaffolds for each base, installed registry items, native type checks and interaction/visual parity. Missing files must fail before source publication. Source selection does not make filesystem publication transactional if an I/O write fails midway.

## Three responsibilities

1. **ChatJS adapter** (`scripts/demo-mirror.ts`, `demo-generator.ts`, `demo-worker.ts`) reads the real preset and uses the CLI planner, shadcn transforms and formatter in a temporary installation. Fresh subprocesses reload imported configuration. It returns the complete desired files without publishing into the app.
2. **registry-mirror** (`scripts/registry-mirror/mirror.ts`) publishes generated files, removes obsolete recorded outputs, maintains the path manifest, watches declared inputs and serializes reconciliation. It has no knowledge of ChatJS plugins, Next, EVE or Turbo.
3. **Development launcher** (`scripts/demo-dev.ts`, `demo-watch.ts`, `demo-processes.ts`) waits for settled success, starts Turbo/Next/EVE, reports stale previews and shuts down owned processes.

The local mirror interface is:

```ts
interface FileGenerator {
  readonly inputs: readonly string[]; // relative to sourceRoot; ! excludes
  generate(): Promise<ReadonlyMap<string, Uint8Array>>; // COMPLETE output
}

const mirror = createRegistryMirror({
  sourceRoot,
  destinationRoot,
  manifestPath,
  ownedPaths: () => currentPlanPaths, // exact destination-relative paths
  generator,
});
await mirror.run();
await mirror.run({ check: true });
await mirror.watch({ signal, onEvent });
```

`ownedPaths` is evaluated after generation, so an adapter can expose its freshly resolved plan. Prior manifest paths separately authorize obsolete-output cleanup. Watch events report `success` with a `settled` flag, `failure`, or `watch-error`. The launcher uses settled success for initial readiness. Keep this module local until a second real consumer justifies a shared package.

## Reconciliation and failures

Watching begins before the first input snapshot. Content hashes bracket each pass; edits during generation trigger another pass. An 80 ms quiet window coalesces saves, and a two-second content poll covers missed notifications or unavailable native watches. Generation runs serially and is allowed to finish on abort. Once edits settle and generation succeeds, the output catches up; this does not promise an atomic snapshot of actively edited source.

Generation failure leaves existing output and its manifest untouched. Initial failure keeps the app stopped; later failure marks the running preview stale. The watcher retries after changes or its safety poll. Unchanged outputs and manifests are not rewritten.

Publication stages file contents first, then replaces files individually. The path manifest records additions before replacement and drops obsolete paths after cleanup, allowing a retry to repair a partial publication failure. File-to-directory or directory-to-file target changes are rejected before publication; remove the obsolete generated path manually before retrying. The mirror never recursively deletes an output directory. There is **no atomic multi-file visibility or rollback guarantee**: Next/EVE can observe intermediate files, and an I/O error during publication can leave partial output until a successful retry.

A writer lock (`mirror-manifest.json.lock`) covers generation and publication, including manual runs. A second watcher is rejected by `mirror-manifest.json.watch.lock`. Normal shutdown drains active work and releases both locks. Generation workers have a 60-second deadline; a hung worker is killed before releasing its lease, while publication still drains. Unchanged failures retry with exponential backoff (2–30 seconds); source changes retry immediately. After a crash or SIGKILL, verify the recorded PID has stopped before removing a stale lock; locks are not stolen automatically. The launcher uses an isolated process group and IPC so Bun/dotenv wrapper shutdown can still drain publication. App process cleanup tracks descendant start times to avoid signalling reused PIDs or other checkouts.

## Incremental generation and limits

The adapter's first pass generates the complete installation. Declared plugin source/adapter edits can regenerate only their mapped outputs through the real installer, including one-to-many mappings, then return the complete merged map. Incremental state and change tracking stay inside the adapter. Preset, manifest, tools/providers, generator/configuration, added/deleted and unknown paths trigger full generation. A generator import graph also forces a full pass when a plugin source file is imported by configuration. Bun versions without import-graph metadata safely use full generation.

Generated output, the ownership manifest, locks and build artifacts are excluded from generator inputs. Restart `bun dev` after editing the watcher implementation. Root dev retains Turbo prerequisite builds; it does not continuously rerun the whole Turbo build graph. Next watches UI dependencies; EVE watches its authored runtime imports and updates generations or replaces workers as needed.

The launcher uses POSIX process groups, matching the existing supervisor. It never installs packages or migrates databases. `dev:eve` still serves explicitly built production artifacts; `dev:electron` connects to a separately running app. Running the application dev command directly bypasses this repository mirror.

## Runner comparison — 2026-10-25

Experiments used Bun 1.3.11, Turbo 2.10.12 and Next 16.3.0 in isolated fixtures. These observations motivated the coordinator; they are not stronger guarantees than the tested cases.

| Case | Turbo watch | Dedicated coordinator |
| --- | --- | --- |
| Input selection | `watchUsingTaskInputs` required for task-level filtering | Explicit generator input globs |
| Tracked output feedback | No reruns with the flag; tracked output is not inherently a loop | Output excluded from inputs |
| Rapid saves / edit during generation | Coalesced saves; finished current pass and queued another | Serialized passes and follow-up reconciliation |
| Initial generation failure, then correction | Corrected generation succeeded, but persistent app did not start during 20 seconds and another edit | App starts after successful reconciliation |
| Edit during startup | App briefly started on the older output, 619 ms before the follow-up completed | Reconcile observed edits before starting app |
| Later failure | Existing app remained running and generation recovered | Preview marked stale; retry recovers |

Keep Turbo for prerequisite ordering and application tasks. A dedicated coordinator provides the initial readiness and recovery behavior that plain Turbo watch did not provide in these fixtures. Turbo's continuous dependency rebuilding is broader than this mirror's input scope.

Earlier end-to-end acceptance measured a canonical MCP edit reaching the browser in 752 ms and an isolated EVE tool update in 638 ms. Those timings predate the path-manifest simplification; the two runner fixtures also used different artificial generation delays, so they are not an intrinsic speed comparison.

The shared installation generator also drives [consumer installation validation](VALIDATION.md), with isolated TypeScript checks and packaged CLI parity sentinels.

## Native EVE capability packaging

A standard EVE item needs only its native shadcn JSON. For a ChatJS tool that also distributes the same implementation to standalone workers, declare the native output in `src/tools/<id>/item.ts`. For example, [Deep Research](src/tools/deep-research/item.ts) uses the following option.

```ts
native: {
  layout: "agent",
  dependencies: ["eve", "zod"],
}
```

The agent layout selects the files under `src/agent/` and preserves EVE paths. Use the same authored modules in both outputs. An optional plugin declares `nativeTool` with the source address and tool name. Its app variants can observe EVE hooks and contribute `tool-ui.ts`. Removing that plugin leaves the native worker intact. The tool layout selects explicit filenames and creates EVE tool entries. The package publishes `dist/r/eve/<id>.json` in its dedicated EVE namespace. The standalone registry builder puts the native sibling at `public/r/<id>-eve.json` alongside the app item in a single namespace.

The native view excludes renderers, ChatJS descriptors, UI dependencies and ChatJS setup. Its dependency audit allows no inherited application packages or `@/` application imports. Missing declared files, undeclared package imports, and unsupported execution/accounting combinations fail the build. Adding a native declaration requires extending the standalone installer/compiler test; an item without one remains an application-dependent bundle.

The shared descriptor already carries tool exports, workflow placement, provider slots, dependencies, environment requirements, gateway/storage/sandbox requirements, renderer exports and composer contributions. The packaging contract also includes:

- EVE owns tool execution and approvals.
- `tools[].accounting`: `none` explicitly declares no per-call ChatJS tool charge; `unknown` records an unsettled provider cost; `{ costUsd }` declares a fixed application charge; `receipt` describes capabilities that already return application receipts. An omitted value is not a declaration that an arbitrary native tool is free.
- `native`: the audited standalone source/dependency subset, when supported.
- `channelSupport`: support in the complete ChatJS application. Curated tools currently support web; Slack remains unverified. Portable EVE installation alone does not certify a channel or a live provider.

Deep Research can be installed into ordinary EVE agents. Tavily and Firecrawl are available through EVE’s connection catalog.

Run `bun run test:native` under Node 24 to install the portable payloads through the real EVE CLI in a fresh project and verify their source, types, discovery and compilation.

## Resolved installation and Agent recipes

Dependency planning captures each complete registry payload with a SHA-256 digest. Installation feeds those payloads to the native shadcn installer through temporary local files, including the complete transitive graph. It does not fetch the source addresses again. Changed payloads and missing dependencies fail before installation.

Bun creation writes `chatjs/agent-recipe.json`. Keep the recipe with the generated project. Use the same CLI build to [replay a recipe](../../apps/docs/cli/create.mdx). The version 2 format checks CLI and registry package versions. A local build can share both versions with a published release, so keep the original executable for development recipes.

Replay restores the initial selection, appearance arguments, resolved registry payloads, native UI source, captured EVE worker files, environment template, package manifest and Bun lockfile. The frozen install fails if a dependency is unavailable. Keep secrets out of public source and configuration.

`sync` leaves recipes and authored configuration untouched. Generate a fresh recipe to upgrade. Credentials, provider setup and developer edits stay local. Other package managers support ordinary generation without recipe replay.

## Configuration readiness

`chat-js setup --cwd <app> [--json]` runs the generated application's local capability configuration check using Bun. It reads `.env.local` and prints only missing variable names/descriptions. It does not contact providers, provision resources, or certify credentials. Installation, configuration presence, connection checks, and live verification are separate fields. Re-run after setting values; `bun check-env` validates the whole application and `bun run setup` performs the existing database/runtime setup.

Generated tool requirements also gate runtime availability. Missing tool, storage, gateway, or sandbox credentials disable the affected tool and its dependents; an explicit selection reports the missing configuration. Credentials being present does not mean the service has accepted them.

## Native memory

Memory providers come from EVE’s catalog and use their native storage, identity scopes, and retention behavior. ChatJS does not implement a memory provider. Deleting conversation-derived memory is conditional on support in the selected native EVE provider; it is not an application-wide guarantee or a reason to add a custom provider.
