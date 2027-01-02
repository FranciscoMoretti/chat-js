# chat-js

## 1.0.0-beta.23

Pair with `@chat-js/registry@0.2.0-beta.31`. Use `create --from-agent` with Bun to copy supported EVE source into a new project. Use `--connect-agent` for an independently deployed worker with the matching application integration. Connected Board omits the local agent.

In web starters, move worker defaults from `agent.config.ts` to `agent/options.ts` and web model choices to `lib/model-policy.ts`. For Chat selections, move `agent.modelIds` to `app.modelIds` with `kind: "chat"`. Keep the original CLI for replaying earlier recipes. Compare a fresh starter before migrating an existing project.

Web projects record their hosting target without requiring a Bun recipe. The CLI resolves storage against the installed adapter. The npm UI SDK starter now satisfies the React types peer requirement.

## 1.0.0-beta.22

Pair with `@chat-js/registry@0.2.0-beta.30`. Chat and Board now use distinct icons in the sidebar, browser and desktop companion. Both `create --electron` and `add --electron` copy the selected app’s icon. The project name still determines the app name. Existing projects keep their branding.

Chat retains failed messages for retry, lets you edit a message after stopping a reply and accepts Markdown and other workspace files. Upgrade the Chat starter and Attachment Uploads together so the app can validate and stage the new file types.

## 1.0.0-beta.21

Pair with `@chat-js/registry@0.2.0-beta.29`. Add the optional Multi-Agent plugin to local and self-hosted Board projects. Workspace owners can create named agents with model choices and instructions, open private conversations in the sidebar, mention agents in shared channels and assign tasks. Eve and Board coordinate task claims and execution. Existing projects should compare against a fresh Board starter, update their app and worker together and run `bun run db:migrate` before installing.

## 1.0.0-beta.20

Pair with `@chat-js/registry@0.2.0-beta.28`. New projects set `ai.workflows.chatImageCompatible` to GPT-6 Luna or GPT-5.4 mini for custom workflows, depending on the gateway. Built-in chat keeps your selected model for attachments. LiteLLM defaults to GPT-5.4 mini for chat. Existing projects keep their model choices. Check your proxy aliases before changing `agent.config.ts`.

## 1.0.0-beta.19

Pair with `@chat-js/registry@0.2.0-beta.27`. Generate Board with `@vercel/board@0.88.0`, unique workspace handles, **Ask agent**, typing indicators, retryable text sends and Inbox updates for task assignments and unblocked prerequisites.

For existing Boards, compare the generated source with your app, including the worker. Back up Board storage and the application database, then run `bun run db:migrate` before starting the updated app. The migration adds `BoardHandle` and preserves existing message authors. Deploy the app and worker together. In personal workspaces, a removed member’s pending answers stay unpublished even if that person rejoins.

## 1.0.0-beta.18

Pair with `@chat-js/registry@0.2.0-beta.26`. Set a public registry name with `registry init studio --name "Studio AI"` or edit `registry.json`. Use an explicit item ID when the name contains spaces, uppercase letters or punctuation.

Generate plugins with named app slots. Upgrade the starter and plugin source together. Move tables to `database/tables.ts`, replace `db` imports with `getDb` calls and check the plugin against the target app. Existing apps need source changes before sync.

Create Board with private workspaces and verified-email invitations. Use `--restrict-access` in Chat and Board to limit sign-in by verified email or domain.

Delegate explicit native tool installs to EVE and capture their source in version 2 Bun recipes. Replay a version 1 recipe with the original CLI build. Create a new project to adopt current EVE defaults.

## 1.0.0-beta.17

Use registry `0.2.0-beta.25` with plugin contract v4. New starters record their app ID in `package.json` under `chatjs.app`. Update plugin descriptors, file paths and entry exports together when migrating an existing project.

Create and the interactive CLI remember each gateway's model, picker list and compaction model while you edit. Only active settings reach the installed project. Switching apps or backends preserves compatible storage settings. Web starters with a picker read `webModels` from `integrations/models.ts`. Model IDs cannot contain spaces or control characters.

## 1.0.0-beta.16

Generate Board with a searchable workspace, threaded Activity, Inbox, tasks and an optional Electron companion. Chat, Board and standalone projects use a single root EVE worker. Install and remove features through documented plugin slots and APIs. Uses registry `0.2.0-beta.24`.

## 1.0.0-beta.15

Create a shared Board workspace with members, channels, tasks and a thread-aware EVE agent. Choose optional plugins, desktop support and repository integrations. Board, Chat and third-party plugins use the same public app selection and slot contracts. Uses registry `0.2.0-beta.23`.

