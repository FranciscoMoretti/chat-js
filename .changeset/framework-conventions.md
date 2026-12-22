---
"chat-js": minor
"@chat-js/registry": minor
---

Adopt plugin contract v4. Record the application in package.json, select app-specific implementations by application ID and default-export every plugin entry. Existing descriptors and named entry exports need updating before installation. Board uses the same plugin registration and agent configuration paths as other starters. Shared helpers install into `chatjs/shared/`. Model pickers supply one contribution and inherit Chat’s defaults for omitted callbacks.

Create and the interactive CLI remember each gateway’s model, picker list and compaction model while you edit. Only the selected gateway’s settings are installed. Web starters that support a model picker now read `webModels` from `integrations/models.ts`. Model IDs cannot contain spaces or control characters.

Switching apps or backends preserves compatible storage settings. Returning to Vercel restores a previously selected managed backend. If restoring agent items would exceed the selection limit, Create keeps the extra items inactive and tells you how to recover them.

Create now follows the CLI when resolving plugin dependencies. Declare install sources in `registryDependencies`. Use `requiresPlugins` to check which plugin IDs must be present. Plugins that need a PostgreSQL advisory lock can install `@chatjs/postgres-lock`.
