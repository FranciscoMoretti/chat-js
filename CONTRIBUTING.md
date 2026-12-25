# Contributing to ChatJS

This repository contains the [Chat](apps/chat), [Board](apps/board), [site and builder](apps/site), [docs](apps/docs), [Electron companion](apps/electron), [CLI](packages/cli), and [source registry](packages/registry).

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

For registry changes, edit the [canonical item and source files](packages/registry/DEVELOPMENT.md#file-discovery). The development server mirrors the Chat selection into `apps/chat`. For Board, run `bun run --cwd apps/board host:sync` to refresh its installed files.

Run `bun lint`, `bun test:types`, and the relevant tests before opening a PR. [Repository instructions](AGENTS.md) · [Registry development](packages/registry/DEVELOPMENT.md)

## Maintainer guides

- [Git worktrees](docs/maintainers/git-worktrees.md) and [Neon branches](docs/maintainers/neon-branching.md)
- [Contributing registry items](docs/maintainers/registry-authoring.md) and [previewing the registry mirror](docs/maintainers/registry-mirror.md)
- [Registry validation](docs/maintainers/registry-validation.md) and [installation tests](docs/maintainers/registry-testing.md)
- [CLI, registry and desktop releases](docs/maintainers/desktop-releases.md)
