# ChatJS integration audit

## Native capabilities and registry authoring, 24 December 2026

The [public helpers](../../packages/registry/authoring.ts) describe ChatJS integrations. A publisher can also emit compatible shadcn JSON directly. Plain EVE items need no ChatJS declaration.

| Kind | Source and distribution | Boundary |
| --- | --- | --- |
| Gateways | Five directories own their adapter, model defaults, capabilities and dependencies. The OpenAI-compatible shorthand generates its adapter at build time. | Web apps install one provider. Standalone EVE keeps its own model configuration. |
| Plugins | 23 directories produce 28 concrete items and nine app selectors. Common source lives in `src/`, variants in `apps/<app>/`. | Next and EVE discover installed adapters. Application slots and documented APIs define the integration. |
| Tools | Four directories package application tools. Deep Research also produces a standalone EVE item. | Workspace file transfer and media generation use application storage, authorization or accounting. The worker can run Deep Research without the web uploader. |
| Sandboxes | Four directories publish one EVE sandbox entry apiece. | The selected starter must support the required runtime. |
| Shared source | 24 [ordinary shadcn bundles](../../packages/registry/shared-items.ts) install through declared dependencies. | These files need no ChatJS entry or separate registration. |
| Storage | The [Files SDK catalog](../../packages/registry/src/storage/catalog.ts) supplies 43 choices. | Storage support depends on the backend. Managed Board owns its files. |

The [local compiler](../../packages/registry/scripts/compile.ts) and [discovery rules](../../packages/registry/scripts/discover.ts) serve the CLI and built-ins. Only a local authoring build loads `item.ts`. Create consumes metadata and may show reviewed local examples. A remote item cannot supply executable preview code. The [packed fixture](../../packages/cli/scripts/test-registry-authoring.sh) rebuilds the built-ins using the published package API outside this workspace and compares metadata, targets, registry dependencies and native files. Registry packaging pins tested dependency versions.

### Native installation and exceptions

[Selection](../../packages/registry/agent-capabilities.ts) leaves implicit tools to EVE. The [installer](../../packages/cli/src/helpers/eve-integrations.ts) delegates explicit native choices to EVE with provider setup deferred. A Bun recipe restores captured source and dependencies. Credentials, consent and changes made during later setup stay local.

- Of 146 visible EVE catalog items, Chat and standalone accepted 145 each. Board accepted 142. These counts measure selection policy. They do not establish runtime support for every provider.
- The separate web frontend requires manual composition. Board also excludes a second Board integration, subagents and the interactive question tool. Board limits external sources and requires a trusted service identity for thread delivery.
- The Board repository integration overrides bash to renew thread-scoped credentials. The browser recorder needs a shared named session. Board owns its telemetry policy, workflow instructions, sync adapters and skills. The Coding preset supplies two authored files for its instructions and code review skill.
- Direct Slack and Teams use native channel bindings before interactive setup. WhatsApp requires persistent session state. Board Slack sync conflicts with direct Slack delivery.
- Chat selects the account-aware Deep Research distribution during assembly. Its uploader and renderer are still bundled with that Chat tool. Switching to the standalone distribution is a project composition change. Plugin removal alone cannot change a tool distribution.

### Verification

The [native fixture](../../packages/registry/test/native-eve.test.ts) installs a plain shadcn tool and standalone Deep Research into a clean EVE project and runs discovery, type checks and a build. [Create parity](../../scripts/create-parity.test.ts) exercises selection changes and the [packed CLI suite](../../packages/cli/test/gateway-selection.test.ts) covers Board replay, external gateway activation and the Coding preset. None of these checks need a paid model call.

The ownership inventory found zero private imports, private symbols, unresolved files or stale exceptions across 1,377 Chat files and 432 Board files. This measures the statically visible dependencies in the two reference apps. It does not establish authorization or runtime correctness by itself.

## Dependency resolution and plugin imports

Create, CLI installation, manual export and the ownership inventory now [traverse declared dependencies](../../packages/registry/installation-graph.ts) in the same order. `registryDependencies` identifies install sources. `requiresPlugins` checks plugin IDs in the resulting project. An offline comparison of Create exports and CLI plans covered 215 Chat, 106 Board and one standalone selection. Both rejected the same incompatible combination and agreed on the selected plugins for the other 321.

Of the seven Chat implementation dependencies reviewed below, MCP dropped its direct pool import. An [optional PostgreSQL helper](../../packages/registry/src/shared/postgres/lock.ts) now owns the pool. The other six imports remain in use as [documented application APIs](../../apps/docs/reference/application-apis.mdx). The checker restricts database imports by file and role and rejects browser access to server helpers. It cannot prove a query respects ownership or uses the correct transaction. Both starter inventories passed without private imports or stale exceptions.

## Create and CLI settings, 21 December 2026

The [Create catalog](../../packages/registry/create-catalog.ts) now supplies section eligibility, new project provider defaults and gateway and backend edits for both interfaces. The [infrastructure plan](../../packages/registry/infrastructure.ts) reports available backends, included storage and compatible services. The [model schema](../../packages/registry/agent-configuration.ts) validates IDs for interactive and serialized input.

| Area | Shared behavior | Starter choices |
| --- | --- | --- |
| App | Gate platforms and features using the starter declaration. | Each app supplies its preview and plugin defaults. |
| Agent | Use one model and reasoning form. Changing gateways clears the model override. | Web apps choose a gateway. Standalone EVE keeps its native gateway. Chat opts into registry tools. |
| Setup | Resolve hosting, workflows, authentication, database, storage and sandbox availability before rendering controls. | Managed Board includes files. Self-hosting requires PostgreSQL for Board. |
| Export | Build a command from the active selection. Keep inactive draft settings out of the preset. | The CLI owns file installation, local credentials and provisioning instructions. |

[Parity tests](../../scripts/create-parity.test.ts) compare effective infrastructure, providers, authentication, agent capabilities and tools across seven app, backend and hosting combinations. A minimal third starter exercises the section rules without a full scaffold. Browser tests cover provider edits, app switching and command exports. Packed CLI checks cover Board replay and Coding in Chat and standalone.

Remaining app-specific work includes Board’s thread permissions, Factory template, capability retention on app switches and setup instructions. The CLI resolves default picker installation after inspecting installed contributions. The builder only previews local code. The comparisons do not cover live provisioning or every external provider.

## Create, shared files and conversation slots, 21 December 2026

