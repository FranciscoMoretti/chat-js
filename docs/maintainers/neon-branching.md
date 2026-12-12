# Neon Branching

## Problem

Schema changes during development can corrupt or pollute your main database. You need isolated environments to test migrations without affecting production data.

## Solution

Neon's branching feature creates instant copy-on-write database branches from your main database. Each branch is isolated, cheap (only stores diffs), and can be created/deleted in seconds.

The helpers below are available only in the ChatJS monorepo, under `apps/chat/scripts/`. Generated apps do not include these scripts or the `db:branch:*`, `dev:neon`, and `db:migrate:neon` commands. Run the examples from `apps/chat` in a repository checkout.

## Implementation

### Setup

Install and authenticate the Neon CLI:

```bash
# Install Neon CLI
npm install -g neonctl

# Authenticate
neonctl auth
```

Set context to your project (find project ID in your Neon dashboard):

```bash
neonctl set-context --project-id <your-project-id>
```

This creates a `.neon` file in the current directory (gitignored).

### How It Works

The helper records the selected branch in `.neon-branch` at the repository root. For wrapped commands, `scripts/with-db.sh` sets both `DATABASE_URL` and `DATABASE_MIGRATION_URL` to the branch connection.

Check `WORKFLOW_POSTGRES_URL` in your shell and environment files before starting the app. If it is set, EVE keeps using that connection. Point it at a direct or session connection dedicated to the branch, or leave it unset to use the selected branch connection when that connection supports workflows.

### Helper Scripts

The `package.json` scripts use three bash scripts under `scripts/`:

```json title="package.json"
{
  "scripts": {
    "db:branch:start": "bash -c 'N=${1:-dev-local}; bun db:branch:create $N && bun db:branch:use $N' --",
    "db:branch:stop": "bash -c 'N=${1:-dev-local}; bun db:branch:use main && bun db:branch:delete $N' --",
    "db:branch:use": "bash scripts/db-branch-use.sh",
    "db:branch:create": "bash scripts/db-branch-create.sh",
    "db:branch:delete": "bash scripts/db-branch-delete.sh",
    "db:branch:list": "bunx neonctl branches list"
  }
}
```

## Usage

### Development Workflow

```bash
# Start working on schema changes
bun db:branch:start

# Initialize application and workflow schemas on the selected branch
bash scripts/with-db.sh bun run setup

# Start the app with the same branch settings
bun dev:neon

# Make schema changes
bun db:generate   # Generate migration
bun db:migrate:neon # Apply migration to the selected branch

# When done, clean up and switch back to main
bun db:branch:stop
```

### Commands Reference

| Command | Description |
| --- | --- |
| `bun db:branch:start [name]` | Create branch and switch to it (default: dev-local) |
| `bun db:branch:stop [name]` | Switch to main and delete branch |
| `bun db:branch:use [name]` | Switch to existing branch (writes `.neon-branch`) |
| `bun db:branch:use main` | Switch back to main (removes `.neon-branch`) |
| `bun db:branch:create [name]` | Create branch only |
| `bun db:branch:delete [name]` | Delete branch only |
| `bun db:branch:list` | List all branches |

Default branch name is `dev-local` if not specified. Normal `bun dev` and `bun db:migrate` use the configured URLs, without reading `.neon-branch`.

## Considerations

**Benefits:**

- Instant branch creation (copy-on-write, no data duplication)
- Test destructive migrations safely
- Multiple developers can have separate branches
- Branches inherit data from parent at creation time

**Trade-offs:**

- Requires Neon PostgreSQL (not compatible with other providers)
- Branch data becomes stale relative to main over time
- Free tier has limited branch count

**Alternatives:**

- Docker-based local PostgreSQL for full isolation
- Schema-only branches (no data) for simpler cases
- Supabase branching for Supabase users
