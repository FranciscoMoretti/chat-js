# Practical lint policy

The repository follows the pinned Ultracite Oxlint defaults for core JavaScript/TypeScript, React, Next.js, and TanStack. The root configuration is `oxlint.config.ts`. The Chat app uses `apps/chat/oxlint.config.ts` and the CLI installs `packages/web/starter/oxlint.standalone.ts` in generated web apps. Rules disabled by those presets stay disabled. There is no separate enable-all restriction list. The TanStack preset supplies Query rules and scoped Router defaults. This does not require applications to adopt TanStack Router.

Type-aware linting includes `ultracite/oxlint/typed-javascript` after core. This restores eight checks for JavaScript, including unsafe assignments and member access in Board's JSDoc-typed Git helper. Fixes that would insert TypeScript syntax into JavaScript stay off.

The repository uses both Bun and Vitest. Enabling the Vitest preset would apply Vitest-specific conventions to Bun tests.

`bun lint` runs `bun lint:playwright` as a separate Oxlint pass. It uses Ultracite's Playwright plugin with nine rules for test correctness, including focused tests, debugger pauses, missing awaits and assertions that should retry. Chat shares the `.e2e.ts` suffix with Vitest database tests, so the pass selects files that import Playwright. Site uses `tests/*.spec.mts`. The plugin stays in the monorepo's development dependencies.

## Preset behavior

- Set `env: core.env` in each Oxlint config. Oxlint does not inherit the preset's browser globals through `extends`. Without them, `no-eval` misses `window.eval` and `no-implied-eval` misses string timers.
- Separate JSDoc parameter names from their descriptions with a hyphen, as in `@param ownerId - Account authorizing the request.`
- The TanStack preset disables `sort-keys` because callback property order can affect type inference.
- The core preset allows empty functions in tests. It disables `promise/prefer-await-to-then` globally and skips arguments in `unicorn/no-useless-undefined`.

## Repository configuration

EVE discovers tool IDs from filenames. The root config exempts five Board tools from `unicorn/filename-case`, and the Chat config exempts `deepResearch.ts`. The web starter lists the exact install paths for both layouts, including overrides that disable EVE defaults. Keep these lists explicit. All other rules apply to those files. The pinned Oxlint reports filename diagnostics at offset zero, where inline suppression comments do not work.

The formatter retains `sortImports: false` in the root and standalone-app Oxfmt configurations. Formatting must preserve module evaluation order. Named bindings can still be arranged through deliberate source changes when their semantics are understood.

## Source exceptions

Keep a source exception only when its rule is enabled and the affected framework, external API, or intentional test contract requires it. Give the smallest useful scope and explain the concrete reason beside the directive. A passing lint run checks the active rules; it does not certify an exception's rationale.

Remove disabled rule names from mixed directives while preserving the remaining rules and their targets. Remove empty disable/enable comments. Retain behavioral fixes already made during the earlier cleanup; changing lint policy does not undo those improvements.

Stock defaults permit native async/await, optional chaining, named exports, object spread, and ternary expressions. These constructs do not need the previous policy's suppression comments. This does not relax independently enabled Promise safety, type safety, or React correctness checks.

## Generated source

Oxlint and Oxfmt exclude library-installed `components/ai-elements` and `components/ui`, but keep their local `extra/` wrappers, `*.test.*`/`*.spec.*` files, and `__tests__/` directories checked. The CLI owns registrations in `chatjs/generated/*.ts`. Their emitters and authored feature implementations stay in scope. Shared modules mounted into Chat are checked at their installed paths where imports resolve. Type checking still covers excluded TypeScript files.

Ultracite's inherited exclusions cover standard generated names (`*.generated.*`, `*.gen.*`, and `*.auto.*`), generated directories, framework build output, `next-env.d.ts`, and lockfiles. Oxfmt also excludes Drizzle's generated migration metadata; authored schema and migration logic remain checked.