Generated Board projects use the root EVE entry at `agent/agent.ts`, `/api/workspace/board` and `BOARD_*` settings. Start from a new scaffold and follow the Board operations guide before moving existing data.

## 1.0.0-beta.14

Share the Chat application with Create and install report publication for the selected starter. Include Board skill files in local scaffolds. Uses registry `0.2.0-beta.22`.

## 1.0.0-beta.13

Install Create exports for Chat, Board and standalone EVE agents with shared hosting settings, channel selections and agent presets. Uses registry `0.2.0-beta.21`.

Add `chat-js sponsors` to show the people and companies supporting ChatJS.

## 1.0.0-beta.12

Create a self-hosted Factory Board with a Postgres backend, account-based access, a standalone Eve worker, and optional direct GitHub and Slack connections. Uses registry `0.2.0-beta.20`.

## 1.0.0-beta.11

Create Board as a first-class app with a pinned Factory worker, optional Search, and a replayable install recipe. Uses registry `0.2.0-beta.19`.

## 1.0.0-beta.10

Scaffold Factory Board from ChatJS Create with registry `0.2.0-beta.18`. Generated apps use the selected icon library across ChatJS controls.

## 1.0.0-beta.9

Create apps with UI SDK (Beta) using `--base ui-sdk` and registry `0.2.0-beta.17`.

## 1.0.0-beta.8

New apps use Next.js 16.5.0 and registry `0.2.0-beta.16`. Generated pnpm projects set `minimumReleaseAge: 0` in the app and Electron workspaces so dependencies are eligible for installation as soon as they are published.

## 1.0.0-beta.7

Install public external ChatJS tools and plugins from Create app presets. Generated apps use the tested tRPC versions so fresh installs pass scaffold lint.

## 1.0.0-beta.6

Generate apps with explicit renderer placement for tool results and pair with registry `0.2.0-beta.15`.

## 1.0.0-beta.5

Pair with registry `0.2.0-beta.14`. Newly created EVE edit and regeneration branches stay connected through the first turn, so the correct version appears without refreshing. Apps using Vercel Blob resolve private upload credentials for each request.

## 1.0.0-beta.4

Generate apps with official `eve@1.6.0` and pair with registry `0.2.0-beta.13`. New edit and regeneration branches import private attachments and completed tools through EVE history. Start fresh sessions when switching from the fork.

## 1.0.0-beta.3

Scaffold apps that can show preliminary tool results, install Image Gallery, and let registry tools contribute an option to the composer menu. Generated Vercel apps build their EVE worker once. Pair with registry `0.2.0-beta.12`.

Create installs the single-model picker by default. Choose No picker to omit the picker or Parallel Responses to compare replies, retry unfinished comparisons, and continue from a chosen branch.

## 1.0.0-beta.2

Generate apps with standalone Electron import paths and portable Vercel deployment settings. Pair with registry `0.2.0-beta.11` for the Deep Research report download and project deletion fixes.

## 1.0.0-beta.1

Format the retained database schema record when removing plugins, so generated apps pass lint after a Feedback plugin install and removal.

## 1.0.0-beta.0

Create an app from the same catalog as the web builder. Configure plugins and storage interactively or with flags. Add registry items and remove installed plugins from the terminal menus. New apps use registry `0.2.0-beta.10`. Select `streamdown-math` or `streamdown-mermaid` for optional math and diagram rendering.

## 1.0.0-alpha.8

Generate apps that use branch IDs for ChatJS branches and connect plugins through file-based entry points. Install plugins from registry `0.2.0-beta.9`.

## 1.0.0-alpha.7

Use registry `0.2.0-beta.8` for Deep Research installation and workspace report publication.

## 1.0.0-alpha.6

Copy the shared gateway runtime and types as editable app source. Pair with registry `0.2.0-beta.7`.

## 1.0.0-alpha.5

Generate apps with the published eve 1.1 fork and the matching AI SDK and gateway registry versions.

## 1.0.0-alpha.4

Pin new applications to registry `0.2.0-beta.5` and `@chat-js/gateways@0.2.1`, fixing fresh installations that failed typechecking because the old published contract required `anonymousModels`. Publish under `alpha`, preserving `latest`.

## 1.0.0-alpha.3

