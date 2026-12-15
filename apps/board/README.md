# Board

Board is a Next.js reference app with an EVE worker. Run it from the repository without generating a starter.

## Run locally

Use Bun, Node.js 24 or later, and a dedicated local PostgreSQL database. From the repository root, run `bun install --frozen-lockfile`. Set these variables in `apps/board/.env.local` or export them in your shell. Generate a different random secret for each value with `openssl rand -hex 32`.

```dotenv
DATABASE_URL=postgres://localhost/chatjs_board
FACTORY_LOCAL_BOARD=1
AUTH_SECRET=
EVE_GATEWAY_SECRET=
FACTORY_BOARD_SECRET=
FACTORY_WORKER_SECRET=
```

Run `bun run --cwd apps/board setup` to prepare PostgreSQL for accounts and EVE. Local Board messages use SQLite under `.board/`. Run `bun dev:board` and open the printed origin at `/api/dev-login`. Use `bun dev:info` to see the worktree's Board and worker ports. To populate an empty local Board, run `bun seed:board` in another terminal while the server is running. Real model calls require gateway credentials.

To verify the production bundles locally after setup, export the same variables in your shell and run `FACTORY_LOCAL_BOARD=1 bun run --cwd apps/board build`. This uses a fixture sandbox. The managed sandbox build requires Vercel credentials.

## Where to edit

- `app/` owns Board routes and `components/factory-board/` owns the presentation shared with Create. The running app provides an authenticated client and Create provides fixtures.
- `app.config.ts` selects Board services and web defaults. `agent.config.ts` sets the gateway and worker options. `lib/eve/` connects the worker and its readiness checks.
- `integrations/factory/` is the worker project. It has its own manifest and lockfile and uses the shared EVE version. The reference worker includes Factory. The template packer separates the required Board channel from optional integrations using `scripts/board-sources.ts`.
- `lib/db/` owns Board’s schema, migration runner and baseline. The app composes shared account and workflow tables with the Factory tables.
- `packages/ui/next` owns shared UI, `packages/web/next` owns accounts and the web shell, `packages/agent/next` owns model and tool integration, and `packages/hosting/runtime` owns readiness orchestration. The Next.js adapter mounts this runtime under `lib/` and installs deployment and database adapters from `packages/hosting/adapters`. The EVE client lives in `packages/web/next/lib/eve`. Logging comes from `packages/observability/pino`. Board backend adapters live in `packages/hosting/board`. Board does not copy files from Chat.
- `lib/db/migrations/` holds the reference database history. After a schema change, run `bun run --cwd apps/board db:generate` and review the migration. The CLI generates a fresh baseline for each starter selection.
- `scripts/sync-web-app.ts` prepares the shared files and the local Search installation. It runs before setup, dev, build and type checking. Run `bun run --cwd apps/board host:sync` after changing shared sources. The files in `apps/board/.host-manifest.json` are disposable. Edit their sources instead.

## Distribution

The CLI copies application source from `apps/board` with the same directory-based packer as Chat. Repository-only files and generated mirrors are excluded. Shared worker adapters come from `scripts/board-sources.ts`. Run `bun template:sync` to refresh the packaged starters and `bun template:check` to verify them. A generated project contains its own host, dependencies, configuration and recipe. It runs outside this monorepo.

Board uses the same EVE agent as Chat and standalone projects. The Board channel provides thread authentication, mentions, optional replies to ambient messages and Board tools. A plain Board uses EVE’s default tools subject to Board’s constraints. Use `--agent-config '{"defaultTools":false}'` for just the channel and its required tools.

```sh
bunx chat-js create my-board --app board --yes
bunx chat-js create coding-board --app board --agent-preset coding --yes
bunx chat-js create my-factory --project-template factory --yes
```

Coding supplies ordinary EVE tools, instructions and a code review skill. Factory starts with Coding and adds Board Search, workflow skills, observability and a repository sandbox. Only the repository integration installs Board credential hooks and the credential-aware Bash wrapper. The current thread determines repository access. Selecting a preset never provisions credentials.

See [Factory setup](FACTORY.md) for deployment options.
