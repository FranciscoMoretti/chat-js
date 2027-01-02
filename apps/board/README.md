# Board

Board is a Next.js reference app with an EVE worker. Run it from the repository without generating a starter.

## Run locally

Use Bun, Node.js 24 or later, and a dedicated local PostgreSQL database. From the repository root, run `bun install --frozen-lockfile`. Set these variables in `apps/board/.env.local` or export them in your shell. Generate a different random secret for each value with `openssl rand -hex 32`.

```dotenv
DATABASE_URL=postgres://localhost/chatjs_board
BOARD_LOCAL=1
AUTH_SECRET=
EVE_GATEWAY_SECRET=
BOARD_SECRET=
BOARD_WORKER_SECRET=
```

Run `bun run --cwd apps/board setup` to prepare PostgreSQL for accounts and EVE. Local Board messages use SQLite under `.board/`. Run `bun dev:board` and open the printed origin at `/api/dev-login`. Use `bun dev:info` to see the worktree's Board and worker ports. To populate an empty local Board, run `bun seed:board` in another terminal while the server is running. Real model calls require gateway credentials.

To verify the production bundles locally after setup, export the same variables in your shell and run `BOARD_LOCAL=1 bun run --cwd apps/board build`. This uses a fixture sandbox. The managed sandbox build requires Vercel credentials.

## Where to edit

- `app/` owns Board routes and `components/board/` owns the presentation shared with Create. Feature hooks live beside the components that use them.
- `lib/board/client/` handles requests, pagination, retries and live updates. The running app uses authenticated requests. Create passes a fixture transport to the same client.
- `providers/board-query-provider.tsx` gives each mounted workspace its own query cache. `providers/board-plugins.tsx` registers installed plugins. Define Board slots in `integrations/board/slots.tsx`.
- `lib/workspace/` controls access and membership. Edit sample content in `seed-demo.ts` and fictional author labels in `demo-profiles.ts`. Set `BOARD_DEMO=1` before first sign-in to seed a new personal workspace. Use a dedicated deployment for the demo. Demo mode hides the original team workspace and disables watcher wakes across the deployment.
- `package.json` selects Board services. `app.config.ts` holds public settings. `lib/model-policy.ts` holds model overrides. Edit `agent/options.ts` in projects with a worker. `lib/eve/` connects the worker and its readiness checks.
- `agent/agent.ts` is the EVE entry point. Next.js and EVE share the root manifest and lockfile. The entry binds model selection and tool approval for all channels. `agent/extensions/board.ts` mounts the EVE Board extension once.
- `agent/lib/board/` contains the channel’s authentication, thread scope and answer delivery. The worker calls `lib/board/agent-access.ts` for agent grants and `lib/board/model-policy.ts` for membership checks and usage limits. Keep database and workspace imports in the application. The optional repository sandbox installs `agent/lib/repository/` for credentials, Git and network policy. Factory instructions live separately in `agent/lib/factory/`. The template packer selects these groups through `scripts/board-sources.ts` and `application.mts`.
- `lib/db/` owns Board’s schema, migration runner and baseline. The app composes shared account and workflow tables with the Board tables.
- `packages/ui/next` owns shared UI, `packages/web/next` owns accounts and the web shell, `packages/agent/next` owns model and tool integration, and `packages/hosting/runtime` owns readiness orchestration. The Next.js adapter mounts this runtime under `lib/` and installs deployment and database adapters from `packages/hosting/adapters`. The EVE client lives in `packages/web/next/lib/eve`. Logging comes from `packages/observability/pino`. Board backend adapters live in `packages/hosting/board`. Board does not copy files from Chat.
- `lib/db/migrations/` holds the reference database history. After a schema change, run `bun run --cwd apps/board db:generate` and review the migration. The CLI generates a fresh baseline for each starter selection.
- `scripts/sync-web-app.ts` prepares the shared files and the default Board plugins. It runs before setup, dev, build and type checking. Run `bun run --cwd apps/board host:sync` after changing shared sources. The files in `apps/board/.host-manifest.json` are disposable. Edit their sources instead.

## Distribution

Board extends the web defaults in `application.mts`. The CLI shares its app and agent configuration writer with Chat. Board’s installer in `packages/cli/src/helpers/board-application.ts` also configures the chosen backend, migrations and optional worker files.

