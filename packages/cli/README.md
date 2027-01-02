# chat-js

CLI for building AI apps with ChatJS.

## Usage

```bash
npx chat-js@beta
```

Or with the command alias:

```bash
npx chat-js@beta create
```

After install, the binary is:

- `chat-js`

### Agent presets and project templates

```sh
chat-js create my-chat --app chat --agent-preset general --yes
chat-js create my-agent --app none --agent-preset research --yes
chat-js create my-board --app board --agent-preset coding --yes
chat-js create my-factory --project-template factory --yes
```

All three starters accept `general`, `coding` and `research`. Presets expand into editable EVE items. You can add items with `--eve-item` and change them in the interactive Agent menu. The generated recipe records the resulting choices. Coding uses the agent sandbox without granting repository access. The Factory project template adds Board and its thread-scoped repository integration. Configure provider credentials locally.

Use `chat-js create my-web --app chat --connect-agent --yes` to deploy the web server and worker from the same Chat project separately. Keep their Chat integration, gateway and plugins in sync. Follow `HOSTING.md` to configure the worker origin and signed callbacks.

Use `chat-js create team-board --app board --connect-agent --yes` to connect Board to a trusted Chat or standalone EVE worker with the [Board threads channel](https://www.chatjs.dev/docs/plugins/board-threads). This project omits the local worker and workflow setup. For named agents and task execution, create Board without `--connect-agent`.

With Bun, use `chat-js create my-chat --from-agent ./my-agent --app chat --yes` to assemble a fresh project from a standalone agent. You can also supply a Bun-generated Chat or Board project that includes its worker and `chatjs/agent-recipe.json`. The CLI verifies the original app bindings before leaving them behind. Keep your agent modules under `agent/` and use a literal model in `agentOptions` or an inline `defineAgent` call. Reuse the resulting project as a source to change apps again. Each destination has its own authentication, configuration and running worker. Keep the original source for recipe replay.

Choose the existing app's gateway interactively, or pass a built-in name, external registry item URL, or local JSON path:

```sh
chat-js create my-chat --gateway vercel
chat-js create my-chat --gateway https://example.com/r/acme-gateway.json
chat-js create my-chat --gateway ./acme-gateway.json
```

The CLI installs only that item's adapter files and declared dependencies. Generated apps include the shared gateway contracts and utilities in `chatjs/core/gateway/`. Third-party items declare their own ID, defaults, capabilities, and credentials; the CLI has no fixed gateway enum. See [gateway authoring](https://github.com/FranciscoMoretti/chat-js/blob/main/packages/registry/src/gateways/README.md) for the version 1 contract.

Run `bun --filter chat-js test:gateways` from the repository root to verify independent installs of all built-ins and an external registry gateway.

After publication, run `bun --filter chat-js test:published` to create an app using the public npm CLI and registry, then check its types, lint, dependency versions, and native sandbox imports without local tarball overrides.

## Sponsors

<!-- sponsor-credits:start -->
<p>
<a href="https://haydenbleasel.com/"><img src="https://github.com/haydenbleasel.png?size=48" width="24" height="24" alt=""> Hayden Bleasel</a>
</p>
<!-- sponsor-credits:end -->

Support open-source ChatJS development and infrastructure. [Sponsor ChatJS](https://www.chatjs.dev/sponsors)

## Installation and migration

Install the ChatJS 1.0 beta with the `chat-js` package. Apps are usable, but APIs and generated source may change substantially before 1.0. Use `npx chat-js@beta` for the examples below. This CLI supports Base UI, Radix UI, and UI SDK (Beta).

Pass native shadcn visual options after `--`:

```sh
chat-js create my-chat --yes --gateway openrouter --attachments --sandbox-provider vercel --storage-provider s3 --storage-config '{"bucket":"uploads"}' -- --preset b27I2r8C --base base --no-rtl --pointer
```

ChatJS invokes native `init` before selected registry source is installed and reinstalls the scaffold's native primitives to match the preset. Native spelling, ordering, values, and errors are preserved; ChatJS has no theme schema or preset decoder. Without native arguments, creation retains the maintained Base UI/Rhea scaffold. Pass `--base radix` for Radix UI, `--base ui-sdk` for UI SDK (Beta), or `--base base` for Base UI. Directory, template, monorepo, and initialization lifecycle flags belong to ChatJS and cannot be forwarded; `--from-git` never applies native initialization arguments.

Uploads require durable storage. EVE owns the agent sandbox and its session lifecycle. Select the native execution environment with `--sandbox-provider default`, `vercel`, `docker`, or `just-bash`; the CLI installs `agent/sandbox.ts`. Automatic uses EVE's runtime defaults. Python and JavaScript code execution require Vercel Sandbox or Docker; just-bash supports shell and file operations without native processes. Configure deployment credentials as described in EVE's sandbox documentation.

For a fresh Radix app with a native preset:

```sh
chat-js create my-chat --yes -- --preset b27I2r8C --base radix
```

The reference app remains Base UI. Fresh generation adapts application composition to the selected library and installs the native shadcn component source for that library.

For an existing app, use shadcn directly to change only theme or font without replacing component implementations:

```sh
bunx shadcn@4.24.0 apply <preset> --only theme
bunx shadcn@4.24.0 apply <preset> --only font
```

To change component shape or icon library as well, native shadcn must regenerate the installed primitives. Commit your app first, inspect native `add --diff` output for components you customized, then apply your chosen preset with native `init --preset <preset> --base <existing-base> --force --reinstall`, substituting the app's existing `base` or `radix` library. This replaces native component source. Keep application behavior in compositions outside `components/ui` so later native updates stay small.

Existing ChatJS applications need a source migration; upgrading the CLI does not rewrite an app's conversation or composer. Use the current scaffold as the reference:

| Previous composition | Current source |
| --- | --- |
| Message/conversation wrappers | `components/ui/message`, `bubble`, `message-scroller`, `attachment` |
| Prompt-input facade | `components/composer/prompt-form` with native InputGroup; preserve the app's editor and submission handlers |
| Tool/reasoning wrappers | Native Trace with `components/part/tool-activity`, `tool-data`, and `message-reasoning` |
| Code-block facade | Native CodeBlock plus `components/code-snippet`, `hooks/use-highlighted-code`, and `lib/highlighter` |
| Sandbox facade | `components/sandbox`, composing native Trace, Tabs and CodeBlock |

Migrate callers together with primitives. Base UI menu actions use `onClick` and custom triggers use `render`; Radix uses `onSelect` and `asChild`. Passing Radix `onSelect` to a Base UI menu may compile without running the action. Use each library's native composition and ordinary links styled with `buttonVariants` for navigation. Preserve EVE message IDs, scroll anchoring, draft/IME behavior, approval dispatch before specialized renderers, and document revision actions. Verify these flows in your app before removing the old wrappers. Markdown still uses Streamdown; tool-specific renderers remain installed source.

For an existing Board, back up the application database and Board storage together. Compare your app with a fresh Board starter, including the worker and migrations. Apply the workspace handle migration with `bun run db:migrate` before starting the new version. Follow the [Board upgrade guide](https://www.chatjs.dev/docs/deployment/board#upgrade-and-isolate-workspaces).

This CLI pins new apps to `@chat-js/registry@0.2.0-beta.31`. Matching registry builds provide the root Base UI namespace plus `/base/{name}.json`, `/radix/{name}.json`, and `/ui-sdk/{name}.json`. Create selects the namespace for the app’s base. Subsequent `add` and `sync` use that namespace and verify compatibility with the app’s native style.

When publishing a registry, use `chat-js registry init studio --name "Studio AI"` to keep the public name separate from file paths. In the registry, use `chat-js registry add gateway studio` for the item ID. New plugins use named components in `chat.slots.tsx`, `board.slots.tsx` or `layout.slots.tsx`. Upgrade the app mounts and plugin source together before running `chat-js sync`.

Plugins require descriptor contract version 4. UI-specific plugins and version 2 tools declare a matching `uiBase: "base"` or `uiBase: "radix"`. A mismatch stops installation. For an earlier plugin, install its current registry source or update its descriptor and entry modules together. Existing applications are not automatically migrated between libraries: changing `components.json` or a registry URL alone is insufficient. Keep the compatible registry namespace until migrating primitives and callers together. The release workflow publishes the registry and CLI under `beta` and promotes the CLI to `latest` after verifying the published pair on `main`.

Run `bun --cwd packages/cli test:native-create` to generate a real standalone preset app with uploads, OpenRouter, S3 and Vercel Sandbox, verify native preset resolution and add/sync preservation, then typecheck the result. Set `CHATJS_KEEP_NATIVE_FIXTURE=1` to retain the generated app and logs. This check needs network access but no gateway or storage credentials.

The CLI uses unmodified shadcn 4.24.0 for registry resolution and installation. New apps use the invoking package manager, with Bun as the fallback. Existing apps use their standard package metadata and lockfiles. Dependencies install immediately. `--no-install`, `--package-manager`, and `--registry` are removed. Configure registry namespaces in `components.json` instead:

```json
{ "registries": { "@acme": "https://example.com/r/{name}.json" } }
```

```sh
chat-js add --plugin projects
chat-js remove --plugin projects --dry-run
chat-js add @acme/my-tool --yes
chat-js add deep-research --overwrite
chat-js sync
```

### Manual connection when automatic registration conflicts

Normal `add` maintains generated registrations in `chatjs/generated`; app-owned integration files consume those registrations and remain editable. If a legacy layout, edited index, or conflicting provider prevents automatic connection, export the source instead:

```sh
chat-js add projects --files-only
chat-js add @acme/my-tool --files-only
```

`--files-only` writes a unique bundle in the operating system's temporary directory and prints its path. It does not install packages, change application files, write receipts, or register plugins. The bundle includes dependency source, a `manifest.json` mapping files to intended destinations and integration metadata, full upstream registry items, and a manual connection guide. Conflicting items remain separate so both implementations can be reviewed. Omit `--replace`, `--overwrite`, and `--storage-config` in this mode.

This is raw registry source, not a shadcn-transformed installation: review aliases, package dependencies, styling and library adaptations before copying selected files. Keep existing `components/ui` primitives when they already meet the dependency. Connect behavior and components in app-owned composition. Review native routes, EVE hooks and database schemas separately because their placement can activate behavior. Keep descriptors out of auto-discovered `chatjs/plugins/` and `chatjs/tools/` directories unless enrolling the item in `sync`; do not copy the bundle wholesale into your app. Manual copies are app-owned and are not enrolled in `status` or `remove`. Move the bundle to a durable location if you need to retain it beyond temporary-directory cleanup.

After resolving the conflict, managed installation remains available by rerunning the original selection without `--files-only`. Existing source protections still apply.

Tools install under `chatjs/tools`; `paths.tools` is no longer configuration. Generated server/client indexes in `chatjs/generated/` supply static inputs to app-owned `integrations/tools/execution.ts` and `integrations/tools/ui.ts`. Tool source remains yours to edit. Each tool registration can include `composer: { icon, name, shortName }` in its `chatjs.json` descriptor, where `icon` names a Lucide React icon export (including aliases). Sync validates it against the bundled Lucide catalog and rejects unknown names before changing generated files. Installed tools without optional display metadata use their tool name and a generic icon. Sync generates `chatjs/generated/composer-tools.ts` from installed descriptors; the menu and active-tool pill share this metadata independently of application-owned menu ordering. Removing a tool and syncing removes its metadata. A restored selection for an absent tool stays clearable and blocks sending until cleared or replaced. Missing descriptors and manually edited generated indexes cause an actionable error.

`create --from-git` preserves the cloned repository's configuration, dependencies, and installed source. It does not contact the registry or apply plugin-selection flags. Follow the cloned repository's setup instructions; use `chat-js add` for subsequent tool installations. Fresh scaffolds assemble the selected plugins. Direct shadcn installations require `chat-js sync` afterward.

Older apps using `features/` descriptors or generated/custom registrations under `chatjs/tools/` must migrate before running `add` or `sync`. The CLI detects this layout and stops before writing. Use the current template to move implementation/descriptors into `chatjs/plugins/<id>`, generated registrations into `chatjs/generated`, and custom registrations into `integrations/tools/execution.ts` and `integrations/tools/ui.ts`. Update imports and adopt the current plugin descriptor and entry files, then remove the old registration files.

## MCP and composer controls

Selecting MCP during app creation installs its tRPC router, connector settings pages, OAuth callback, and agent integration. Skipping MCP leaves those source files and database schemas out of the fresh scaffold. Historical message rendering remains available. The MCP registry item builds from canonical source in `packages/registry/src/plugins/mcp`. The demo contains installed copies. Use `--mcp` or `--no-mcp` to select MCP during creation.

Use `chat-js add mcp` to install MCP later. Installed registrations determine availability. Set `MCP_ENCRYPTION_KEY` whenever MCP is installed, including before any connectors are added. Missing credentials produce an explicit setup error. For a direct shadcn installation, run `chat-js sync` to register its server and UI contributions.

Plugins export React components by slot name. The CLI uses the descriptor ID to group contributions and keeps shell imports separate. App-owned JSX places `SidebarSections`, `ChatActions`, `MessageActions`, settings links, account summaries, and other slots. `ComposerAttachments` and `ComposerExtensions` surround the app-owned tool controls in `composer-controls.ts`. Neither `add` nor `sync` rewrites this JSX or the plugin's component declarations.

Edit installed components directly or contribute normal React wrappers. Keep declarations at module scope, and use ordinary dynamic imports and Suspense for expensive UI. Plugin removal updates the generated list, so slots without contributions render nothing. UI placement does not change authorization.

## File conventions

Start with an installed plugin under `chatjs/plugins/<id>/`. Its `plugin.json` records the files delivered by the registry. Add a local entry file directly beside that descriptor and run `chat-js sync`. The CLI generates ordinary imports. It never executes the module to discover exports.

| File at the plugin root | Contribution |
| --- | --- |
| `<surface>.slots.tsx` | Export components named after slots in `integrations/<surface>/slots.tsx` |
| `layout.slots.tsx` | Export components for the global shell |
| `markdown.ts` | Default-export a Streamdown plugin object matching the declared renderer keys |
| `tool-results.ts` | Default-export an ordered array of presenters for dynamic tool results |
| `router.ts` | Default export of a namespaced tRPC router |
| `conversation/lifecycle.ts` | Default export with conversation lifecycle handlers |
| `cleanup.ts`, `instrumentation.ts` | Default cleanup task or startup function |
| `conversation/turn-models.ts`, `conversation/submit.ts`, `conversation/create.ts` | Exclusive chat model picker, submission or creation behavior |
| `auth/provider.ts`, `auth/form.tsx`, `auth/sign-out.ts`, `auth/signed-out.tsx` | Authentication and signed-out behavior |
| `navigation.ts`, `billing.ts`, `conversation/uploads.ts`, `conversation/model-visibility.ts` | Exclusive behavior for each integration |

For example, adding `chatjs/plugins/notes/router.ts` registers the router in Chat. A nested `lib/router.ts` is a helper. Removing the local entry and syncing removes its binding. Removing a file listed by the registry makes the installation incomplete. Local additions stay untracked and protected during removal. Keep permanent app customization outside the plugin directory.

Each starter selects its supported entry points. Board exposes a typed `ThreadSearch` slot through `integrations/board/slots.tsx`. Database retention still requires `databaseSchemas`, and `auth/session-profile.ts` requires an explicit `sessionAuthenticator`. Next.js routes and native EVE files follow their own conventions. Run `chat-js status --files` to see paths for the selected starter.

For an installed single tool named `paint`, add `renderer.tsx` exporting `PaintRenderer` or `availability.ts` exporting `paintAvailability`. A local `composer.json` supplies `name`, `shortName` and a Lucide `icon`. Run `chat-js sync` after changes. Existing descriptor export names take precedence. Bundles with multiple tools require explicit renderer and composer mappings.

## Removing plugins

```sh
chat-js remove projects sharing --dry-run
chat-js remove projects sharing
chat-js remove projects --backup
```

Removal plans the complete change before writing: plugin source, Next/EVE adapters, and generated registrations. Required plugins and dangling static imports from app-owned source block removal. Modified or untracked source requires `--backup`, which retains removed files as `.bak` files at their original relative paths under `chatjs/removed-plugins/<run-id>/`. The command prints this path. `--yes` skips the prompt but never bypasses source protection. Reinstall using `chat-js add`, then restore selected customizations from the backup.

Database schema files and their plugin-local dependencies stay at their original paths. `chatjs/retained-plugin-schemas.json` keeps them in Drizzle's schema inputs after runtime registration is removed. Removing plugin code does not delete database data or generate a destructive migration. Review any later schema retirement separately. Shared UI primitives, package dependencies, environment values, and migration history are retained.

Source installed directly through shadcn has no ChatJS source receipt, so removal requires `--backup`. Import checks cover relative and `@/` static imports, re-exports and literal dynamic imports. Review integrations using computed imports or other custom aliases yourself.
