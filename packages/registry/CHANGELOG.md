# @chat-js/registry

## 0.2.0

### Minor Changes

- [#906](https://github.com/FranciscoMoretti/chat-js/pull/906) [`95bfbcb`](https://github.com/FranciscoMoretti/chat-js/commit/95bfbcb3ef01c7d03a0b79a545e9fb425c4ed7c6) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Extract Desktop into an optional registry plugin with authentication, navigation, and session synchronization contributions. Install the web integration and Electron companion together through create or add desktop, keep web-only apps free of desktop code and dependencies, and generate the companion's runtime configuration during prebuild.

- [#1048](https://github.com/FranciscoMoretti/chat-js/pull/1048) [`b52c6fd`](https://github.com/FranciscoMoretti/chat-js/commit/b52c6fd72e2124cec2cd198d58ed754d0a003604) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Package parallel responses as an optional chat plugin. Select `parallel-responses` to compare replies, retry unfinished comparisons, and continue from a chosen branch. Existing comparisons use the same table and operation IDs.

  Create selects the single-model `model-picker` plugin by default. Choose No picker to omit the selector UI or Parallel Responses to install the comparison picker.

- [#984](https://github.com/FranciscoMoretti/chat-js/pull/984) [`df3143e`](https://github.com/FranciscoMoretti/chat-js/commit/df3143ea68e6361469d5166e6be60de932c8b74f) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Add independently installable Streamdown math and Mermaid plugins. New starters include streaming Markdown and code highlighting in core. Select `streamdown-math` for typeset equations or `streamdown-mermaid` for rendered diagrams.

### Patch Changes

- [#1106](https://github.com/FranciscoMoretti/chat-js/pull/1106) [`45150fb`](https://github.com/FranciscoMoretti/chat-js/commit/45150fb00a6b7457ae3f14041cddfb29bcecfd35) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Require the connector owner's account when completing or cancelling MCP authorization. Each attempt expires after ten minutes and can be used once. Desktop users should sign in to the same account in the system browser.

- [#1105](https://github.com/FranciscoMoretti/chat-js/pull/1105) [`839a630`](https://github.com/FranciscoMoretti/chat-js/commit/839a630d17d63c7549e8505bc7238bcf0c8c0384) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Only connector owners can start authorization or disconnect their MCP sessions. Shared connectors remain available for use.

## 0.2.0-beta.31

Pair with `chat-js@1.0.0-beta.23`. Gateway contract v2 replaces `roles.fast` with `roles.light`. Update custom gateways and consumers together. Move feature model overrides into their owning tools or plugins. Follow-up Suggestions runs when installed and no longer reads an enable flag.

Board threads lets a compatible EVE worker answer mentions from a separate Board. Independent clients can receive explicit channel and task grants. Review and apply the new Board migrations before restarting. Existing connections have no task access by default.

Chat recovers first sends and branch navigation, and suggests pasting Markdown when the upload provider is unavailable.

## 0.2.0-beta.30

Pair with `chat-js@1.0.0-beta.22`. Desktop sign-in, file tools and image editing refer to the current app and conversation. Chat’s Attachment Uploads plugin preserves filenames and bytes when staging workspace files for EVE. Update the Chat starter alongside the plugin for the matching message validation. Guest Chat now declares its icon dependency.

## 0.2.0-beta.29

Pair with `chat-js@1.0.0-beta.21`. Board adds Multi-Agent settings and sidebar slots, private agent conversations and a native Eve runtime binding. Plugins contribute `board/agent-runtime.ts` to declare the app wake endpoint explicitly. Ordinary Eve extensions remain independently discoverable.

## 0.2.0-beta.28

Pair with `chat-js@1.0.0-beta.20`. The OpenAI and Vercel gateways use GPT-6 Luna for `chatImageCompatible`. OpenAI Compatible, OpenRouter and LiteLLM use GPT-5.4 mini. LiteLLM also uses GPT-5.4 mini for chat, PDFs, titles and the fast and balanced roles, and GPT-5.4 for the smart role. Map those IDs to available models on your proxy.

## 0.2.0-beta.27

Pair with `chat-js@1.0.0-beta.19`. Board uses `@vercel/board@0.88.0` for live workspace updates, typing and task notifications. The starter resolves workspace handles in mentions and search, keeps task claim tokens in memory and rechecks membership before publishing private agent replies. Apply the new handle migration with `bun run db:migrate`.

Vercel AI Gateway keeps priced models available when a router omits pricing. Board releases idle PostgreSQL connections before Vercel functions suspend.

## 0.2.0-beta.26

Pair with `chat-js@1.0.0-beta.18`. Built-in gateways, plugins, tools and sandboxes use the public authoring API. Publish app variants from one directory and distribute native EVE tools alongside ChatJS items.

Plugin contract v4 now uses named exports in `chat.slots.tsx`, `board.slots.tsx` and `layout.slots.tsx`. Migrate old UI entries and plugin tables alongside the target app. Keep worker imports separate from web integrations.

Board supports private workspaces. Before upgrading, back up Board storage and the database, retain owner and member settings and run `bun run db:migrate`. Use the active workspace ID for live events and the authorized member’s `threadKey` for stored thread data. Recheck membership before delayed writes.

## 0.2.0-beta.25

Pair with `chat-js@1.0.0-beta.17`. Plugin contract v4 requires a default export for each entry. Choose app implementations by application ID and declare portable slot requirements with `requiresCapabilities`. Chat supplies default model picker behavior for omitted callbacks.

Declare install sources in `registryDependencies` and required plugin IDs in `requiresPlugins`. Optional shared helpers install under `chatjs/shared/`. Use `@chatjs/postgres-lock` for server-side advisory locks.

## 0.2.0-beta.24

Provide Board integrations for message reactions, device notifications and Search. Keep plugin routes, data and optional UI with the features that use them. Recheck workspace access before saving uploads or generated results. Pair with `chat-js@1.0.0-beta.16`.

## 0.2.0-beta.23

Share Search, uploads, file viewers, Markdown extensions, private Feedback, AI Titles, Follow-up Suggestions and Desktop across Chat and Board. Declare app integrations in registry metadata. Pair with `chat-js@1.0.0-beta.15`.

## 0.2.0-beta.22

Declare starter infrastructure and channel requirements and publish a versioned Markdown report contract for Deep Research. Pair with `chat-js@1.0.0-beta.14`.

## 0.2.0-beta.21

Support shared hosting and agent configuration for web and standalone starters. Pair with `chat-js@1.0.0-beta.13`.

## 0.2.0-beta.20

Support hosting selection in Board Create recipes. Pair with `chat-js@1.0.0-beta.12`.

## 0.2.0-beta.19

Share Search UI between Chat and Board while keeping each interface’s data and navigation adapter independent. Pair with `chat-js@1.0.0-beta.11`.

## 0.2.0-beta.18

Pair with `chat-js@1.0.0-beta.10` and share Search and media viewer controls with Factory Board.

## 0.2.0-beta.17

Publish the UI SDK registry namespace for `chat-js@1.0.0-beta.9`.

## 0.2.0-beta.16

Pair with `chat-js@1.0.0-beta.8` to use the compact multiple-model switch in the Parallel Responses picker.

## 0.2.0-beta.15

Pair with `chat-js@1.0.0-beta.6` for tool renderers that choose message or activity placement.

## 0.2.0-beta.14

Pair with `chat-js@1.0.0-beta.5`. The Vercel Blob adapter uses an explicitly configured token when present. A store configured by ID alone uses the active request's OIDC token for private storage.

## 0.2.0-beta.13

Pair with `chat-js@1.0.0-beta.4`. Sandbox registry items pin official `eve@1.6.0`, and conversation search indexes the text EVE records for imported history.

## 0.2.0-beta.12

Add the optional Image Gallery for SVG and raster output. The Generate Image tool contributes completed images to Library. Pair with `chat-js@1.0.0-beta.3`.

## 0.2.0-beta.11

Publish Deep Research reports through the generated app’s file storage and expose their download links. Keep the project deletion dialog open when deletion fails. Pair with `chat-js@1.0.0-beta.2`.

## 0.2.0-beta.10

Ship provider configuration fields and plugin metadata used by the web builder and `chat-js@1.0.0-beta.0`. Select `streamdown-math` or `streamdown-mermaid` for optional math and diagram rendering.

## 0.2.0-beta.9

Ship matching plugin source for `chat-js@1.0.0-alpha.8`, including the `chat-server.ts` entry point, native tRPC router composition, and branch IDs.

## 0.2.0-beta.8

Install Deep Research with the scaffold's existing Trace component. Validate workspace paths and names at runtime so their JSON Schemas work with model providers. Pair with `chat-js@1.0.0-alpha.7`.

## 0.2.0-beta.7

Built-in gateway adapters import the source shipped with ChatJS rather than the gateway npm package. Pair with `chat-js@1.0.0-alpha.6`.

## 0.2.0-beta.6

Install the gateway contract aligned with AI SDK 7.0.172 and eve 1.1.

## 0.2.0-beta.5

Install `@chat-js/gateways@0.2.1` so generated gateway defaults match the published contract. Pair with `chat-js@1.0.0-alpha.4` and publish under `beta`.

## 0.2.0-beta.4

- Publish registry sources for native EVE agents, sandbox configuration, workspace file attachments, and optional file viewers.
- Use native EVE search connections and agent execution in place of custom search wrappers, code execution providers, and document infrastructure.
- Keep sandbox installation metadata in the registry and remove the separate `@chat-js/sandboxes` runtime dependency.
- Pair with `chat-js@1.0.0-alpha.3`. Publish under `beta`, preserving stable `latest`.

## 0.2.0-beta.3

### Beta Changes

- Install selected gateways at `~/chatjs/providers/gateway.ts`. `0.2.0-beta.2` remains published with the previous `lib/ai/gateway.ts` target.
- Publish under `beta`; stable `latest` remains unchanged.

## 0.2.0-beta.2

### Beta Changes

- Allow model descriptions to wrap in settings rows, keeping enable switches inside narrow mobile viewports for both Base UI and Radix.
- Preserve existing registry contracts and namespaces. Gateway and sandbox packages remain at `0.2.0`.
- Publish under `beta`; stable `latest` remains unchanged.

## 0.2.0-beta.1

### Beta Changes

- Publish matching Base UI and Radix registry sources under `/base/` and `/radix/`, preserving the root Base namespace and existing item names and installation targets. UI-dependent descriptors declare the selected `uiBase` with contract version 2, independent of npm versioning.
- Generate native Radix compositions from the maintained Base source, preserving menu actions, triggers, checked state, and hover behavior without shipping a runtime compatibility layer. Keep Base source byte-identical to its existing namespace.
- Declare that attachment uploads require a persistent sandbox so CLI installation can reject incompatible providers before writes. Gateway and sandbox contract packages remain at `0.2.0`.
- Publish this prerelease under `beta`; stable `latest` remains unchanged.

## 0.2.0-beta.0

### Beta Changes

- Create apps from native shadcn presets and options through the explicit `--` argument boundary. Initialize and reinstall Base UI components before installing ChatJS features, preserve native configuration during later additions and sync, and keep application helpers outside shadcn-owned utilities.

  Ship the Base UI registry as an opt-in prerelease pinned to 0.2.0-beta.0. Base-dependent plugins and document tools declare version-2 descriptors, while the CLI validates host compatibility before writes and continues reading legacy version-1 descriptors. Existing Radix applications must retain their previous registry source until their primitives and callers are migrated together.

  Publish the shared gateway and sandbox contracts first, then the registry beta, then the matching CLI beta. Publish both prereleases with the beta tag; stable latest remains unchanged. Descriptor contractVersion 2 identifies the Base UI host contract independently of npm versioning.

- Build standard registry JSON from tested TypeScript sources using shadcn. Use shadcn for gateway/tool installation and generate typed registrations from local tool descriptors. Add `chat-js sync` and separate custom registration modules.

  The standard registry publishes `dist/r/`; historical v0 npm artifacts keep their legacy format. Publish the registry beta and gateway contracts before the CLI beta. Remove `--registry`, `--no-install`, `--package-manager`, and `paths.tools` in favor of standard namespaces, immediate installation, package-manager detection, and explicit registry targets. Known legacy built-in registrations migrate on sync.

### Minor Changes

- Add an optional persistent filesystem capability to the shared sandbox provider contract and its Vercel registry implementation. Use app-owned EVE resource lifecycle handling when the installed provider supports persistent files. No-provider and execution-only installations explicitly disable EVE filesystem access without resolving sandbox credentials. Cleanup resolves providers only for outstanding owned resources. Requires a fresh world and current database schema. Release the shared package before distributing consumers of its new persistent export.

- Install Daytona as a non-Vercel code-execution provider, sharing Python and JavaScript output handling and the typed executor used by saved documents. Track durable allocations, terminate cancelled runs, confirm deletion before releasing ownership, and retain uncertain allocations for reconciliation.

  Validate execution capability declarations before installing new providers and preserve replacement of older installed descriptors. Live Daytona acceptance still requires provider credentials and native lifecycle validation.

- Separate optional sandbox infrastructure from code-execution tools. Add a shared provider and lifecycle contract with Vercel and Daytona implementations, selected through `--sandbox-provider`. Install the generic `code-execution` tool instead of the former `vercel-code-execution` or `daytona-code-execution` items. Saved-code execution reuses the generic executor and requires an explicit sandbox selection when none is installed.

  This release targets newly scaffolded apps. Upgrading apps generated by previous releases is unsupported; no compatibility aliases or migration shims are included.

- Select AI gateways during ChatJS creation through shadcn-format registry items, including external registry URLs. Install only the selected adapter source and its declared dependencies. Keep shared contracts and runtime utilities in @chat-js/gateways, and validate configuration against the installed adapter.

- Extract Tavily and Firecrawl search into selectable registry tools shared by chat and deep research. Add the webSearch factory slot, selected credential requirements, and the --search-tool create option.

- Distribute Vercel code execution as a source registry item. Let code-execution and search selections export standard AI SDK tools with their own schemas and optional renderers. Install only the selected implementations in new apps and pass request services through AI SDK tool context.

- Select image generation from built-in or external registry items. Fresh apps install only the selected image tool and renderer, with request services supplied through AI SDK context.

- Select URL retrieval tools during creation using the retrieveUrl slot. Install only the selected provider and derive its credential requirements from registry metadata.

- Install video generation as a selectable registry tool with optional renderer, provider credentials, and request context. Omit the built-in implementation from unselected apps.

- Install storage adapters through shadcn registry items. Support external storage items during app creation, generate typed provider options, and validate declared environment requirements without requiring a built-in Files SDK provider name.

### Patch Changes

- Use the upstream MCP SSE OAuth refresh fix and Files SDK private Blob signing in generated applications. Remove the MCP patch archive, align AI SDK type versions, and retain the existing storage provider selection.

## 0.1.2

### Patch Changes

- [#180](https://github.com/FranciscoMoretti/chat-js/pull/180) [`eee3cdc`](https://github.com/FranciscoMoretti/chat-js/commit/eee3cdcf32c89129d895774cfed420914c058214) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Unify package releases around Changesets by removing the dedicated registry deploy workflow and switching the CLI's default registry source to the published `@chat-js/registry` package on npm.

## 0.1.1

### Patch Changes

- [#159](https://github.com/FranciscoMoretti/chat-js/pull/159) [`a507edd`](https://github.com/FranciscoMoretti/chat-js/commit/a507edd5e6678cadc5b73937d3c5baac49af246e) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Publish `@chat-js/registry` as a public package and expose its generated registry artifacts plus shared tool env requirement types.

- Test patch release generation across all releasable packages.