CLI emitters must not recreate obsolete suppressions. Generated registration modules preserve their public bindings, initializer order, and existing value/type export layout. Only exceptions required by an enabled rule are emitted.

Edit registry modules at their canonical source and regenerate installed copies. Keep root and standalone lint/format configurations aligned so freshly scaffolded applications use the same policy.

## Verification

Run `bun run ultracite doctor` after changing presets or tool versions. Run `bun test ./scripts/lint-config-policy.test.ts` to check the effective rules, including browser globals in the web starter.

Run `bun lint`, `bun test:types`, and the relevant tests after code changes. Use the repository's UI verification workflow for rendered changes. Generator changes also need focused generation/scaffold tests and installed-output parity checks.

Count suppression memberships, diagnostics, and reviewed exceptions separately. One comment can name multiple rules or cover multiple findings; none of those counts is a bug count.

## Ultracite 8.4.0

Keep Oxlint and Oxfmt as the provider. The [8.4 Bun provider](https://github.com/haydenbleasel/ultracite/releases/tag/ultracite%408.4.0) requires Bun 1.5 or later and omits JSDoc rules. CI pins Bun 1.3.1. Use `bun lint` for the repository checks and `bun format` for formatting.

The Turborepo preset adds no rules to Oxlint. Review environment reads against the task that uses them in `turbo.json`. Include variables that change cached outputs in `env`. Board and Chat builds run deployment migrations and check the workflow backend, so both must run even when their inputs match a previous build. They use `cache: false` and pass through their build settings.

## Ultracite 8.3.2 audit

The upgrade from 8.0.0 pairs Oxlint 1.98.0 with oxlint-tsgolint 7.1.2000 and Oxfmt 0.83.0. We removed the migration exclusions for Board routes, Factory integrations, worker dependencies, config, proxy and scripts. The initial check with that scope reported 896 diagnostics, including 782 in Board. Formatting affected 95 files. Counts include installed copies where applicable.

Eight obsolete `unicorn/no-useless-undefined` directives were removed. React refs and mocks retain their explicit arguments. See [Ultracite #851](https://github.com/haydenbleasel/ultracite/issues/851) and the separate [synchronous catch report](https://github.com/haydenbleasel/ultracite/issues/854).

The upgrade added 19 single-line exceptions. Each carries a reason at the call site.

| Rule | Count | What requires the exception |
| --- | --: | --- |
| `no-await-in-loop` | 2 | The Board proxy reads bounded chunks and cancels the reader on overflow. |
| `no-await-in-loop` | 4 | Git push bounds uploads, waits for trees, chains signed parent SHAs and updates refs in order. |
| `no-await-in-loop` | 2 | Multipart Board replies retry the current part before appending the next. |
| `no-await-in-loop` | 4 | Delivery and lease acquisition each need a result before retrying with backoff. |
| `no-await-in-loop` | 4 | Board channel pagination needs each cursor. Local startup checks worker readiness before probing Board and backing off. |
| `eslint/func-style` | 2 | EVE requires named async declarations for Board’s top-level workflow and step. The compiler rejects arrow functions. |
| `react/hook-use-state` | 1 | `useLatestDispatchers` needs one lazy instance per mount. It never calls a setter. |

In a React hook, `const [instance] = useState(() => new Store())` triggers `react/hook-use-state`. Follow [Oxlint #27310](https://github.com/oxc-project/oxc/issues/27310) for a missing-setter option.

Run `bun test ./scripts/lint-config-policy.test.ts` to verify preset parity and Board coverage. The packed CLI Board test in `packages/cli/test/gateway-selection.test.ts` runs the generated app's own lint command, including its EVE tools and report hook.

## Historical audits

The earlier enable-all campaign and its issue inventory are historical evidence, not the current rule contract or a requirement to re-enable stock-disabled rules. See [cleanup history](oxlint-cleanup-progress.md), the [module declaration audit](oxlint-unambiguous-721.md), and the [ternary audit](oxlint-prefer-ternary-807.md) for their original scope and validation. Review remaining exceptions against the current configurations.
