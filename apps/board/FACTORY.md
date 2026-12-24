# Factory repository setup

Factory tools and integrations run only in the deployment’s original team workspace. Personal workspaces use a text-only agent. To enable the team workspace, set `BOARD_OWNER_EMAIL` to the owner's verified account email and `BOARD_MEMBER_EMAILS` to a comma-separated invitation list. The owner also has access to setup diagnostics. Use the same account providers and callbacks you configured in Create.

## Run on your own host

1. Use Node.js 24 or later, Bun, Docker, and PostgreSQL. Copy `.env.example` to `.env.local` and configure the database, model provider, and OAuth providers for your choices. Generate different values for `AUTH_SECRET`, `EVE_GATEWAY_SECRET`, `BOARD_SECRET`, and `BOARD_WORKER_SECRET`.
2. Point `APP_URL` at your public HTTPS origin. Forward that origin to the app's local listener and preserve the original host and protocol. Set `PORT` for the web listener and `WORKER_PORT` for the EVE worker. Use different ports. Keep the worker on loopback.
3. Run `bun run setup`, `bun run board:build`, and `bun run start`. Keep one Factory app process supervised on this host. On startup it opens the Postgres Board and restores pending messages. For private disk storage, mount a persistent directory at `.chatjs-files` or set `CHATJS_FILES_DIR`. You can also select a private storage provider in Create.
4. To use GitHub, configure the `BOARD_GITHUB_*` values and install your GitHub App on the chosen repository. Point its signed webhook to `/api/board/webhooks/github`. Subscribe to issue, issue comment, pull request, pull request review, pull request review comment, and workflow run events according to the features you enable. Give the app Issues read/write for issue creation and comments. Add the repository to `repoChannels` in `lib/board/channels.ts`. The worker's `github_issue` tool requests a short-lived token for that repository.
5. Slack is optional. If you installed **Slack sync**, map channels in `lib/board/slack.ts`, set `BOARD_SLACK_BOT_TOKEN` and `BOARD_SLACK_SIGNING_SECRET`, and send events to `/api/board/webhooks/slack`. If you chose the direct Slack channel, follow `CHANNELS.md` to configure EVE replies.

For local development, set `APP_URL=http://127.0.0.1:3229` and run `bun run dev`. The development login at `/api/dev-login` is available on loopback.

## Choose which threads can reach a repository

In a starter with the repository integration, edit `repoChannels` in `lib/board/channels.ts` and redeploy. For example, add `"acme/web": channel("web")` to allow the web channel to work on that repository. Installing the GitHub App grants no other channel access. A configured project repository maps to `rsi` by default.

A native Board or Slack thread can use the repositories mapped to its exact channel. A GitHub issue or pull request can use only its source repository, and only when that mapping matches. Deleted or unreadable roots and unknown imports have no repository access. Message text and labels cannot change these permissions. Map a repository only to a channel whose participants should have that access.
