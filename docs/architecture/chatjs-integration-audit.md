# ChatJS integration audit

## Re-audit on 19 December 2026

The six findings below were retested on the local branch based on `e1a1b5ec9`. The [previous audit](#baseline-on-18-december-2026) records what failed before the fixes. Treat the CLI, registry and starter as a matched release. Source compatibility across arbitrary releases remains unproven.

### What changed

| Boundary | Current contract | Evidence |
| --- | --- | --- |
| Worker | Chat, Board and standalone EVE have one project, with `agent/agent.ts` relative to the project root. The app descriptor has no worker setting. Board requires its channel. Factory adds selected capabilities. | [Board entry](../../apps/board/agent/agent.ts), [assembly](../../packages/cli/src/helpers/application-assembly.ts), [Board capabilities](../../packages/cli/src/helpers/board-application.ts). The packed CLI generated a minimal Board and a Board with Factory, then replayed the latter with registry access disabled. |
| Plugin entries | The same [19 conventions](../../packages/registry/plugin-entry.ts) drive host eligibility, export checks, status, metadata validation and the [generated reference](../../apps/docs/reference/plugin-api.mdx#entry-points). Registration uses the validated contributors in order. Seven entries work across web hosts and twelve require conversation. | Six external add attempts covered capability-only lifecycle entries, two exclusive providers and obsolete UI entries in both argument orders. All failed. Content hashes for 159 files across app, agent, integrations, managed source, manifest and lockfile stayed unchanged. |
| Native adapters | Next and EVE discover adapters in `app/` and `agent/`. A starter with a recipe must have the root EVE entry. Board owns its sandbox. | [Packed fixture](../../packages/cli/test/board-extensions.ts) checked an external hook in CLI status and the actual EVE bundle, removed it and reinstalled it. Both positional and flagged sandbox changes failed and preserved the original sandbox. The build surfaced a missing Board SDK peer dependency on Blob, now included even with local storage. |
| Authoring | [Target checking](../../packages/cli/src/authoring/target.ts) runs the installation planner, overlays source and bindings and invokes TypeScript against the selected app. A normal registry check remains usable without an app. | An invalid `appUi = 42` failed the target check with TS2322. The wrong host failed. The corrected plugin passed without being installed. An `app-ui.tsx` helper produced a naming warning. The [external authoring fixture](../../packages/cli/scripts/test-registry-authoring.sh) exercised plugin, tool, sandbox and gateway targets. |
| UI mounts | [Mount warnings](../../packages/cli/src/utils/plugin-mounts.ts) follow imports from Chat, Board, account, layout and file viewer modules, including aliases and namespace bindings. A content probe alone does not count as a mount. | The fixture removed Board Search JSX while retaining the export and availability check, saw the warning, restored it under an alias and kept the edit through the plugin lifecycle. The customized Chat fixture exercised Search, Projects and Feedback in Chromium. |
| Distribution and ownership | External registries can publish separate `itemName` variants for one runtime ID. Explicit URLs remain publisher-controlled. Shared web config validates public boolean preferences. Parallel Responses supplies its own default. Chat retains project identity and membership checks. | One project emitted `pulse.json` and `pulse-board.json`. Board installed under `chatjs/plugins/pulse/`. [Authoring options](../../apps/docs/reference/registry/plugin.mdx#options) and [release expectations](../../apps/docs/reference/plugin-api.mdx#release-compatibility) describe the supported surface. |

### Verification and remaining limits

| Profile | Files before → after | Installable | Core → installed | Installed → core | Between installed items | Private pairs / symbols |
| --- | --: | --: | --: | --: | --: | --: |
| Chat | 1,364 → 1,363 | 326 | 63 | 520 | 58 | 0 / 0 |
| Board | 331 → 327 | 21 | 7 | 32 | 7 | 0 / 0 |

The inventory found zero unresolved files, unclassified imports, violations or stale exceptions. Its scope is the two installed profiles. Permitted cross-boundary imports remain unchanged. The file reduction reflects consolidation.

- **Compatibility.** A newly authored item type-checked against an earlier Chat scaffold. A previous Board layout failed on the missing root entry. A v3 item using the previous UI filename failed with a rename diagnostic. No aliases, automatic moves or source rewrites were added.
- **Local verification.** Lint, type checks, unit suites, frozen dependency installation, template and mirror checks, documentation links and ownership inventory ran locally. The registry and Chat browser suites passed 197 and 137 tests respectively. Create exercised search, chronological channel messages and setup instructions for all three starter selections.
- **Scope of proof.** The packed CLI used local registry fixtures. Target checks require installed npm dependencies, explicit source targets and a working app compiler configuration. Static warnings cannot establish runtime reachability through arbitrary forwarding. EVE compilation confirmed discovery with sandbox prewarming skipped. Live credentials, provider calls and deployments were outside this pass.
- **Next design question.** Start with the same two examples across the docs and file tree. Search shares behavior but needs different app operations. File viewers consume one shared slot. Distinguish files discovered by Next or EVE, entries wired by the CLI and ordinary editable imports before changing any names.

## Baseline on 18 December 2026

18 December 2026 · [main at e1a1b5ec9](https://github.com/FranciscoMoretti/chat-js/tree/e1a1b5ec9041037ca1def258ea8ef409933c8135) · CLI 1.0.0-beta.14 · registry 0.2.0-beta.22

**ChatJS composes source at install time. Its most important promise is that installing a feature leaves the user with ordinary, editable application code and working integration points.** The two reference apps have clean import inventories. I would still hold off on promising compatibility across releases. A successful install can currently leave a contribution disconnected, and even a passing type check can miss that.

## What is being counted?

There are three useful answers. Counts on different rows overlap.

| Question | Answer |
| --- | --- |
| What can I build using the public registry authoring helpers? | **4 kinds**. Plugins, tools, gateways and sandboxes. Five helpers because OpenAI-compatible is a gateway shortcut. |
| What does the shipped ChatJS registry contain? | **5 descriptor kinds** plus ordinary shared items. Storage is the fifth, backed by the Files SDK. 95 items in this snapshot. |
| Where can an installed app plugin participate? | **19 entry files**. Seven available across web hosts, twelve additional conversation entries. Nested contracts include **16 distinct named UI slots** across the two apps and **11 Chat server callbacks**. |

Native EVE items, Next routes, app registration, hosting choices and editable app imports are separate ways to extend a project. For example, Slack is a channel, Search is an app plugin, and a page can be a Next entry provided by that plugin. Counting all three as plugin types would give authors the wrong mental model.

## Where the code goes

```text
apps/*/application.mts + packages/agent/application.mts
    → registry application descriptors + CLI installers
Create or CLI selection
    → validate app, agent, channels, registry sources and hosting
    → resolveProject → choose files, capabilities, dependencies and adapters
    → CLI assembles project, records recipe and installation ownership

Installed app
    app.config.ts       agent.config.ts           ← authored settings
    app/                <worker>/agent/           ← Next and EVE discovery
    components/         integrations/             ← authored mounts and composition
    chatjs/core/        chatjs/providers/          ← contracts and selected implementations
    chatjs/plugins/     chatjs/tools/              ← installed feature source
    chatjs/ui/          chatjs/integrations/       ← shared items, installed on demand
    chatjs/generated/                             ← generated imports and registrations
```

The tree shows web projects. Standalone EVE skips web composition. The worker paths below are relative to the generated project. Channels live inside that worker. Users do not choose a worker name.

| Project | App interface | Worker root | Real constraints |
| --- | --- | --- | --- |
| Chat | `conversation` | `.` | Next app, account-owned conversations and reports. ChatJS tools, app plugins, gateway, file storage and sandbox selection. |
| Board | `board` | `integrations/factory` | Next app with a custom assembly. Native EVE tools, thread-owned reports, app-owned sandbox. Managed Board includes storage. Self-hosted Board requires Postgres. |
| Agent only | `none` selection, no web interface | `.` | Native `defineAgent(agentOptions)`. Channels and native EVE items work without Chat or Board. Web registry providers, auth, plugins and ChatJS tools are excluded from this selection. |

The agent-only path proves the agent can run without a web app. The installed web workers deliberately import project code. Chat binds model and workflow settings. Board resolves its configured model through the app and runs unattended. Copying Board's worker directory alone failed a local build on `../../../lib/eve/resolve-model`. The complete Board worker built in place with sandbox prewarming skipped. **Standalone independence is real. Individual web workers are not portable directories.**

See [application definitions](../../packages/registry/define-application.ts), [selection](../../packages/registry/installation.ts), [planning](../../packages/registry/project-plan.ts), [assembly](../../packages/cli/src/helpers/application-assembly.ts), [Chat](../../apps/chat/agent/agent.ts), [Board](../../apps/board/agent/agent.ts) and [standalone](../../packages/agent/scaffold/agent/agent.ts).

### Where maintainers should look

The [web source map](../../packages/web/next-host.ts) explains why a single generated app has ordinary imports even when many packages supply its source. A package boundary in the monorepo and an installed module path are separate decisions.

| Maintainer location | Responsibility | Interface downstream |
| --- | --- | --- |
| `apps/chat`, `apps/board` | Product layout, routes, data ownership and operations | Slots, host imports, app contracts and worker binding |
| `packages/ui/next`, `packages/web/next` | Shared UI and bindings, web configuration, identity and web-to-EVE client | Typed React props, auth and project client calls |
| `packages/agent` | Native scaffold, channel sources, presets and agent support for web projects | EVE modules and agent settings |
| `packages/hosting`, `packages/observability` | Environment, process, readiness, database and logging adapters | Worker location and readiness, Postgres operations, logger |
| `packages/registry` | Canonical optional source, manifests, schemas, capability policy and project resolution | Typed authoring helpers, registry JSON and destination files |
| `packages/cli`, `packages/registry-validation` | Assembly, installation, receipts, regeneration and validation | Generated app, upgrade and removal behavior |
| `apps/site`, `apps/docs`, `apps/electron` | Builder, reference and optional desktop shell | Selection and preview, published documentation, desktop integration |
| `packages/thread` | Independently consumable headless thread engine | Package exports `@chat-js/thread` and `@chat-js/thread/react`, outside plugin discovery |

In this repo, edit optional features under `packages/registry/src` and regenerate the [installed mirrors](../../packages/registry/DEVELOPMENT.md). In an installed app, use the authored files directly. The generated registration files are disposable in both contexts.

## Stability by interface

These are engineering judgments for the inspected revision. “Strong” means I found an explicit contract and meaningful checks for this use. It says nothing about an untested later release.

| Interface | Current assessment | What can change safely or still break |
| --- | --- | --- |
| Project selection, planning and recipes | Strong for matched versions | Zod checks choices. `agent1_` encodes a selection. Recipe v1 requires the exact CLI generator version and verifies captured sources. Replay and compatibility with a newer CLI are different promises. |
| App registration | Useful internal convention | `apps/<id>/application.mts` drives generated indexes. `defineWebApplication` covers the standard case. Board needs a custom installer. There is no comparable published third-party starter contract. |
| Gateway | Strongest public provider candidate | A named `Gateway` implements model factories and catalog fetching. Capabilities, model defaults and env requirements have a schema. Runtime SDK types and behavior still need a consumer test. |
| Storage and sandbox | Conditional | Storage comes from Files SDK adapters. Sandbox shape and lifecycle are explicit, but target compatibility must also be enforced on later installs. See finding 2. |
| ChatJS tools | Good within Chat | Tool names, renderers, availability, composer and workflow files compose through generated imports. Board and standalone consume native EVE tools. Tool metadata alone cannot prove an EVE directive compiles. |
| UI slots and shared items | Strong when mounted | Props and component types are checked. Live JSX, a common context instance and a reachable UI path are required. A TypeScript export can remain valid after its mount disappears. |
| Plugin discovery and registration | Fix before stabilization | Host restrictions and exclusivity exist. Authoring, status and generation can disagree on which entries apply. See finding 1. |
| Chat server and turn lifecycle | Strong behavior, narrow portability | Server callbacks include authorization, transaction and ordering requirements. Turn overrides explicitly decline or handle. These semantics cannot be inferred from a filename. |
| Agent, channels and native routes | Stable within their target, uneven placement checks | Next and EVE own discovery. ChatJS places files and estimates activation. A recognized path alone does not prove framework registration. |
| Auth, models, database and hosting | Project choices with specific extension points | Google, GitHub and Vercel auth choices are fixed. Plugins can contribute auth behavior. Models use agent settings and gateway catalogs. Four database choices share Postgres. Two hosting targets are Vercel and self-hosted. |
| Installed source and upgrades | Good safety within tested layouts | Receipts, source baselines, retained schemas and upgrade preflight protect edits. Ordinary add, custom layouts and older entry names have weaker guarantees. Removal does not imply destructive database migration. |

### Registry inventory

| Kind | Items | Descriptor | Discovery in the installed project |
| --- | --: | --- | --- |
| Plugin | 21 | v3 | `chatjs/plugins/<id>/plugin.json` and exact entry filenames. Twenty distinct public IDs. Search has two implementations. |
| Tool | 4 | v1, v2 for UI-specific tools | `chatjs/tools/<id>/chatjs.json`, `tool.ts` and optional `renderer.tsx`, `definition.ts`, `availability.ts`, `configuration-schema.ts`. All four shipped descriptors use v1. |
| Gateway | 5 | v1 | `chatjs/providers/gateway.ts` exports `Gateway`. Optional mapping via `gateway/models.ts`. |
| Sandbox | 4 | v1 | `agent/sandbox.ts` exports default and `environment` for compatible targets. |
| Storage | 43 | v1 | `chatjs/providers/storage.ts` supplies the selected storage adapter. Catalog count includes options such as memory and disk. |
| Shared dependency | 18 | Plain registry items | Explicit registry dependencies supply primitives and integrations such as `search-ui` and `scoped-sessions`. They have no independent plugin lifecycle. |

[Public authoring helpers](../../packages/registry/authoring.ts) · [File mapping](../../packages/registry/item-conventions.ts) · [Descriptor schemas](../../packages/registry/metadata.ts) · [Gateway](../../packages/registry/src/gateways/definition.ts) · [Sandbox](../../packages/registry/sandbox-definition.ts) · [Infrastructure](../../packages/registry/infrastructure.ts)

### Which files are actually special?

| Owner | Convention | Preserve |
| --- | --- | --- |
| Registry author | `registry.json`, then `{plugins,tools,gateways,sandboxes}/<id>/item.ts` with default export and sibling `src/` | The folder ID must match the declaration. Plugin source normally goes under the plugin ID. `src/adapters/app/` and `src/adapters/agent/` request native destinations. |
| ChatJS CLI | `plugin.json`, top-level plugin entry names and declared tool exports | Local plugin entries can be discovered during sync without being claimed by installation receipts. Helpers nested under a different directory are ordinary code. Session profiles require metadata. Database schema paths are explicitly listed. |
| Next.js | `app/**/page.tsx`, `layout.tsx`, `route.ts`, etc. | Keep framework filenames and exports. A route can delegate to plugin-owned implementation. The status scanner recognizes a subset of paths. |
| EVE | `<worker>/agent/agent.ts`, `tools/`, `channels/`, `hooks/`, `instructions/`, `sandbox.ts`, etc. | Tool filenames can supply public IDs. Keep EVE's top-level async declarations for `"use workflow"` and `"use step"`. Test with the EVE compiler. |
| App developer | `integrations/`, `components/*-slots.tsx`, app and agent config | These are normal imports and React mounts. Preserve the named interfaces an installed or future feature uses. A new file here does not generally register itself. |
| CLI output | `chatjs/generated/` and installation receipts | Regenerate registrations with `chat-js sync`. Keep authored changes in the integration or feature. A registration is different from a mount, an applied migration or a running worker. |

The selection is data. The app owns the actual execution points. Keep that division. A second runtime plugin scanner would add another source of disagreement.

## All 19 plugin entries

Relative to `chatjs/plugins/<id>/`. “Web” includes Chat and Board. “Conversation” adds Chat-specific behavior. The owner column names the exclusive role where applicable. Counts refer to shipped descriptors, including both Search items. They measure adoption, not independent implementations.

| File | Scope | Required runtime export | Owner | Items |
| --- | --- | --- | --- | --: |
| `app-ui.ts` | Web | `appUi` | Multiple | 17 |
| `chat-server.ts` | Conversation | `default` | Multiple | 8 |
| `router.ts` | Conversation | `router` | Multiple | 9 |
| `layout-ui.ts` | Web | `layoutUi` | Multiple | 1 |
| `configuration-schema.ts` | Web | `configSchema` | Multiple | 1 |
| `instrumentation.ts` | Conversation | `default` | Multiple | 1 |
| `cleanup.ts` | Conversation | `default` | Multiple | 1 |
| `session-profile.ts` | Conversation | `default` | Multiple | 1 |
| `auth-server.ts` | Web | `default` | authentication | 1 |
| `auth-form.tsx` | Web | `default` | authentication UI | 1 |
| `sign-out.ts` | Web | `default` | authentication UI | 1 |
| `signed-out.tsx` | Conversation | `default` | the signed-out screen | 1 |
| `navigation.ts` | Web | `default` | modified navigation | 1 |
| `billing.ts` | Conversation | `default` | usage billing | 1 |
| `model-visibility.ts` | Conversation | `useModelVisibility` | model visibility | 1 |
| `turn-models.ts` | Conversation | `TurnModelPicker`, `PendingResponseCards`, `editSelection`, `operationModelSelection`, `selectedModelIds` | the turn model picker | 2 |
| `submit-turn.ts` | Conversation | `submitTurn` | turn submission | 1 |
| `creation-handler.ts` | Conversation | `creationHandler` | the creation handler | 1 |
| `uploads.ts` | Conversation | `attachmentUploads` | attachment uploads | 1 |

**Eight** entries accept contributions from several plugins. **Eleven** are exclusive, with **ten** distinct owner groups because the same provider may own auth form and sign-out. Fifteen of nineteen entries have only one bundled example. That makes them candidates for further validation with unrelated implementations. It does not prove that they are bad interfaces.

Multiple contributions still have rules. Routers need distinct namespaces. Session profile identity must be unique and cannot claim the reserved gateway identity. A profile file alone does not activate it. `sessionAuthenticator` is required. For UI slots the plugin binds to the app's actual React context via `slot(Target, View)`. Local slot items follow installed ones. Keep the shared slot object when moving a mount.

[Entry table in source](../../packages/registry/plugin-entry.ts) · [Contribution checks](../../packages/cli/src/utils/plugin-contributions.ts) · [Generated bindings](../../packages/cli/src/utils/sync-plugins.ts) · [Runtime docs](../../apps/docs/reference/plugin-api.mdx)

### The runtime behind those files

| UI family | Names |
| --- | --- |
| In both apps | `AccountSummary`, `LayoutEffects`, `FileViewerActions` |
| Chat navigation and conversation | `SidebarHeaderItems`, `SidebarSections`, `ChatActions`, `ChatBreadcrumbs`, `ChatHeaderActions` |
| Chat messages and composer | `MessageActions`, `MessageResponses`, `ChatSuggestions`, `ComposerAttachments`, `ComposerExtensions` |
| Chat settings | `SettingsLinks`, `ModelSettingsLink` |
| Board | `ThreadSearch` |

These are 15 Chat declarations and 4 Board declarations. Only `file-viewer-actions` is advertised as a named plugin capability by both application descriptors. A matching component name does not promise identical host behavior. Static inspection found JSX uses for every slot in the two reference apps. That does not establish runtime reachability in every configuration.

[Chat's server contract](../../apps/chat/chatjs/core/chat/contracts.ts) has eleven optional operations behind `chat-server.ts`. The [composition code](../../apps/chat/chatjs/core/chat/compose.ts) is as important as the types.

- **Creation and deletion** use `resolveCreationChatId`, `onCreate`, `onFenceConversations`, `onDeleteConversations` and `onDelete`. Preserve transaction boundaries and repeatability. Multiple owners cannot claim the same creation.
- **Reads and navigation** use `branchGroups`, `historyFilter`, `publicReadFilter` and `links`. History restrictions narrow access, public grants expand it. Duplicate branch claims are errors.
- **After commit** uses `afterCreate` and `afterBranch`. Failures of optional work are logged separately.
- **Exclusive lifecycle entries** are separate. Chat owns the default [submission](../../apps/chat/lib/eve/single-turn.ts) and [creation](../../apps/chat/lib/eve/single-creation.ts) paths. An explicit decline permits fallback. A handled result or thrown failure must never submit a second time.

### What really transfers between apps?

**Reuse the same feature when the app can supply the same props.** Image, video and spreadsheet viewers share `FileViewerActions`. They need no host-specific entry. Board's default install selects only image and video viewers alongside Search. Capability compatibility and default selection are separate facts.

**Share the behavior and adapt the host operation when the semantics differ.** [Search](../../packages/registry/src/plugins/search/manifest.ts) has one public ID and two distributed items. Both depend on `@chatjs/search-ui`. Chat contributes sidebar UI, a tRPC router, schema, indexing hook, backfill and lifecycle cleanup. Board mounts `ThreadSearch` and passes channel, loading and navigation operations. The empty app does not need to ship a search engine.

**Keep privileged operations with the owner.** Chat and Board route Deep Research reports to accounts and threads respectively. [Report publication](../../packages/registry/report-capabilities.ts) explicitly trusts one first-party producer. Treat that as a product integration, not a public extension point. Matching JSON must never grant write access.

## Findings and evidence

I used the built CLI and local registry JSON in disposable copies of generated Chat and Postgres-backed Board apps. The probes were deliberately small. No live providers, deployments or production data were involved.

### 1. A plugin can bypass the declared entry set and conflict checks

**Priority 0.** A plugin with only `requiresCapabilities: ["file-viewer-actions"]` is eligible for shared web entries. I built two such plugins named `first` and `second`. Both included `src/submit-turn.ts` with the following valid export.

```ts
export const submitTurn = async () => ({ status: "declined" as const });
```

Registry build, Chat add, sync and TypeScript all succeeded. Both IDs appeared in `installed.ts`. Only `first` appeared in `installed-submit-turn.ts`. Repeating with `requiresHost: "conversation"` correctly rejected the pair. A separate capability-only item with a wrong export in `router.ts` passed registry check. Chat imported the missing `router` and later failed with TS2305. Board ignored the file.

[Entry discovery](../../packages/registry/plugin-entry.ts) limits the plugin's routes. [Validation](../../packages/cli/src/utils/plugin-contributions.ts) uses that filtered result. [Emission](../../packages/cli/src/utils/sync-plugins.ts) looks for raw file presence and selects outputs by the application's scope. It can import entries the previous checks never saw.

**Fix** — Resolve the effective entries once for each plugin and target. Reject a reserved entry outside the plugin's declared scope with the file and required host. Pass the resolved entries to export checking, exclusivity, generation, status and preview. Keep helpers in subdirectories ordinary. Test with external plugin fixtures, including reversed order and a no-write assertion for rejected installs.

### 2. Native adapter paths can miss Board's actual worker

**Priority 0.** I installed a Board plugin with `src/adapters/agent/hooks/audit.ts`. The CLI wrote `agent/hooks/audit.ts` and identified it as an EVE hook. The actual worker scans `integrations/factory/agent/`. The plugin section of status reported the root path while the project-wide native inventory used the worker root. This test checked placement, not hook execution.

I also installed the shipped Docker sandbox with `chat-js add --sandbox-provider <local docker-sandbox.json>`. The command reported success and created `agent/sandbox.ts`. The hash of Board's real `integrations/factory/agent/sandbox.ts` stayed identical. Board declares no selectable sandbox. A successful add here is misleading.

**Fix** — Keep registry destinations logical. Resolve agent paths against the chosen application's worker root when planning the install, as [channel installation](../../packages/cli/src/helpers/project-channels.ts) already does. Use the same physical destinations for preflight, receipts, imports, status, upgrade and removal. Reject unsupported provider changes before writing. In particular, never replace Board's own sandbox to make the check pass. Add a real EVE registration test for a harmless external hook in each supported worker layout.

[Adapter mapping](../../packages/registry/plugin-item.ts) · [Installed path rules](../../packages/cli/src/utils/installed-plugins.ts) · [Activation scanner](../../packages/cli/src/utils/installation-activation.ts) · [Status](../../packages/cli/src/utils/installation-status.ts) · [Board descriptor](../../apps/board/application.mts)

### 3. A successful registry check is weaker than an installed compatibility check

**Priority 1.** `app-ui.ts` with `export const appUi = 42` passed registry check, build and install. Consumer TypeScript caught TS2322. `app-ui.tsx` with the same export passed and produced no UI binding. The latter is an ordinary helper by today's exact naming rules, so a near-miss should produce a diagnostic rather than a hard error in all cases.

[Authoring](../../packages/cli/src/authoring/project.ts) checks item definitions. [Entry checks](../../packages/cli/src/authoring/entries.ts) inspect syntax and required runtime export names without resolving the full app. [Upgrade](../../packages/cli/src/utils/plugin-upgrade.ts) already has machinery for checking proposed source against the actual project.

**Fix** — Document the checks separately. Add an optional target-aware check backed by the same installation plan and real consumer types. Test generated imports, native compilation and a minimal render where relevant. Avoid executing third-party code in Create previews.

### 4. A typed UI export can survive a deleted mount

**Priority 1.** Removing the only `<ThreadSearch />` in the disposable Board while keeping its export yielded a successful sync with no warning. [The diagnostic](../../packages/cli/src/utils/plugin-mounts.ts) explicitly runs only for Chat, reads `app-ui.ts` and looks for `chat-slots` bindings. It does not cover the full layout, viewer or Board surfaces.

**Fix** — Derive mount checks from actual slot bindings and app modules, including layout and viewer slots. Recognize imports, aliases and forwarding. Warn with plugin, missing slot and remedy when evidence is strong. Treat uncertain wrappers as inconclusive. Exercise Search, a shared viewer and a layout contribution after moving, deleting and restoring mounts.

### 5. The descriptor version cannot establish source compatibility

**Priority 1.** [The first v3 conventions](https://github.com/FranciscoMoretti/chat-js/blob/6fbebdac2/packages/registry/plugin-entry.ts) include `chat-ui.ts`. Current v3 uses `app-ui.ts`. [Layout checks](../../packages/cli/src/utils/installation-layout.ts) detect known legacy generated files, but accepting v3 cannot guarantee the exports, imports or mounts an external plugin needs. An optional plugin version identifies a release. It does not express a supported app interface range.

The [ownership policy](../../packages/registry/src/ownership-policy.ts) is a useful maintainer inventory. Its named interface table alone permits 111 symbol entries from 65 modules. A separate table permits 16 primitive entries from 12 modules. There are also 21 whole-module core contracts, UI path rules, restricted database operations and role-specific server integrations. These categories overlap. Do not publish their union as a supported SDK.

**Fix** — Publish the small set of supported host contracts with their exact imports, runtime, owner, and behavior. Test a previously generated app against a newly authored item and the reverse direction. Record a compatible interface revision separately from descriptor format or explicitly require matched releases. Fail incompatible combinations with a precise explanation before writing. No aliases or migration layer are required.

### 6. Built-in conveniences and extension points are easy to confuse

**Priority 2.** The [external builder](../../packages/cli/src/authoring/project.ts) requires folder ID equality and produces one output per item name. The built-in [plugin helper](../../packages/registry/plugin-item.ts) can emit `search` and `search-board` for one ID. The [guide](../../apps/docs/plugins/build.mdx) tells external authors to supply separate addresses. Today they cannot express the same pair in a single conventional builder project using the public plugin helper. Host-based address selection is a catalog convenience. The runtime slots themselves are shared.

Similarly, [shared web config](../../packages/web/next/lib/config.ts) checks the literal Parallel Responses ID, and [Chat project selection](../../apps/chat/lib/eve/project-creation.ts) recognizes Projects. Keep the application-owned project identity and authorization rules explicit. Move feature-specific settings out of shared web code as real consumers need them. Introduce a distinct distributable name only if external authors need multiple variants. Avoid a new general plugin framework.

## Verification and next release criteria

`bun architecture:inventory --check` passed for the checked-in installation profiles. Counts below are import edges by direction. The private columns are file pairs and symbol findings respectively.

| Profile | Files | Installable | Core → installed | Installed → core | Between installed items | Private pairs / symbols |
| --- | --: | --: | --: | --: | --: | --: |
| Chat | 1,364 | 326 | 63 | 520 | 58 | 0 / 0 |
| Board | 331 | 21 | 7 | 32 | 7 | 0 / 0 |

No stale exceptions, unresolved files or unclassified imports were reported. The [checker](../../packages/registry/scripts/ownership.ts) uses installed profiles and excludes tests from import traversal. It does not certify every possible external install, standalone EVE, prior release or live mount. The large number of permitted imports is a maintenance burden even at zero private findings.

I ran 92 focused tests across 11 files covering ownership, selection, gateway contracts, authoring, plugin sync and removal, assembly, channels, recipe handling and the Board workflow compiler. All passed. The negative CLI probes above are separate from those tests. The baseline was the merged tree. Disposable apps came from local generated fixtures, not a published npm release. No full compatibility matrix or new full browser run was performed for this audit.

### Implementation order

1. **One effective install plan.** Derive eligible entries and physical native destinations using existing descriptors. Make validation, status and generation consume the result. Add the exclusive-hook and Board path regressions first.
2. **Prove activation.** Extend the existing packed CLI and [customized Chat fixture](../../packages/cli/test/customized-chat.ts). Use an external registry, a customized Board, and a standalone native item. Check add, sync, remove, reinstall, app edits, types, EVE registration and a reachable UI. Keep unsupported combinations as negative tests.
3. **Publish the compatibility promise.** Use the existing convention table to generate an author-facing reference. Distinguish stable and experimental by evidence. Check release pairs and detect changes to filenames, exports, props, ownership, ordering and fallback.
4. **Simplify selectively.** Keep capabilities for identical semantics, small app-specific adapters for different semantics and explicit authorization for privileged writes. Avoid forwarding modules, automatic execution in previews, or a new registry at runtime.
