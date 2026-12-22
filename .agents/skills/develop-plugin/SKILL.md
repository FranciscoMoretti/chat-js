---
name: develop-plugin
description: Build or migrate a ChatJS registry plugin, choose app variants and extension points, and verify installation in a customized starter. Use for plugin contributions and their dependencies.
---

# Develop a ChatJS plugin

1. Identify the contribution in [the entry table](../../../apps/docs/reference/plugin-api.mdx) and the [slot reference](../../../apps/docs/reference/slots/). Check who owns authorization, transaction boundaries, ordering, failure and the default when the plugin is absent. Reuse the same public API an external author can call.
2. For a built-in, edit `packages/registry/src/plugins/<id>/manifest.ts` and its `src/` or `apps/<app>/` source. Search illustrates app variants. A published plugin belongs in its own registry. Follow [Build a plugin](../../../apps/docs/plugins/build.mdx) for item definitions and selector metadata.
3. Default-export one contribution per entry at its exact installed path. Use `requiresApp` for app-specific APIs and `requiresCapabilities` for portable slots. Keep app-owned mounts under `integrations/`. Only add a new slot when the current contracts cannot express the requirement. Document its absence, failure and authorization behavior.
4. Declare install sources in `registryDependencies`. Use `requiresPlugins` for plugin IDs that must be present. A required ID alone installs nothing. Check the [application API index](../../../apps/docs/reference/application-apis.mdx) for permitted imports. Keep server-only modules out of client dependency chains.
5. For built-ins, refresh the source index with `bun run --cwd packages/registry scripts/source-index.ts` when files change. Run `bun demo:sync` and inspect the mirror diff. Run `bun demo:check`, `bun architecture:inventory --check` and `bun docs:authoring --check`. Update the catalog or generated reference when a public contract changes.
6. Exercise an empty starter and the isolated install. Verify the mount actually runs. For a new integration point, cover an external item with `bun run --cwd packages/cli test:registry-authoring`. For a published registry run `bunx chat-js registry check --target ../my-app --item my-plugin` from the registry. Type-check the target and verify removal and reinstall preserve authored edits and saved data.
