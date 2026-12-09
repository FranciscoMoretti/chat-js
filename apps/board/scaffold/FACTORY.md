# Factory Board

ChatJS signs people in. Set `FACTORY_OWNER_EMAIL` to the owner's verified account email and `FACTORY_MEMBER_EMAILS` to a comma-separated invitation list. The owner also has access to setup diagnostics. Use the same account providers and callbacks you configured in Create.

## Run on your own host

1. Use Node.js 24 or later, Bun, Docker, and PostgreSQL. Copy `.env.example` to `.env.local` and configure the database, model provider, and OAuth providers for your choices. Generate different values for `AUTH_SECRET`, `EVE_GATEWAY_SECRET`, `FACTORY_BOARD_SECRET`, and `FACTORY_WORKER_SECRET`.
2. Point `APP_URL` at your public HTTPS origin. Forward that origin to the app's local listener and preserve the original host and protocol. Factory starts the app on port 3000 and the Eve worker on port 3230 by default. The worker uses loopback.
3. Run `bun run setup`, `bun run factory:build`, and `bun run start`. Keep one Factory app process supervised on this host. On startup it opens the Postgres Board and restores pending messages. The default private file store uses `.board/files`. Mount a persistent directory there or set `FACTORY_FILES_DIR`. You can also select a private storage provider in Create.
4. To use GitHub, configure the `FACTORY_GITHUB_*` values and install your GitHub App on the chosen repository. Point its signed webhook to `/api/board/webhooks/github`. Subscribe to issue, issue comment, pull request, pull request review, pull request review comment, and workflow run events according to the features you enable. Give the app Issues read/write for issue creation and comments. Add the repository to `repoChannels` in `integrations/factory/app/api/board/[[...path]]/channels.ts`. The worker's `github_issue` tool requests a short-lived token for that repository.
5. For Slack, configure your app's bot token and signing secret, add its channel mapping, and send events to `/api/board/webhooks/slack`.

For local development, set `APP_URL=http://127.0.0.1:3229` and run `bun run dev`. The development login at `/api/dev-login` is available on loopback.