Compared with the application identity pass below. The [inventory](../../packages/registry/scripts/ownership.ts) counts distinct implementation symbols separately from file pairs. Neither app has private imports, unclassified imports or stale exceptions.

| Profile | Reviewed implementation symbols | Core to installed | Installed to core | Between installed items |
| --- | --: | --: | --: | --: |
| Chat before | 13 | 63 | 497 | 71 |
| Chat after | 7 | 63 | 488 | 72 |
| Board before and after | 0 | 11 | 49 | 7 |

**Where the boundaries changed**

- [Create](../../apps/site/components/create-project.ts) uses the starter's selection defaults. A local `<id>-project.ts` can customize switching, validation and preview scenes. A matching `<id>-preview.tsx` supplies the renderer. The existing sync script generates static imports, so registry metadata cannot load code into Create. Board still owns its backend and agent controls. New custom settings can require form and URL changes.
- Application authors own `integrations/`. Registry dependencies install under `chatjs/shared/` and `chatjs/ui/` only with their consumers. The extra pair between installed items comes from Attach Workspace File using the [generated file helper](../../packages/registry/src/shared/chat/generated-files.ts). Moving directories alone removed no dependencies.
- Six implementation symbols left the [policy](../../packages/registry/src/ownership-policy.ts). Projects infers mutation types without `AppRouter`. The transcript takes its message type from the list instead of importing `ReadonlyEveMessage`. Media uses model IDs, catalog inference and a shared upload contract in place of `AppModelId`, `ModelData` and `FileUploader`. MCP reads `appPrefix` through validated configuration.
- All 20 [plugin entries](../../packages/registry/plugin-entry.ts) use a default export. A [picker](../../apps/chat/chatjs/core/chat/turn-model-picker.ts) supplies a component and can override four operations. [Chat owns the defaults](../../apps/chat/lib/conversations/turn-models.ts). Creation and submission retain separate typed callbacks with explicit handled and declined outcomes. They share registration generation. Only a decline or absent callback runs the default operation.

**What still depends on Chat**

The database client and three foreign key targets (`db`, `user`, `eveChat`, `eveConversation`) preserve local transactions and referential integrity. MCP uses `createPostgresPool` for advisory locks. Guest Chat checks `localCleanupAvailable` before scheduling cleanup. Sharing uses `ChatLoadingShell` while its page loads. These are reviewed dependencies, outside the portable plugin API.

**Verification**

The installation suite covered 48 scenarios. Packed CLI checks exercised empty Chat, Projects, both picker implementations, customized Chat and Board. The [external plugin fixture](../../packages/cli/test/external-plugin.ts) supplies only a picker, verifies Chat's default selection handling and checks rendering through upgrade, removal and reinstall. Create browser checks covered app switching, example scenes and agent-only export. These use local fixtures. Live provider deployments and a third web starter remain unverified.

## Application identity and plugin conventions, 21 December 2026

Compared the local changes with `e27e5a48a`. The [ownership check](../../packages/registry/scripts/ownership.ts) counted import pairs in each reference application.

| Profile | Core to installed | Installed to core | Between installed items | Private pairs / symbols |
| --- | --: | --: | --: | --: |
| Chat before and after | 63 | 497 | 71 | 0 / 0 |
| Board before | 10 | 45 | 7 | 0 / 0 |
| Board after | 11 | 49 | 7 | 0 / 0 |

Board now registers [Slack delivery](../../packages/registry/src/plugins/slack-delivery/apps/board/app-ui.ts) through the same generated list as Search. One generated import and four plugin imports account for the increase. The plugin uses Board's delivery slot, the framework slot API and the shared button. Board retains the authenticated endpoint. Preview supplies sample destinations through the request transport. No private exceptions were added.

**What changed for authors**

- [Project identity](../../packages/cli/src/utils/installed-app.ts) comes from `package.json`. The CLI checks the app and backend against the starter schema. The recipe is only needed for replay.
- Plugin contract v4 replaces the implicit conversation target with `requiresApp` for app-specific code. Shared plugins can require capabilities. The [catalog](../../packages/registry/src/plugins/catalog.ts) has 23 public IDs and 28 concrete items. Search, Feedback, AI Titles, Follow-up Suggestions and Attachment Uploads each have Chat and Board implementations.
- Nineteen of the twenty [runtime entries](../../packages/registry/plugin-entry.ts) have a single default export. The turn model picker exposes five independent operations. Setup checks a separately declared validator.
- All three starters use [one agent configuration writer](../../packages/cli/src/helpers/agent-configuration.ts). Board keeps its backend and default model choices.

**Verification and limits**

The [packed CLI tests](../../packages/cli/test/gateway-selection.test.ts) cover Board sync without the direct Slack channel, recipe-free registration checks, customized Chat, external plugin upgrades and reinstall on both apps, and the standalone Coding preset. The [browser fixture](../../packages/registry/visual/board-slots.browser.test.tsx) checks delivery controls with and without a plugin and for mapped and unmapped channels. It uses fixture destinations. No live Slack workspace was involved.

Chat retains 13 distinct implementation bindings. The inventory classifies those separately from private imports. Create still handles Board-specific selection and validation in [its shared provider](../../apps/site/components/create-preview/installation-provider.tsx). These remain separate review areas.

## Board launch integration with main, 19 December 2026

After integrating `f8c258c12`, the [ownership check](../../packages/registry/scripts/ownership.ts) reported the following import pairs. Each row describes a separate installation.

| Profile | Core to installed | Installed to core | Between installed items | Private pairs / symbols |
| --- | --: | --: | --: | --: |
| Chat reference app | 63 | 497 | 71 | 0 / 0 |
| Board reference app | 10 | 45 | 7 | 0 / 0 |
| Board with all 13 compatible plugins | 22 | 102 | 15 | 0 / 0 |

The first two profiles run in `bun architecture:inventory --check`. For the third, a one-off check overlaid the registry generator’s output on a temporary copy of Board, included the shared UI primitives, and ran the same import classification. All three had zero unresolved files, unclassified imports and stale exceptions.

