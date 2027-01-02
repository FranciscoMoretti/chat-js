# ChatJS Agent Instructions

## Repository

- Use Bun for packages and scripts.
- Apply the [design principles](apps/docs/core/architecture.mdx#design-principles). Before adding a setting, identify its owner and check whether the runtime or an installed provider already supplies it. Evaluate each change from the perspective of a developer adopting and customizing the generated app.
- Edit registry source in `packages/registry/src` and app-owned code in `apps/`. Never edit disposable [mirror files](packages/registry/mirror-manifest.json). Follow [registry development](packages/registry/DEVELOPMENT.md#sources-and-ownership).
- Run `bun lint`, `bun test:types`, and the relevant tests before handing off code changes. Do not run a production build merely to type-check.

## Project configuration and releases

- Share starter capabilities, defaults and selection changes between Create and the CLI through `packages/registry/`. Test both paths in `scripts/create-parity.test.ts`. Keep preview state out of the installed recipe.
- For [model policy changes](apps/docs/customization/models.mdx#switching-gateways-during-setup), test switching gateways with the app active and inactive. Verify the packed starter reads conversation restrictions from `lib/model-policy.ts` and keeps them out of worker options and `package.json`.
- When an optional feature adds or changes visible application UI, define its Create preview acceptance test before implementation and confirm it exposes the missing behavior. Verify enabling and disabling the feature changes the actual preview, or opens a representative scene using the installed UI with local fixtures. A screenshot of the selection checkbox alone is insufficient. Keep simulated data and actions in the Create preview.
- Apply the [dependency rules](apps/docs/reference/plugin-api.mdx#storage-and-installation) through [the shared traversal](packages/registry/installation-graph.ts). Never infer a registry source from a required plugin ID.
- Use [develop-plugin](.agents/skills/develop-plugin/SKILL.md) for plugin work and [release-chatjs](.agents/skills/release-chatjs/SKILL.md) for matched CLI and registry betas.

## Integration architecture

- Follow the [native capability boundary](apps/docs/core/architecture.mdx#native-capabilities-and-application-plugins). Delegate installation, discovery, setup and execution to EVE. Justify local substitutes. Keep native source identical across distributions and verify recipe replay separately from service setup.
- Apply the [participation principle](apps/docs/core/architecture.mdx#design-principles) to local and hosted agents. Identify what the native client cannot do before adding a CLI command or runtime-specific dispatch. Follow the [shared worker boundaries](apps/docs/core/architecture.mdx#how-a-request-reaches-the-agent). Keep app permissions, data and credit decisions in the owning app. Use scoped operations from a connected worker and keep workflow setup and erasure on the worker. Verify that disconnecting one app denies its operations while independent channels still work.
- Test ordinary shadcn JSON alongside ChatJS items, regardless of publisher tooling. Require no ChatJS metadata or adapter for standalone EVE. Verify the worker before adding an enhancement, after removal and after reinstall.
- Declare, explain and test starter conflicts, trust and identity restrictions in shared application policy. Check starter support, installed sources, configuration and runtime authorization separately. Publisher trust grants no runtime access. Create must never execute publisher code. Keep authoring code out of discovery and generated apps.
- Use the same [public contracts](apps/docs/reference/plugin-api.mdx) for built-in and external items through installation, registration and execution. Extend the contract first if needed. Follow [file discovery](packages/registry/DEVELOPMENT.md#file-discovery) for `item.ts`, source and app variants. Never add a parallel registration list.
- Regenerate catalogs and mirrors with `bun demo:sync`. Run `bun demo:check` and the [packed authoring check](packages/registry/DEVELOPMENT.md#change-a-plugin-contract). Cover new integration points with an external registry fixture.

## Plugin architecture

- Follow [Slots and APIs](apps/docs/core/composition.mdx). Explain what the existing mechanisms cannot express before adding one. Use the runtime's native bindings and derive slot ownership from [declared entries](apps/docs/reference/plugin-api.mdx#entry-points).
- Default-export one contribution per fixed plugin entry. For [named slot modules](apps/docs/reference/slots/client.mdx#named-slot-modules), export one component per matching app slot. Keep app mounts in `integrations/` and single-model defaults in Chat. Let the builder infer plugin IDs, app targets from variant folders and [schema paths](apps/docs/reference/plugin-api.mdx#storage-and-installation). Keep explicit app constraints on app-specific code under `src/` alone. Follow the [variant rules](apps/docs/plugins/build.mdx#supporting-multiple-apps) and the [native tool UI contract](apps/docs/reference/plugin-api.mdx#native-tool-ui).
- Keep optional files, result formats and naming in the item. Install [shared source](packages/registry/DEVELOPMENT.md#shared-source) only with its consumers. Avoid host branches on plugin IDs. Plugins must never import private app code or `chatjs/generated/`.
- Document requirements, contributions, interchangeable providers, authority, failures and removal. Specify [slot behavior](apps/docs/reference/slots/server.mdx#slot-contracts), including order, defaults, conflicts and transaction boundaries.
- Bind owner, branch and transaction once when known. Scope paid work to the authenticated user and claim the event before execution. Recheck mutable access on writes and keep transactions out of deferred work. A settled EVE hook may publish independently but cannot rewrite saved output.
- Prefer static imports. Follow the [module loading rules](packages/registry/DEVELOPMENT.md#module-loading). Verify discovery without credentials and exercise the configured operation separately. For web starters, check the empty app as well as the reference app.
- Keep transport parsing and API binding in the integration. Keep feature decisions callable with minimal inputs and [test them in isolation](apps/docs/plugins/build.mdx#test-an-operation-in-isolation) with ordinary TypeScript objects. Share repository-only fixtures when multiple tests need them.
- Use feature-specific typed outcomes when callers take different actions or report different diagnostics. Surface unexpected failures at the owning boundary. Never expose authorization details or repeat paid work to recover an optional enhancement.
- Run `bun architecture:inventory --check` and review new dependencies and unnecessary exceptions. Follow the [installation checklist](apps/docs/plugins/build.mdx#verification-checklist) for empty and isolated installs, removal, reinstall and safe rendering of saved results.

## Agent guidance

- Repository rules follow [agents.md](https://agents.md/) and live in `AGENTS.md` files. The nearest file in the directory tree adds to or overrides this file for its subtree.
- When a public convention changes, check the [release boundary](apps/docs/reference/plugin-api.mdx#release-compatibility), the CLI’s own guidance and the starter README. Verify them in the generated project.
- Keep repo instructions (`AGENTS.md` and `.agents/`) out of generated starters. Only install EVE runtime skills selected for the project. Never remove a developer’s own instructions or skills.
- On-demand workflows live in `.agents/skills/<name>/SKILL.md` and follow the [Agent Skills specification](https://agentskills.io/specification).
- Prefer concrete code and evidence over high-level advice. Keep communication concise.
- Remove unused code rather than preserving compatibility aliases or dead exports.

## Testing

- Keep maintainer tests, runner configurations, test dependencies, fixtures and example evaluations out of generated projects and published registry items. Verify the packed CLI output for every affected starter. Preserve project type checks and leave existing user tests untouched.
- Use the [strategic-testing](.agents/skills/strategic-testing/SKILL.md) skill when deciding whether to add or change tests.
- Before changing any component, page or style, follow [making-ui-changes](.agents/skills/making-ui-changes/SKILL.md), including same-change capture coverage and visual verification.
- When a registry tool in `packages/registry/src/tools/<id>/item.ts` declares a `rendererExport`, it must ship a `src/renderer.tsx` exporting it and a co-located `renderer.visual.tsx` browser test that renders it in every state in one snapshot. The `registry-coverage` unit test enforces this; run `bun run check` in `packages/registry` to verify types, unit, and visual tests.

## Reference app visual coverage

- When changing `apps/chat` routes or page states, including changes made through canonical registry source, update the corresponding capture in `packages/chat-visual-tests/pages`. Follow [the suite instructions](packages/chat-visual-tests/AGENTS.md); this maintainer suite stays outside scaffolded apps.