- Generate native EVE agents from builder selections, including registry tools, connections, channels, extensions, memory, observability, and registry-installed skills.
- Use EVE's native sandbox, approval, session, and channel behavior. Keep application authentication, resource authorization, storage, and optional presentation plugins in ChatJS.
- Replace custom search wrappers and document execution infrastructure with native EVE capabilities and workspace file attachments.
- Pin new apps to registry `0.2.0-beta.4` and remove the redundant sandbox package dependency. Verify standalone scaffolds across Bun, npm, pnpm, and Yarn, with and without Electron.
- Publish under `alpha`. The `latest` tag remains at `1.0.0-alpha.2`. Existing generated apps require a source migration or a fresh scaffold.

## 1.0.0-alpha.2

Publish the CLI with public versions of its internal gateway and sandbox dependencies so `npx chat-js` can install it outside the monorepo.

## 1.0.0-alpha.1

Pin new apps to registry `0.2.0-beta.3`, whose gateway items install `chatjs/providers/gateway.ts`. `1.0.0-alpha.0` fetched `0.2.0-beta.2` and rejected every gateway because those items still install `lib/ai/gateway.ts`.

## 1.0.0-alpha.0

Start the 1.0 alpha series under the transferred `chat-js` package name, based on the current main branch. Install with `npx chat-js@alpha create my-app`. APIs and generated source remain subject to substantial changes before the stable 1.0 release.

## 0.9.0-beta.2

### Beta Changes

- Exclude maintainer-only visual fixture stylesheets from generated apps.
- Pin new apps to registry `0.2.0-beta.2` and include its model-settings layout fix in the scaffold.
- Keep long mobile model descriptions wrapped so the enable switches remain visible and usable with both Base UI and Radix.
- Publish under `beta`; stable `latest` remains unchanged.

## 0.9.0-beta.1

### Beta Changes

- Generate fresh Base UI or Radix apps using native shadcn presets and options. Adapt application composition to native Radix components during scaffolding, select the matching registry namespace, and validate UI compatibility before later installs or sync. No runtime compatibility layer or automatic migration of existing applications is added.
- Pin new apps to registry `0.2.0-beta.1`, including its Base and Radix sources. Keep native shadcn argument semantics and application-owned customizations intact. Handle the native library-switch confirmation for fresh scaffolds and omit maintainer-only visual fixtures from generated apps.
- Require an uploads-compatible persistent sandbox when selecting attachments or changing providers in an app with uploads. Validate capabilities before installation writes; preserve existing apps when the selection is incompatible.
- Retain TypeScript as a runtime dependency for source generation. Publish this prerelease under `beta`; stable `latest` remains unchanged.

## 0.9.0-beta.0

### Beta Changes

- Create apps from native shadcn presets and options through the explicit `--` argument boundary. Initialize and reinstall Base UI components before installing ChatJS features, preserve native configuration during later additions and sync, and keep application helpers outside shadcn-owned utilities.

  Ship the Base UI registry as an opt-in prerelease pinned to 0.2.0-beta.0. Base-dependent plugins and document tools declare version-2 descriptors, while the CLI validates host compatibility before writes and continues reading legacy version-1 descriptors. Existing Radix applications must retain their previous registry source until their primitives and callers are migrated together.

  Publish the shared gateway and sandbox contracts first, then the registry beta, then the matching CLI beta. Publish both prereleases with the beta tag; stable latest remains unchanged. Descriptor contractVersion 2 identifies the Base UI host contract independently of npm versioning.

- Build standard registry JSON from tested TypeScript sources using shadcn. Use shadcn for gateway/tool installation and generate typed registrations from local tool descriptors. Add `chat-js sync` and separate custom registration modules.

  The standard registry publishes `dist/r/`; historical v0 npm artifacts keep their legacy format. Publish the registry beta and gateway contracts before the CLI beta. Remove `--registry`, `--no-install`, `--package-manager`, and `paths.tools` in favor of standard namespaces, immediate installation, package-manager detection, and explicit registry targets. Known legacy built-in registrations migrate on sync.

### Minor Changes

- Upgrade ChatJS and generated applications to AI SDK 7 and provider v4. Thread now requires ai >=7.0.93 and @ai-sdk/react >=4.0.96 within their current majors, with Node >=22. Preserve canonical assistant identity, restored tool ownership, and errors across reconnects.

- Install Daytona as a non-Vercel code-execution provider, sharing Python and JavaScript output handling and the typed executor used by saved documents. Track durable allocations, terminate cancelled runs, confirm deletion before releasing ownership, and retain uncertain allocations for reconciliation.

  Validate execution capability declarations before installing new providers and preserve replacement of older installed descriptors. Live Daytona acceptance still requires provider credentials and native lifecycle validation.