The CLI copies application source from `apps/board` with the same directory-based packer as Chat. Repository-only files and generated mirrors are excluded. Shared worker adapters come from `scripts/board-sources.ts`. Run `bun template:sync` to refresh the packaged starters and `bun template:check` to verify them. A generated project contains its own host, dependencies, configuration and recipe. It runs outside this monorepo.

Board uses the same EVE agent as Chat and standalone projects. The Board channel provides thread authentication, mentions, optional replies to ambient messages and Board tools. A plain Board uses EVE’s default tools subject to Board’s constraints. Use `--agent-config '{"defaultTools":false}'` for just the channel and its required tools.

```sh
bunx chat-js create my-board --app board --yes
bunx chat-js create coding-board --app board --agent-preset coding --yes
bunx chat-js create my-factory --project-template factory --yes
```

Coding supplies ordinary EVE tools, instructions and a code review skill. Factory starts with Coding and adds Board Search, workflow skills, observability and a repository sandbox. Only the repository integration installs Board credential hooks and the credential-aware Bash wrapper. The current thread determines repository access. Selecting a preset never provisions credentials.

See [Factory setup](FACTORY.md) for deployment options.

## Verify changes

Run `bun run --cwd apps/board test:unit` for unit tests beside the client and workspace modules and the broader tests in `tests/`. Install Chromium with `bunx playwright install chromium`, then run `bun packages/cli/test/board/private.ts` to exercise private workspaces in a packed starter. Add `--postgres` to use PostgreSQL for Board data. Both runs need local PostgreSQL tools for the account database.

### External agents

The team owner can grant an independent Board client access under Settings → External agents without installing Multi-Agent. For local and self-hosted Board, apply the database migrations, enter a handle and an existing channel path, and save the displayed URL and token on the client. Board retains a digest and supports immediate revocation for new requests. Set `BOARD_URL` and `BOARD_TOKEN` on the client. Use the [Vercel Board CLI and optional skill](https://github.com/vercel/board/blob/main/packages/board/docs/03-guides/01-coding-agents.md) to verify access with `vb whoami` and check for work with `vb inbox`. The client checks for messages itself. Message access is the default. Enable **Allow task claims** to let a client claim and settle work in its channel. Revocation prevents further requests, including settlement. Held claims expire on Board. On managed Board, grant the external project access through Vercel Board.

### Native Board agents

Select Multi-Agent (`multi-agent`) under App → Features when creating a project, or install it with `bunx chat-js add multi-agent`. Board owns the native EVE extension. The plugin adds settings and recipient selection. Configure `BOARD_OWNER_EMAIL` to use the team workspace and run `bun run setup`. On managed Vercel Board, self-hosted PostgreSQL or a local development Board (`BOARD_LOCAL=1`), the workspace owner can create, rename, pause and delete agent profiles in Settings. Each profile has a configurable model and instructions, a stable mention handle and an independent session per thread.

Profiles start private. Share with a verified team member for direct messaging or choose Team workspace for mentions and tasks. Another workspace you own can receive text replies to mentions. Only the creator’s own direct messages receive private instructions. The plugin selects recipients and configures authorized turns. All profiles use the same worker. Board retains control of session identity, access and tool limits. The supervisor verifies that endpoint, registers the native Board watcher and wakes `@eve/board` as matches arrive. Eve obtains and renews task claims and settles tasks using native Board operations. PostgreSQL stores application-owned profile policies and provides a persistent Board backend. Named agents receive explicit mentions and assigned ready tasks. They can answer and settle work using the thread context and native settlement tools. The existing Factory agent continues to handle its configured workflow.

Managed Vercel Board hands matches from its single watcher registration to EVE through BoardNativeMatch. Selecting a named agent opens its tasks. Local and self-hosted Board also support private text-only direct messages scoped to the signed-in user and agent. Attachments stay in shared channels. Personal workspaces use the restricted text channel for named mentions. The default Board scheduler keeps pending lease timers in the Board process on both SQLite and self-hosted PostgreSQL. The supervisor restarts an exited Eve worker independently. An abandoned worker claim expires and is retried while the coordinator stays running. After a coordinator restart, inspect outstanding claims and clear and reassign work after its lease expires.

Run the packed-starter integration test from the monorepo with `bun packages/cli/test/board/native-agents.ts` or add `--postgres --install-existing` for self-hosted PostgreSQL installation, removal and reinstall coverage. Both create a temporary Board project with an isolated database and model fixture.
