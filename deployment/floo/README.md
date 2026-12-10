# Floo hosting candidate

This source-clone profile runs ChatJS on [Floo](https://getfloo.com), with Floo managed Postgres for application data and workflow storage. It mirrors the [Render profile](../render/README.md) service for service and is a reproducible configuration candidate, **not hosted certification**. The same acceptance gates as the Render candidate apply, including OAuth, restart recovery, and lifecycle cleanup evidence, before you use it for real user data.

Floo builds and runs production web apps with hosting, Postgres, auth, scheduled jobs, and storage, all managed through its MCP server and API. Your agent can create and operate the deployment for you, or you can create the services yourself and copy the settings from `floo.yaml`.

## Topology

`floo.yaml` describes the same topology as the Render blueprint. Floo has no Blueprint importer, so use the file as the checklist when you create the services:

- One Node 24.20.0 web service running `next start` on `0.0.0.0` with the port from `PORT` (10000 in the profile). The pinned EVE integration starts one Node child from `apps/chat/.output/server/index.mjs` on loopback port 4274, and Next rewrites `/eve/v1/*` to that shared agent.
- One scheduled job that runs `apps/chat/scripts/cleanup.ts` hourly, matching the Render cron service.
- One Floo managed Postgres database. Set `DATABASE_URL` to its connection string for application data and `WORKFLOW_POSTGRES_URL` to a direct or session connection for workflow storage. Use a second Floo Postgres database for `WORKFLOW_POSTGRES_URL` if the first cannot meet the workflow requirements in the Render profile.

Keep the full source-clone build output and dependencies, including the shared agent `.output` tree. Do not set `VERCEL`, `VERCEL_ENV`, `VERCEL_URL`, or `EVE_BASE_URL`. Workflow world selection must stay PostgreSQL across build and runtime. `/api/health` checks the application database and the shared worker, exactly as in the Render profile.

## Prepare the selected source and secrets

Select the non-Vercel providers in source first, as the Render profile describes. This profile does not overwrite installed source or silently switch providers, and it does not run the Render-only Supabase verification script (`deployment/render/build.sh`), which rewrites the storage and sandbox selection for Supabase. File storage stays on the adapter you selected in source. Point that adapter at its own credentials, or at a storage service reachable from Floo.

Required provisioning inputs:

- A Floo account and a Floo API key (`FLOO_KEY`) if your agent creates the deployment through the Floo MCP server at `https://api.getfloo.com/mcp`.
- A Floo managed Postgres database, with `DATABASE_URL` and `WORKFLOW_POSTGRES_URL` taken from its connection settings. Transaction pooling that rejects prepared statements is not suitable for `WORKFLOW_POSTGRES_URL`, as the self-hosted guide explains for other Postgres providers.
- Independent `AUTH_SECRET`, `EVE_GATEWAY_SECRET`, and `CRON_SECRET` values, generated once and kept stable across restarts. Add the selected gateway, search, and file credentials before the first build, because build-time validation needs them too.
- GitHub or Google OAuth credentials with callback `https://YOUR_ORIGIN/api/auth/callback/github` or `/google`, where `YOUR_ORIGIN` is the public HTTPS origin Floo assigns or the custom domain you attach. Keep Better Auth, not a platform auth product.
- The public origin in `APP_URL`. `EVE_INTERNAL_ORIGIN=http://127.0.0.1:10000` keeps health probes and internal gateway calls local, as in the Render profile.

Leave `TRUSTED_CLIENT_IP_HEADER` unset until the edge contract is verified, for the same reasons the Render profile gives.

## Initialize and build

Run the same explicit setup the Render profile uses, from the repository root with Node 24.20.0 and Bun 1.3.1 and the selected environment exported. Run setup under operator control before each rollout. The build does not automatically migrate a non-Vercel database.

```sh
bun install --frozen-lockfile
bun run --cwd apps/chat setup
bun run --cwd apps/chat eve:check
bun run --cwd apps/chat build
cd apps/chat
node node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 10000
```

## Scheduled cleanup

The scheduled job calls the existing `/api/cron/cleanup` hourly with the shared `CRON_SECRET`, through `apps/chat/scripts/cleanup.ts`. Its retry, deadline, and failure behavior is identical to the Render cron service described in the Render profile.

## Acceptance evidence

No hosted deployment on Floo is claimed by this profile. Before calling it hosted, run the same acceptance list as the Render profile against the Floo deployment: fresh setup against Floo Postgres including queue LISTEN/NOTIFY and lifecycle checks, build and start with the shared worker, health 200 and 503 on worker failure, streaming through the real edge, OAuth round trip, file isolation with two users, and cleanup with retry and erasure evidence.

## Platform references

- [Floo documentation](https://getfloo.com/docs)
- [Floo MCP server guide](https://getfloo.com/docs/guides/mcp)
- [Render hosting candidate](./../render/README.md)
- [Self-hosted deployment guide](../../apps/docs/deployment/self-hosted.mdx)