**Boundary changes.** The expanded profile initially flagged seven imports. Feedback moved database access into its [query module](../../packages/registry/src/plugins/feedback/apps/board/board-queries.ts). The [Board server API](../../apps/docs/reference/slots/client.mdx#board-slots) now documents membership, body parsing and thread reads. Only the shared [generation integration](../../packages/registry/src/shared/board/generation-queries.ts) gets the Board model resolver. [Policy tests](../../packages/registry/src/file-ownership.test.ts) check that an ordinary plugin route cannot import that resolver or the raw database and that browser code cannot reach the Board server APIs.

**Runtime evidence.** The [packed Board test](../../packages/cli/test/board/run.ts) removed Feedback, AI Titles and Follow-up Suggestions, rendered the existing thread, then reinstalled them against the same database. The saved vote and suggestions returned without another suggestion request to the fixture model. Revoking membership during generation returned 403 and prevented publication. Separate [isolated installs](../../packages/cli/test/board/plugin-selection.ts) exercised those three plugins and Desktop from empty Board projects. The desktop lifecycle also checked that reinstallation preserves edited Electron files.

**Limits.** The expanded profile checks imports in one combination. The packed tests use a local registry, development sessions, PostgreSQL and a model fixture. Live services and signed native packages remain separate [release checks](../maintainers/board-release.md).

## Optional behavior in both directions, 19 December 2026

The baseline below is the shared working tree at the start of this pass. Other work had already changed it since the file-reference checkpoint. The comparison counts a pair once per importing file and target module, and a binding once per target module and symbol.

| Measure                                        | Before | After |
| ---------------------------------------------- | -----: | ----: |
| Chat installable to core file pairs            |    505 |   497 |
| Plugin to core pairs                           |    393 |   381 |
| Integration to core pairs                      |     53 |    57 |
| Distinct Chat implementation bindings          |     24 |    13 |
| Distinct plugin implementation bindings        |     20 |     9 |
| Plugin files importing generated registrations |      3 |     0 |
| Board installable to core pairs                |     32 |    32 |
| Unapproved pairs or symbols, both apps         |      0 |     0 |

**What changed.** Eleven implementation bindings left plugin code. Nine disappeared from the installable graph. The session endpoint and stream query validator now belong to designated integration imports. Empty Chat contains 637 files, including 617 JS/TS files, with no MCP implementation files or optional registry items.

| Concern | Convention and slot | Boundary |
| --- | --- | --- |
| Dynamic tool presentation | [MCP `app-ui.ts`](../../packages/registry/src/plugins/mcp/src/app-ui.ts) contributes a validated [result view](../../packages/registry/src/plugins/mcp/src/result-view.ts). | Named renderers take priority. The first matching dynamic result supplies display data. [Chat](../../apps/chat/components/eve/tool-fallback.tsx) keeps the activity controls and renders only the public value of an unclaimed model envelope. |
| Titles | [AI Titles](../../packages/registry/src/plugins/ai-titles/src/generate-title.ts) uses the creation's `title.isPending()` and `title.suggest(text)`. | [Chat](../../apps/chat/lib/conversations/creation-effects.ts) binds the owner, branch and fallback, normalizes suggestions and settles the fallback after the callbacks. The guarded update protects manual edits and retries. |
| Scoped web sessions | [Guest Chat](../../packages/registry/src/plugins/guest-chat/src/guest-auth.ts) contributes a native session profile. | The [web adapter](../../packages/registry/src/shared/chat/session-operations.ts) validates bounded requests. The guest policy verifies identity, session, expiry, cleanup scope and quota. The browser helper has no access to server credentials. |
| Registration | The signed-out screen receives the selected picker. MCP runs through its installed router and native tool adapter. | No plugin checks its own installation or imports generated selections. Runtime readiness, ownership and approval remain separate checks. |

**Verification.** The packed external item contributed a dynamic result and used the title and session APIs. The checker rejected its generated-registration import. Installation tests covered empty Chat, isolated MCP, Guest Chat and AI Titles, a full preset, removal and reinstall, plus Board Search. The packed CLI exercised both creating with MCP and adding it later. Chromium rendered an identical saved public result with and without MCP. Tests used fixtures for connectors, authentication and generation. The docs describe the [contracts](../../apps/docs/reference/plugin-api.mdx) and the [maintainer checklist](../../packages/registry/DEVELOPMENT.md).

**Limits.** [Ownership checks](../../packages/registry/scripts/ownership.ts) detect resolved imports and common literal decisions. [Empty-install checks](../../packages/registry/test/installation-validation.test.ts) use feature names and file ownership conventions. Computed decisions and generically named files still need review. The nine plugin bindings are the database client, three foreign key tables, the router type, the loading shell, the app prefix, the separate OAuth pool and local cleanup availability. The last two deserve review if another consumer needs those operations. A plugin with database access remains trusted.

## Branch file references, 19 December 2026

[Image Gallery](../../packages/registry/src/plugins/image-gallery/src/queries.ts) now checks a batch of file keys through [`withOwnedBranch`](../../apps/chat/lib/db/owned-branches.ts). The callback's `referencedFileKeys(keys)` uses the same transaction, owner and resolved branch as the plugin write. It skips empty batches. Gallery decides which artifacts to save, including inline SVGs. A reference alone grants no download access. The [file access operation](../../apps/chat/lib/db/eve-files.ts) separately verifies that the stored file is active.

| Measure                                                    | Before | After |
| ---------------------------------------------------------- | -----: | ----: |
| Plugin queries importing Chat's core schema                |      1 |     0 |
| Plugin schema files importing core tables for foreign keys |      9 |     9 |
| Chat plugin to core file pairs                             |    396 |   395 |
| All Chat installable to core file pairs                    |    508 |   507 |
| Distinct Chat implementation bindings                      |     28 |    27 |
| Empty Chat files                                           |    638 |   638 |

**Reassessment.** The [ownership policy](../../packages/registry/src/ownership-policy.ts) now restricts plugin imports of core tables to schema files. Gallery dropped the `eveFileReference` binding and reused an existing application import. Plugins still use Drizzle to query their own tables. The separate maintenance integration reads the conversation table for operator scans. Board remains at 32 pairs. Neither app has unapproved file pairs or symbols.

**Evidence.** The [transaction and Gallery tests](../../apps/chat/lib/db/owned-branches.test.ts) cover uncommitted references, rollback, duplicate and empty input, sibling branches, missing files, owner isolation and deletion. The [external registry fixture](../../packages/cli/scripts/test-registry-authoring.sh) exercises the callback contract under a different plugin ID. Installation checks cover empty Chat, isolated Image Gallery, a full preset, removal and reinstall.

## Chat metadata and project history, 19 December 2026

**Reassessment.** All three plugin queries that imported `eveChat` now express their intent through Chat's API or history slot. The [query API](../../apps/chat/lib/db/owned-chats.ts) checks the supplied owner against both chat and branch and omits chats with no bound branch. Callers supply the authenticated owner. These are composable SQL queries for trusted server code.

| Consumer | Chat owns | Plugin owns |
| --- | --- | --- |
| [Search](../../packages/registry/src/plugins/search/apps/chat/search-queries.ts) | `ownedChats` selects one branch per title match, preferring the active bound branch and then the oldest by creation time and ID. `ownedChatBranches` preserves the branch containing each text match. | Text index, ranking, highlights, deduplication and paging. |
| [Image Gallery](../../packages/registry/src/plugins/image-gallery/src/queries.ts) | `ownedChatBranches` supplies the title and exact originating branch even after the user switches branches. | Image selection, favorites, ordering and paging. |
| [Projects](../../packages/registry/src/plugins/projects/src/conversation/projects.ts) | The [history slot](../../apps/chat/chatjs/core/chat/contracts.ts) receives typed SQL expressions for the outer chat ID and owner. Chat applies its own ownership restriction independently. | Project membership, exclusions from the sidebar and project filters. |

### Re-audit against the branch ownership checkpoint

| Measure | Previous | Current |
| --- | --: | --: |
| Non-schema plugin files importing `eveChat` | 3 | 0 |
| Schema files importing `eveChat` for foreign keys | 2 | 2 |
| Plugin file pairs targeting Chat's DB schema | 12 | 10 |
| All Chat installable to core file pairs, including plugin pairs | 508 | 508 |
| Distinct Chat implementation bindings | 28 | 28 |
| Board installable to core file pairs | 32 | 32 |
| Unapproved file pairs / symbols across both apps | 0 / 0 | 0 / 0 |
| Empty Chat files, including tests and configuration | 638 | 638 |

The [ownership check](../../packages/registry/src/ownership-policy.ts) limits plugin imports of `eveChat` and `eveConversation` to schemas. Foreign keys still count as implementation bindings. Projects dropped a file dependency and Image Gallery gained a supported API import while retaining its file query. Search exchanged one import for another. The empty starter still contains 618 JS/TS files and no optional plugin, integration or UI items.

**Evidence.** On a disposable PostgreSQL fixture with 12,000 chats and 12,000 text rows, the previous and new Search queries returned the same 21 rows in the same order, with identical field values. Both used the title and content GIN indexes and reported 156 shared buffer hits per warm run. This checks a selective query plan, with no production latency claim. Separate tests cover active-branch fallback, hidden branches, owner isolation and project history. Four PostgreSQL suites passed 51 tests. Eight installation cases covered empty Chat, isolated plugins, Board Search, combined selections and removal followed by reinstall. The packed CLI type-checked an external plugin using both projections and the history arguments.

**Remaining question.** Image Gallery still checks file keys against `eveFileReference` inside the branch transaction. This is the only remaining non-schema plugin import of Chat's DB schema. The [existing file operation](../../apps/chat/lib/db/eve-files.ts) opens its own transaction, locks the owner and checks one active file. Gallery needs a batch check inside its existing transaction. A future API could return the referenced subset of keys for that locked branch.

## Branch ownership and operator commands, 19 December 2026

**Reassessment.** Parallel Responses already receives authorized branches through [Chat's branch listing](../../apps/chat/lib/db/eve-queries.ts) and contributes ordered candidates through [branchGroups](../../packages/registry/src/plugins/parallel-responses/src/conversation/lifecycle.ts). The former server lineage reader and its group lookup had only test callers outside that pair. Removing them reduced the query module from 543 to 241 lines and removed a 198-line lineage module. [Logical response slots](../../packages/registry/src/plugins/parallel-responses/src/logical-response-slots.ts) now provide the only comparison projection. Tests exercise selected and background retries, edits, later turns and imported history through the running application's logical model.

| Concern | Chat owns | Plugin owns |
| --- | --- | --- |
| Reservation | [withConversationWrite](../../apps/chat/lib/db/owned-branches.ts) coordinates with deletion before a branch exists. Thirteen inline lock statements in Chat and two in Parallel Responses now use [one lock implementation](../../apps/chat/lib/db/eve-family-lock.ts). | Candidate order, intent hash, rejection metadata and group rows. Check the bound source under the same lock. |
| Reinstallation | [retiredBranches](../../apps/chat/lib/db/owned-branches.ts) exposes only retired branch and operation IDs for the supplied owner. | Check the source and each candidate in the statement that reads or updates the group. This also handles deletion while uninstalled. |
| Backfill | The optional [maintenance iterator](../../packages/registry/src/shared/chat/conversation-maintenance.ts) pages across accounts by branch ID. It ships only with consumers. | [Search's command](../../packages/registry/src/plugins/search/apps/chat/commands/backfill.ts) controls progress, failure reporting and shutdown. Search revalidates the session before and after snapshot I/O and under the write lock. |

### Re-audit against the composition checkpoint

| Measure | Previous | Current |
| --- | --: | --: |
| Non-schema plugin files importing `eveConversation` | 2 | 0 |
| Plugin schema files importing `eveConversation` for foreign keys | 3 | 3 |
| Chat installable to core file pairs | 509 | 508 |
| Distinct Chat implementation bindings | 28 | 28 |
| Board installable to core file pairs | 32 | 32 |
| Unapproved file pairs / symbols in either app | 0 / 0 | 0 / 0 |
| Empty Chat files, including tests and configuration | 638 | 638 |

Chat's 508 pairs include 396 plugin, 53 integration, 34 tool, 2 command, 1 agent and 22 other host pairs. The inventory now reports commands separately. The 28 distinct implementation bindings still include `eveConversation` for foreign keys. Plugins use 24, integrations four, tools one and commands one. The last two reuse `FileUploader` and `db` respectively. Agent and Board have zero under this policy. The cross-owner query moved into one explicitly authorized integration. It still requires the database schema.

**Limits.** [Command imports](../../apps/docs/reference/slots/server.mdx#maintenance-commands) are checked statically, including re-exports and same-plugin imports. A process with database credentials remains trusted. A scan can miss concurrent inserts behind its cursor. Live indexing and repeatable backfill handle that case. Commands run directly with a TypeScript runner. No CLI discovery or additional registration system was introduced.

**Evidence.** The packed external registry verified a command under another plugin ID and rejected both a direct scanner import and an indirect command import from client code. Twelve selected installation cases covered empty starters, isolated Search and Parallel Responses, Board Search, combinations, removal, reinstall and standalone EVE. Six suites passed 58 tests with disposable PostgreSQL, the EVE workflow schema and fixture sessions. Embedded PostgreSQL covered pagination across owners. The command exited successfully on an empty database and returned failure on an unavailable worker. No live provider accounts were used.

**Next review.** Search and Image Gallery join `eveChat` for titles. Projects correlates its history predicate with the outer chat ID and owner. Consider an owner-scoped title projection for the first two and passing the relevant columns to the history predicate for Projects. Preserve Search ranking and index use when evaluating the projection.

## Conventions, slots and APIs, 19 December 2026

The [composition guide](../../apps/docs/core/composition.mdx) describes the three questions a plugin author needs to answer. Registry dependencies distribute source. Each runtime still invokes its own typed bindings. This checkpoint compares the working tree with the conversation access checkpoint below.

| Author question | Current contract | Enforcement |
| --- | --- | --- |
| Where does the runtime find my code? | Next and EVE discover their own files. The [CLI entry list](../../packages/registry/plugin-entry.ts) has 20 plugin conventions. Eight contribute, eight provide and four override. | Generate the [entry table](../../apps/docs/reference/plugin-api.mdx#entry-points) from the same metadata as sync. Check host scope and exclusive ownership before writing. |
| When does the app call me? | Chat has 12 app-specific React slots, Board one. Both use the same three account, files and layout slots. Chat has 11 [server callbacks and predicates](../../apps/docs/reference/slots/server.mdx#slot-contracts). Worker hooks remain native EVE files. | Check callback names against `ChatServerIntegration`. Register installed contributions by ID, with project selection first on the server. Check Markdown math and Mermaid ownership separately at render time. |
| What can my code call? | The [API index](../../apps/docs/reference/application-apis.mdx) groups 103 named exports from 57 modules, including Board's `ThreadSearch`. Two additional exports are tool-only. Counts include types and slot exports, so the categories overlap. | Generate the index from the ownership policy. Type-check the Chat exports against an empty install. Test Board's mount with the Board Search fixture. |

### What changed for authors

- A plugin of any name can supply [project selection](../../packages/registry/src/plugins/projects/src/conversation/projects.ts). The provider owns membership, history filtering and deletion. Chat still owns the optional project ID, retries and transaction. Installing a plugin named `projects` alone activates nothing.
- [Target checks](../../packages/cli/src/authoring/target-imports.ts) inspect the proposed files in the target TypeScript project. They reject unknown application imports, undeclared item dependencies and client paths to protected server modules. They warn about reviewed implementation dependencies and missing typed mounts. Static scanning cannot prove that a wrapper renders, verify every runtime permission or establish trust in an item.
- Fourteen application modules and four tests now live under [lib/conversations](../../apps/chat/lib/conversations). Thirteen modules moved out of `lib/eve`, reducing its recursive source count from 120 to 107 in an empty app. The remaining module came from `lib/chat-after-create.ts`. The empty Vercel gateway and memory storage fixture grew from 637 to 638 files, 617 to 618 JS/TS files. The one extra file is the typed project registration. No optional plugin, UI or integration payload ships in those three registry directories.
- Match the CLI, registry and starter release. Descriptor version 3 covers metadata. The conversation import paths changed without aliases. Sync detects the old generated creation and submission imports when the new application modules are missing and stops before writing. Review the entry table, named exports, props and behavior when supporting another release. Run target checks and the customized installation fixture for each supported starter.

### Remaining coupling

| Ownership measure                             | Previous | Current |
| --------------------------------------------- | -------: | ------: |
| Chat profile files                            |    1,364 |   1,365 |
| Chat installable to core file pairs           |      509 |     509 |
| Plugin to core file pairs                     |      401 |     401 |
| Distinct implementation bindings across Chat  |       28 |      28 |
| Board installable to core file pairs          |       32 |      32 |
| Unapproved file pairs / symbols in either app |    0 / 0 |   0 / 0 |

No implementation binding disappeared or changed category. Plugins still use 24, integrations four and tools one. The tool's `FileUploader` type overlaps with an integration. The agent and Board have zero under this policy. The project-provider change removed a behavioral dependency on a specific plugin ID. It did not remove the membership queries.

**Verification.** All 48 installation cases passed. The [customized Chat fixture](../../packages/cli/test/customized-chat.ts) exercised moved mounts, Search, Feedback and Projects in the browser, a missing mount, protected edits, removal, reinstall and upgrade. The packed Board fixture replayed its worker and migration with Search and file viewers. The [external registry fixture](../../packages/cli/scripts/test-registry-authoring.sh) installed a read-only project provider under another ID, checked gateway replacement without changing the target and caught deliberately invalid imports. These are local tests with fixture data. They do not exercise live provider accounts. All 138 Chat visual checks and 74 docs browser checks passed.

**Next decision.** Review the last two non-schema plugin consumers of `eveConversation` separately. Parallel Responses needs branch lineage and recovery within a transaction. Search backfill needs a maintenance scan across owners. An owner-scoped request API should never confer the maintenance permission. Keep the remaining EVE modules in place until a concrete consumer needs a narrower operation.

## Conversation access, lifecycle and gateway roles, 19 December 2026

This checkpoint compares the working tree with the data ownership checkpoint below. Use file conventions where a runtime discovers an entry. Use ordinary named imports where an application enforces a shared decision. Put prompts, interface behavior and feature data in the plugin. The [authoring guide](../../apps/docs/plugins/build.mdx) applies those choices to an external plugin.

| Boundary | What changed | What stays with the feature |
| --- | --- | --- |
| Access | Chat checks [visibility](../../apps/chat/lib/db/branch-visibility.ts), [public projection](../../apps/chat/lib/conversations/shared-transcript.ts) and [owner-bound snapshots](../../apps/chat/lib/conversations/owned-snapshot.ts). [Account hooks](../../apps/chat/lib/eve/account-branch.ts) use the persisted initiator and root session. | Sharing contributes the public predicate and owns its route and dialog. Feedback checks the assistant message. Search owns ranking, retries and backfill. Both writers check the exact session under lock. |
| Lifecycle | [Request schemas](../../apps/chat/lib/conversations/contracts.ts) share validation. [Creation effects](../../apps/chat/lib/conversations/creation-effects.ts) schedule one root callback per successful request or one callback per bound fork. Recovery may replay callbacks. [Route resolution](../../apps/chat/lib/db/owned-chats.ts) distinguishes membership during creation from edits to a bound chat. | Parallel Responses owns candidate order and recovery. Projects owns membership rows. The plugin API describes idempotency and decline semantics. |
| Models | The [gateway defaults](../../packages/registry/src/gateways/defaults.ts) choose the guest model, with the fast role as fallback. The [server API](../../apps/docs/reference/slots/server.mdx#model-execution) distinguishes catalog lookup, direct generation, session resolution and ledger-backed execution. | Guest Chat limits requests, tools and output. Media, titles and follow-ups keep their existing purpose, pricing and eligibility. Accounting behavior was not redesigned. |
| Installation | UI registration determines whether attachment controls and connector settings exist. MCP still checks runtime availability. Credentials install [on demand](../../packages/registry/shared-items.ts). The [file integration](../../packages/registry/src/shared/chat/generated-files.ts) verifies current authority before sandbox access. | Tools depend on the shared item. Only its designated server adapter can import the low-level session lookup. |

### Re-audit

Run `bun architecture:inventory --check`. Count file pairs separately from unique (target module, exported symbol) bindings. The inventory measures static dependencies in the full reference apps. It cannot prove authorization or inspect arbitrary SQL.

| Metric | Before | After |
| --- | --: | --: |
| Chat plugin → core file pairs | 407 | 401 |
| Distinct core modules used by plugins | 111 | 110 |
| Plugin files importing the core schema / database client | 17 / 16 | 14 / 15 |
| Plugin files importing EveConversation outside schema definitions | 5 | 2 |
| Implementation bindings used by plugins | 59 | 24 |
| All Chat installable → core pairs | 515 | 509 |
| All Chat implementation bindings | 65 | 28 |
| Board installable → core pairs | 32 | 32 |
| Unapproved pairs / symbols in either profile | 0 / 0 | 0 / 0 |

Of the 59 plugin implementation bindings, 10 disappeared from plugin imports and 25 changed classification. Across all Chat consumers, 6 disappeared and 31 changed classification. Some bindings remain in use by a different role. No new implementation binding was added. The plugin inventory now has 87 application contracts, 20 framework APIs, 98 shared primitives and 24 implementation dependencies.

**Remaining coupling.** The 24 plugin bindings include database access, MCP result handling, guest transport, generated selections, auth, router types and UI helpers. Parallel Responses still needs conversation lineage and recovery state. The Search maintenance command scans branches across owners. These are the two remaining non-schema plugin files importing `eveConversation`. Integrations retain four implementation types (`AppModelId`, `ModelData`, `FileUploader`, `ReadonlyEveMessage`). Tools retain `FileUploader`, also counted under integrations. Agent code has zero implementation bindings. The 19 approved server-integration bindings have restricted callers. Board has zero implementation bindings under this policy.

**Scaffold cost.** The empty Vercel gateway and memory storage validation project contains 617 JS/TS files among 637 total files. It includes five new application modules for ownership, membership and visibility. It contains no files under `chatjs/plugins`, `chatjs/ui` or `chatjs/integrations`. The full Chat ownership profile grew from 1,360 to 1,364 files. These counts use different inputs.

**Evidence.** The [packed external registry](../../packages/cli/scripts/test-registry-authoring.sh) checks a plugin, EVE hook, tool, gateway and sandbox against a generated app, including the optional credentials item without MCP and the fast-role fallback. Installation checks covered the empty app, isolated plugins, a shared lifecycle, the full preset, removal and reinstall, media and workspace tools, Board Search and four standalone environments. Chat browser fixtures exercised 137 cases. Unit tests used local PGlite, worker and provider fixtures. These checks do not exercise a deployed worker, live provider billing or concurrent production traffic. Cross-app distribution and Board assembly remain deferred.

## Application contracts and data ownership, 19 December 2026

A plugin can change its tables and queries independently. Chat owns the decision about which branch is available to an owner and when a write can proceed. Keep that decision in an ordinary server module in the generated app. When authorizing a new import, decide whether the app promises its behavior, the caller accepts a dependency on the current implementation, or the code should remain private. A new documented operation needs a concrete caller, a negative test and an external consumer.

| Decision | Implementation |
| --- | --- |
| Read authorized rows | [`ownedBranches`](../../apps/chat/lib/db/owned-branches.ts) yields branch ID, chat ID, creation time and session ID for the authenticated owner's bound branches. Join it in the same statement. Search retains PostgreSQL ranking and highlighting. Gallery retains pagination and favorites. |
| Write feature-owned data | [`withOwnedBranch`](../../apps/chat/lib/db/owned-branches.ts) checks the exact branch and runs the callback in the same transaction. Feedback coordinates with family deletion. Gallery holds a shared row lock. Search locks the indexed branch for update. Follow-up Suggestions locks by session and inserts a unique claim before paid work. |
| Change app-owned data | [Title operations](../../apps/chat/lib/db/eve-title.ts) check that a title is still pending at write time. The plugin owns generation. Chat alone settles an unanswered fallback. A manual rename wins without changing recency during enrichment. |
| Check the boundary | [Import policy](../../packages/registry/src/ownership-policy.ts) classifies symbols at each use. The [inventory](../../packages/registry/scripts/ownership.ts) counts distinct target paths and exports per category. The [plugin API](../../apps/docs/reference/slots/server.mdx#owner-scoped-branch-data) describes the operations. A permitted implementation dependency can change between starters. |

### Measured against the file conventions checkpoint

| Metric | Before | After |
| --- | --: | --: |
| Chat plugin files importing `eveConversation` outside schema definitions | 11 | 5 |
| Plugin files importing any core schema export, including foreign keys | 21 | 17 |
| Plugin files importing the database client | 17 | 16 |
| Plugin → core file pairs | 406 | 407 |
| All installed → core file pairs in Chat | 514 | 515 |
| All installed → core file pairs in Board | 32 | 32 |
| Private pairs / symbols across both profiles | 0 / 0 | 0 / 0 |

The extra pair comes from Search importing the shared operation while retaining its join to `eveChat`. Five plugins changed their data access. The 407 Chat plugin pairs reach 111 modules. Deduplicating target path and export gives 57 application contracts, 20 framework API bindings, 96 primitives and 59 implementation dependencies. The old “permitted core” label conflated several categories. Reclassification alone removes no dependency.

Five non-schema files still import `eveConversation`. Sharing uses two for public reads and visibility changes. Projects includes creating and uncertain branches in membership checks. Parallel Responses needs the branch lineage and recovery state. Search backfill scans across owners. The three other imports declare foreign keys. Keep those access rules distinct. Sharing's direct visibility mutation is the next candidate for a guarded application operation. An import inventory cannot identify arbitrary SQL strings or prove runtime authorization.

The [external registry fixture](../../packages/cli/scripts/test-registry-authoring.sh) compiles both branch operations and both title operations against a generated Chat app. The 64 focused tests passed. PGlite exercised actual plugin queries, rollback, isolation, deletion, claim replay, title races and search ordering. Ten installation checks passed, covering an empty selection, the five affected plugins in isolation, shared and full compositions, Board Search, and the retained-schema removal and reinstall fixture. These tests use a local database and fixture inputs. They do not simulate production lock contention or certify compatibility across releases. The deferred cross-app distribution and Board assembly decisions remain unchanged.

## File conventions and application interfaces, 19 December 2026

This pass follows `a51748c53`. Earlier sections below describe the layouts at the time of each audit. Use the [generated entry reference](../../apps/docs/reference/plugin-api.mdx#entry-points) for the current contract.

| Question | Result |
| --- | --- |
| What registers automatically? | Next discovers routes and EVE discovers agent files. ChatJS wires exact paths relative to the plugin root. Eleven entries moved into `auth/` and `conversation/`. Unrelated nested files remain ordinary imports. The CLI rejects retired names before writing registrations. |
| How are contributions combined? | The [convention table](../../packages/registry/plugin-entry.ts) distinguishes eight additive entries, seven providers and four overrides. Providers and overrides have exclusive owners. Navigation and sign-out decline with `false`. Creation and submission return an explicit outcome. The app owns fallback. |
| Who renders the control? | [Chat](../../apps/chat/integrations/chat/slots.tsx) supplies render functions for sidebar actions, message actions and settings links. Search owns the shortcut and dialog, Chat owns the trigger and navigation. Feedback owns query, vote and retry state, Chat owns the buttons. Projects, composer extensions and file viewers retain component slots. |
| What can be customized? | Preserve the typed imports from `integrations/<domain>/slots` and mount them in any component. The [packed fixture](../../packages/cli/test/customized-chat.ts) changes Search’s accessible name and replaces Feedback’s controls with text buttons. The browser exercises both controls and Projects after installation and reinstallation. |
| What did generated source reveal? | Generic plugin filenames `server.ts` and `models.ts` caused the installer to retarget unrelated imports in the combined Chat installation. The chosen paths `auth/provider.ts`, `conversation/lifecycle.ts` and `conversation/turn-models.ts` avoid those collisions. Keep testing installed combinations. |

### Import inventory

| App | Files | Installable | Core → installed | Installed → core | Between installed items | Private pairs / symbols |
| --- | --: | --: | --: | --: | --: | --: |
| Chat | 1,363 → 1,359 | 326 → 322 | 63 | 520 → 514 | 58 | 0 / 0 |
| Board | 327 | 21 | 7 | 32 | 7 | 0 / 0 |

The two reference profiles pass `bun architecture:inventory --check`. In the detailed inventory, Chat’s installed sources import 138 core modules. Plugins alone account for 406 edges to 109 modules. Deduplicating by target path and export gives 132 permitted core bindings and 96 primitive bindings for plugins. Board plugins have 13 edges to six modules. These figures describe usage at this revision. A permitted binding does not automatically carry a public compatibility promise.

The next decision is which of those imports need documented behavior and external consumer tests. In particular, separate supported application operations from permitted database access. The cross-app distribution and Board capability assembly proposals are deferred.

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
    chatjs/ui/          chatjs/shared/       ← shared items, installed on demand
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
- **Exclusive lifecycle entries** are separate. Chat owns the default [submission](../../apps/chat/lib/conversations/single-turn.ts) and [creation](../../apps/chat/lib/conversations/single-creation.ts) paths. An explicit decline permits fallback. A handled result or thrown failure must never submit a second time.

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

Similarly, [shared web config](../../packages/web/next/lib/config.ts) checks the literal Parallel Responses ID, and [Chat project selection](../../apps/chat/lib/conversations/project-creation.ts) recognizes Projects. Keep the application-owned project identity and authorization rules explicit. Move feature-specific settings out of shared web code as real consumers need them. Introduce a distinct distributable name only if external authors need multiple variants. Avoid a new general plugin framework.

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

## Re-audit of scoped operations and optional UI

Baseline `a0682e06a`. Installation resolves sources and slot ownership. The generated application uses static imports, typed callbacks and EVE discovery. An available host mount, a selected provider, a configured credential and an authorized request are four different facts.

| Integration | Requires | Contributes | What can vary | Runtime authority | Failure | Removal |
| --- | --- | --- | --- | --- | --- | --- |
| Image Gallery and Viewer | Both install the shared image modal. Gallery requires Chat. | Gallery navigation and favorites, or a viewer action | The two features install independently. Board can use Viewer. | File access and favorite writes use the caller's scope. | Each view handles failed image loads and downloads. | Another consumer or a local edit keeps the modal. Schema inputs survive. |
| Turn model picker | A starter with the turn model mount | One `conversation/turn-models.ts` provider | A third-party picker can own the same slot. | The app still checks permitted models. | Conflicting owners block installation before writes. | Chat falls back to single-model selection. |
| AI Titles | Chat creation and the configured title model | An after-create callback | The app resolves an auxiliary model lazily. The feature owns the prompt and limits. | The owner and branch are bound on creation. Both checks and writes respect a newer manual title. | The app settles a fallback even if generation fails. | New conversations keep the fallback. Existing titles remain. |
| Follow-up Suggestions | A completed root account turn | A native EVE hook and suggested actions | Model choice stays in feature config. The app wraps paid execution. | Claim by event and session/turn under the owned branch. Recheck the branch on save. | A lost claim or model failure leaves the answer intact. A crashed claim is never retried automatically. | No new suggestions. Schema inputs remain available for reinstall. |
| Research reports | A selected workflow at the declared address. Chat publication also needs storage. | Native hooks, a Chat renderer, composer control and protected lookup, or a Board reply | The workflow runs independently. Each app owns its destination. | Recheck the principal, session, call and path. Bind Chat reads to the active owned branch. Recheck Board's authenticated thread. | A failed publication leaves the Markdown result. A settled hook cannot rewrite it. | The worker remains. Chat can find already published files after reinstall. No automatic backfill. |
| Model accounting and media | An authorized model attempt or tool call | A metered model and optional billing provider, or an explicit tool receipt | Gateways own model construction and provider processing. Media stays with its consumers. | Authorization precedes execution. Debit and settlement share a transaction. | Streaming cancellation releases the reader. A failed media save can still report known costs. | Usage tracking can run without Credits. Media helpers leave with their final consumer unless edited. |

### Import review

The source comparison counts plugin directories with at least one matching import, excluding tests, visual fixtures and catalog files. Counts overlap. The new directory is Research reports.

| Import group               | Before | After |
| -------------------------- | -----: | ----: |
| Plugin directories         |     23 |    24 |
| Application integrations   |     19 |    19 |
| Optional shared components |     14 |    15 |
| Database modules           |     12 |    13 |
| EVE application modules    |      8 |     7 |
| Agent configuration        |      2 |     2 |
| Other plugins              |      1 |     0 |

The extra database consumer resolves an owned branch session for a saved report. Projects, Feedback and Search keep feature queries and use shared ownership helpers. Sharing uses branch visibility. Credits owns its accounting tables and runs inside the application's settlement transaction. The two configuration readers use their feature settings. Keeping these operations local avoids a second database API around every query.

The [entry conventions](../../packages/registry/plugin-entry.ts) now describe 9 contributions, 8 providers and 4 overrides. The added entry is `tool-ui.ts`. The inventory found zero private imports or private symbols across both installed profiles, with no stale exceptions. That check covers source boundaries. It cannot prove authorization or publisher integrity.

### Evidence and limits

- Create and CLI fixtures cover external picker conflicts, transitive source explanations, copied workflow rejection and external tool UI registration. A raw shadcn install lacks the publisher receipt required to enable a pinned integration. Review local edits before reinstalling from a known source.
- Packed installs cover empty Chat and Board, shared viewer source edits, removal in both orders, full-app parity, provider replacement, Board replay and an EVE-owned workflow surviving report plugin removal and reinstall. The native evaluation runs EVE with fixture model responses.
- Browser fixtures cover Create on desktop and mobile, Gallery, tool selection, research progress, protected download presentation and read-only fallback. PGlite exercises durable accounting. A second test runs the actual file reservation, deletion lock, upload and retrieval code against migrated PGlite and the in-memory Files SDK adapter. It verifies that publication replay preserves the first bytes, owner and branch mismatches fail, and removing the reference blocks later lookup. The locked query now supplies the storage lookup directly so storage never waits on a second connection while holding the first.
- These checks do not exercise a paid provider, a deployed Board thread or a production object store. The next end-to-end check is a real report generated in one branch, reopened after reinstall, then requested from another account and branch. See [report delivery](../design/portable-agent-capabilities.md) for the lifecycle and partial delivery limits.

## Re-audit of operation boundaries and generated projects

This pass compares against the scoped operations above. The application still uses conventions, typed slots and ordinary imports. The changes introduce no runtime container, testing SDK or new registration mechanism.

| Boundary | What a plugin can substitute | What the installed application must prove |
| --- | --- | --- |
| [AI Titles](../../packages/registry/src/plugins/ai-titles/apps/chat/generate-title.ts) | The message and three title methods. A settled title skips model resolution. | The owner and branch stay bound. A concurrent manual rename wins at the write. |
| [Follow-up Suggestions](../../packages/registry/src/plugins/followup-suggestions/apps/chat/suggest-for-turn.ts) | A claim returns nothing for a duplicate or supplies generation and persistence for one completion. The decision tests need zero module mocks. | The database claim precedes metered execution. Authorization runs before spending and persistence rechecks branch ownership. A failure leaves the answer usable without a second paid attempt. |
| [Research Reports](../../packages/registry/src/plugins/research-reports/src/publication.ts) | A sandbox, destination check and send function. Both applications use the same path, size and outcome policy. | Chat checks a current account at both events and verifies the file reference on read. Board revalidates the authenticated thread. Workflow acceptance can precede delivery. See [publication outcomes](../design/portable-agent-capabilities.md#publication-outcomes). |

### Remaining coupling

Across 24 plugin directories, 19 consume application integrations, 15 import shared components, 13 use database modules and two read agent configuration. These counts overlap. No plugin imports another plugin's implementation. The number importing an EVE application module rose from seven to eight. Research Reports now calls the public `currentAccountOwner` API instead of implementing the Chat gateway identity rules. The external author fixture accepts that API and rejects an aliased re-export of private `requireAccountSession` from the same file.

Search and Gallery ignore child events before looking up a branch. Projects can resolve a child to its root for instructions. Unifying those eligibility checks would change behavior. Board's on-demand suggestion claim is tied to member and source revision. Chat's automatic claim is tied to the completed turn. Both share the suggestion model and validation. Title generation remains auxiliary. Only the repository shares a fixture model between the title and suggestion tests.

### Distribution

The previous Chat template copied 91 unit tests, one browser test, two helpers and two runner configurations. Electron copied eight test files. The new [distribution filter](../../packages/registry/test-source.ts) omits test sources from templates and authored registry items. The CLI also omits runner dependencies and suite commands. The web projects keep `test:types`. The Board repository integration keeps its local sandbox and no longer installs a fixture-reading tool.

In the packed OpenAI gateway fixture with in-memory storage, the empty Chat app had 524 JS and TS files including configuration before the harness added probes. No tests, optional plugins, shared plugin files or plugin UI were present. This count excludes dependencies, hidden build directories, vendor files and harness probes. It uses a different configuration from earlier footprint figures. The shared web host still recognizes Playwright environment flags used by external browser checks. Publisher-supplied JSON and files already in a user's project are outside the authoring filter.

### Verification and limits

- The ownership inventory found zero private imports, private symbols, unresolved files, unclassified imports or stale exceptions in the Chat and Board profiles. These are static checks. They cannot establish runtime authorization.
- The reference Chat suite passed 1,130 tests across 182 files. It exercises the real SDK with fixture models, migrated PGlite databases and an in-memory storage adapter. The CLI and registry unit suites passed 485 and 293 tests respectively. Seven installation type checks covered empty, isolated and combined selections.
- The packed authoring fixture rebuilt the built-ins after adding test and fixture sources to a copy. Published targets stayed unchanged. Nine packed scenarios passed. They covered empty Chat, Desktop, Projects, Follow-up Suggestions, AI Titles, Board replay, standalone and Chat coding presets, report removal and reinstall with the worker intact, and full installation parity through sync and provider replacement.
- Two Chromium fixtures checked report rendering and download presentation. Two native EVE evaluations covered completion and cancellation with fixture responses. No paid model, deployed Board thread or production storage was used. A live cross-account and cross-branch download check after reinstall remains the highest-value integration check.