- Separate optional sandbox infrastructure from code-execution tools. Add a shared provider and lifecycle contract with Vercel and Daytona implementations, selected through `--sandbox-provider`. Install the generic `code-execution` tool instead of the former `vercel-code-execution` or `daytona-code-execution` items. Saved-code execution reuses the generic executor and requires an explicit sandbox selection when none is installed.

  This release targets newly scaffolded apps. Upgrading apps generated by previous releases is unsupported; no compatibility aliases or migration shims are included.

- Make generated Postgres setup independent of the database host. Support a separate schema connection and runtime pooling options, run explicit migrations without Vercel environment flags, and expose Neon branching through opt-in commands.

  Guide Postgres setup by host and add an explicit, read-only `db:connect` check.

- Validate standard Redis connection URLs, document provider setup, and add a redis:connect capability check for generated apps.

- Select AI gateways during ChatJS creation through shadcn-format registry items, including external registry URLs. Install only the selected adapter source and its declared dependencies. Keep shared contracts and runtime utilities in @chat-js/gateways, and validate configuration against the installed adapter.

- Extract Tavily and Firecrawl search into selectable registry tools shared by chat and deep research. Add the webSearch factory slot, selected credential requirements, and the --search-tool create option.

- Distribute Vercel code execution as a source registry item. Let code-execution and search selections export standard AI SDK tools with their own schemas and optional renderers. Install only the selected implementations in new apps and pass request services through AI SDK tool context.

- Select image generation from built-in or external registry items. Fresh apps install only the selected image tool and renderer, with request services supplied through AI SDK context.

- Select URL retrieval tools during creation using the retrieveUrl slot. Install only the selected provider and derive its credential requirements from registry metadata.

- Install video generation as a selectable registry tool with optional renderer, provider credentials, and request context. Omit the built-in implementation from unselected apps.

- Install storage adapters through shadcn registry items. Support external storage items during app creation, generate typed provider options, and validate declared environment requirements without requiring a built-in Files SDK provider name.

### Patch Changes

- Add an optional persistent filesystem capability to the shared sandbox provider contract and its Vercel registry implementation. Use app-owned EVE resource lifecycle handling when the installed provider supports persistent files. No-provider and execution-only installations explicitly disable EVE filesystem access without resolving sandbox credentials. Cleanup resolves providers only for outstanding owned resources. Requires a fresh world and current database schema. Release the shared package before distributing consumers of its new persistent export.

- Use the upstream MCP SSE OAuth refresh fix and Files SDK private Blob signing in generated applications. Remove the MCP patch archive, align AI SDK type versions, and retain the existing storage provider selection.

## 0.8.0

### Minor Changes

