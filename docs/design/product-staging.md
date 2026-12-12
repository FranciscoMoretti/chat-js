# Staging an agent with Chat, Board, or no UI

`chat-js create` stages a Next host and one product in an empty directory before installing the selected providers, plugins and EVE channels. Both fresh creation and recipe replay use this order. The headless agent uses its own template and skips the Next host.

## Project selection and recipe replay

The installation records the agent configuration, native EVE items and messaging channels at project scope. An omitted app keeps the existing Chat default. Selecting `app.kind: "none"` stages the standalone worker at the project root. Its model, tool policy and channels run without a Next host. The selection rejects web-only providers, app plugins and shadcn appearance options for this target. Chat uses the same choices in its root worker, and Board applies them to its worker. Standalone agents use the shared EVE default tool policy, including when the agent settings are omitted. Board accepts the `never` tool approval policy because its unattended sessions have no interface for answering approval requests. Board requires its own channel. Other tools, instructions, skills and integrations are editable. A starter can use EVE defaults or set `agent.defaultTools` to false and list its items explicitly in `eve`.

Create and the CLI expand General purpose, Coding and Research into ordinary selections. The Factory project template composes Board with Coding and optional Board modules. Coding alone never installs Board credential hooks. The repository integration supplies the sandbox and credentials scoped to the active thread. Removing it also removes the dependent workflow instructions in Create. The CLI rejects inconsistent selections.

Bun writes the recipe after the stage contains the selected channels and their dependencies. For a standalone worker the native artifacts are its package manifest and lockfile. Versioned starter files and channel mounts come from the recorded CLI version, and native registry items replay from their recorded sources. All three starters retain the project-level channel IDs in the recipe. Provider credentials are supplied in the installed environment. `chat-js setup --json` reports EVE discovery for a standalone project, and `CHANNELS.md` describes the selected provider setup steps.

## File ownership

Template sync divides the reference Chat source into two disjoint contributions. The host owns authentication, account settings, the database client and base schema, shared UI, shadcn integration, build tooling and the health route. That route checks the worker dependencies declared by each product. Chat contributes its root EVE worker, conversation routes and Chat-specific application, schema registration, proxy and deployment configuration. Board contributes its own root redirect, Board routes, the Factory worker under `integrations/factory` and its product configuration. The generated host keeps the common account schema. Board registers its additional account, dispatch lease and receipt tables through `integrations/database.ts`.

Factory's watcher still owns the accepted events, thread selection, wake payload, membership and repository filters. The hosting adapters in `packages/hosting/board` assemble the selected Board backend, scheduler and connector clients. Board supplies the project’s selected Files adapter and key namespace. The hosting layer implements private local disk writes for self-hosted memory storage, authenticated Cloudinary and UploadThing options, and request-scoped Vercel Blob credentials and upload tickets. Template sync copies the hosting adapters into the generated Factory worker so an installation can build and run independently of the monorepo.

## Reusable UI

Shared views live in `packages/registry/src/ui`. Conversation search and Board search use the same results view. Each product plugin supplies its query, access checks and navigation. The model picker follows the same pattern. Its view receives models, selection and callbacks, while `packages/registry/src/integrations/chat/model-selector.tsx` supplies the session, model catalog and sign-in prompt. Registry manifests express which views and shadcn primitives to install.

`bun lint` checks imports from shared UI, hosting, the standalone agent and the CLI into product internals. The CLI reads each starter’s public contributions for assembly. A generated project owns its copied source and can edit it independently.

## Slack delivery

A Board project without a direct Slack channel retains its Board Slack integration. Mirrored Slack messages enter Board and reach EVE through the Factory watcher. Selecting the project Slack channel installs EVE’s native Slack mount and disables the Board Slack provider for managed, self-hosted and local preview modes. The choice also removes Slack mirror mappings from Factory’s setup view. GitHub and normal Board events continue to use the watcher. Chat and the headless agent use native EVE channels directly.

The packed CLI acceptance test creates and replays a self-hosted Board and also creates a managed Board with the default Slack routing. It checks the installed channel, worker, host routes and schema registration, as well as the absence of Chat’s worker and conversation endpoints.
