# Contributing to ChatJS

This repository contains the [reference app](apps/chat), [site and builder](apps/site), [docs](apps/docs), [Electron companion](apps/electron), [CLI](packages/cli), and [source registry](packages/registry).

## Local development

For a fresh checkout, use Node.js 24+ and Bun from the repository root.

```sh
bun install
cp apps/chat/.env.example .env.local
# Fill in the environment variables for the reference app.
bun run setup
bun dev
```

Use `bun dev:info` to find your local app URLs and `bun dev:docs` to work on the docs. For unattended local development on macOS, `bun dev:service start` registers supervision at login. Use `bun dev:health` to check readiness and `bun dev:service stop` to unregister it.

## Before opening a pull request

For registry changes, edit `packages/registry/src` and the relevant manifests. The development server mirrors them into `apps/chat`.

Run `bun lint`, `bun test:types`, and the relevant tests before opening a PR. [Repository instructions](AGENTS.md) · [Registry development](packages/registry/DEVELOPMENT.md) · [Release process](https://www.chatjs.dev/docs/reference/desktop-releases)