- [#269](https://github.com/FranciscoMoretti/chat-js/pull/269) [`8210f85`](https://github.com/FranciscoMoretti/chat-js/commit/8210f85e79827e424772a7a02627d6a587f90461) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Ship Instant Navigations in the scaffolded chat app. New apps use Next.js 16.3 with Cache Components and Partial Prefetching enabled, so route shells stream instead of blocking on cookies/session.

## 0.7.0

### Minor Changes

- [#201](https://github.com/FranciscoMoretti/chat-js/pull/201) [`dbd6cb0`](https://github.com/FranciscoMoretti/chat-js/commit/dbd6cb0cfa8ed5ae497fa500e1f45a869974f235) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Add LiteLLM gateway scaffolding support, including generated config defaults, environment checklist coverage for `LITELLM_BASE_URL`, and optional `LITELLM_API_KEY` documentation for authenticated proxies.

## 0.6.5

### Patch Changes

- [#198](https://github.com/FranciscoMoretti/chat-js/pull/198) [`e85a88f`](https://github.com/FranciscoMoretti/chat-js/commit/e85a88fe062a95f28a6c68898e49a64b001da3cb) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Fix scaffold config validation, registry-tool install issues, and pnpm native build approvals across package managers and gateway/tool combinations.

## 0.6.4

### Patch Changes

- [#186](https://github.com/FranciscoMoretti/chat-js/pull/186) [`f705f77`](https://github.com/FranciscoMoretti/chat-js/commit/f705f778bb6292b90d52dd49f018c45baa7169ae) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Revamp navigation

- [#195](https://github.com/FranciscoMoretti/chat-js/pull/195) [`16654a2`](https://github.com/FranciscoMoretti/chat-js/commit/16654a293e0380a0d5a9457962c9556ebf4b989a) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Revamped navigation to handle multi route streaming and transitions

## 0.6.3

### Patch Changes

- [#180](https://github.com/FranciscoMoretti/chat-js/pull/180) [`eee3cdc`](https://github.com/FranciscoMoretti/chat-js/commit/eee3cdcf32c89129d895774cfed420914c058214) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Unify package releases around Changesets by removing the dedicated registry deploy workflow and switching the CLI's default registry source to the published `@chat-js/registry` package on npm.

## 0.6.2

### Patch Changes

- Test patch release generation across all releasable packages.

## 0.6.1

### Patch Changes

- [#165](https://github.com/FranciscoMoretti/chat-js/pull/165) [`357def8`](https://github.com/FranciscoMoretti/chat-js/commit/357def8f78b27310182fcfd2f884d0c864179c85) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - support for all package managers

## 0.6.0

### Minor Changes

- [#136](https://github.com/FranciscoMoretti/chat-js/pull/136) [`a825e73`](https://github.com/FranciscoMoretti/chat-js/commit/a825e73e79888634d1b8c890118fe8554f92a9fb) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Electron desktop app scaffolding is available from the `create` command via `Include an Electron desktop app?`. Accepted projects get a pre-configured `electron/` subfolder with the main process, preload script (context isolation), system tray, deep-link OAuth flow, auto-updater (GitHub Releases), and Electron Forge config for macOS, Windows, and Linux targets.

## 0.4.0

### Minor Changes

- Add Electron desktop app scaffolding. The `create` command now prompts `Include an Electron desktop app?` and, when accepted, copies a pre-configured `electron/` subfolder into the new project. The folder includes the main process, preload script (context isolation), system tray, deep-link OAuth flow, auto-updater (GitHub Releases), and Electron Forge config for macOS, Windows, and Linux targets.
- [#107](https://github.com/FranciscoMoretti/chat-js/pull/107) [`bd8bd35`](https://github.com/FranciscoMoretti/chat-js/commit/bd8bd351ea4775bd505cb1d45090a8c12df76d7f) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Parallel responses (Use multiple models)

## 0.3.0

### Minor Changes

- [#94](https://github.com/FranciscoMoretti/chat-js/pull/94) [`2a8a7cc`](https://github.com/FranciscoMoretti/chat-js/commit/2a8a7cc2b0649bd73e41999dbf0528a21e8065be) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - ## Config defaults & `defineConfig` helper

  ### New features
  - **`defineConfig()` helper** — new type-safe wrapper for `chat.config.ts`. The gateway type is inferred from `ai.gateway`, so autocomplete and type errors are scoped to the model IDs available in the chosen gateway. Replace `satisfies ConfigInput` with `defineConfig({...})`.
  - **Gateway-specific defaults** — all AI config fields (models, tools, workflows) are now optional. Omitted fields are automatically filled from per-gateway defaults at runtime via `applyDefaults()`. Only `ai.gateway` is required.
  - **`chatjs config` CLI command** — new command that prints the fully-resolved configuration for the current project, applying all defaults. Useful for debugging and verifying your setup.
  - **Separate defaults per gateway** — `vercel`, `openrouter`, `openai`, and `openai-compatible` each have their own typed defaults (`ModelDefaultsFor<G>`), ensuring model IDs are validated against the correct gateway's model registry.
  - **Stricter image/video tool schemas** — `tools.image` and `tools.video` now use a discriminated union: `enabled: true` requires a `default` model, while `enabled: false` makes it optional.

  ### Breaking changes

  None — existing configs using `satisfies ConfigInput` continue to work. Migrating to `defineConfig()` is recommended for better DX but not required.

## 0.2.1

### Patch Changes

- [#100](https://github.com/FranciscoMoretti/chat-js/pull/100) [`a665893`](https://github.com/FranciscoMoretti/chat-js/commit/a665893048abdcded8be5040a243cfcd1b9bd0eb) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - - Improve AI title generation prompt for cleaner, more concise titles
  - Switch title and followup suggestion workflows to `google/gemini-2.5-flash-lite`
  - Refactor followup suggestions to use recent messages for better context
  - Fix streamdown source path in globals.css for wildcard imports
  - Rename internal references from `chat.js` to `chat-js` for consistency
  - Simplify template sync process

## 0.2.0

### Minor Changes

- [#94](https://github.com/FranciscoMoretti/chat-js/pull/94) [`2a8a7cc`](https://github.com/FranciscoMoretti/chat-js/commit/2a8a7cc2b0649bd73e41999dbf0528a21e8065be) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Video generation and new config
