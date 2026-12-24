---
name: develop-plugin
description: Build or migrate a ChatJS registry plugin, choose app variants and extension points, and verify installation in a customized starter. Use for plugin contributions and their dependencies.
---

# Develop a ChatJS plugin

1. Identify the contribution in [the entry table](../../../apps/docs/reference/plugin-api.mdx) and the [slot reference](../../../apps/docs/reference/slots/). Check who owns authorization, transaction boundaries, ordering, failure and the default when the plugin is absent. Reuse the same public API an external author can call.
2. Use the public `definePluginItem` in `plugins/<id>/item.ts`. Built-ins use the same structure under `packages/registry/src/`. Keep common code in `src/` and thin framework adapters in `src/adapters/`. For app variants, follow [Search](../../../packages/registry/src/plugins/search/item.ts) and [Build a plugin](../../../apps/docs/plugins/build.mdx). Export one definition per `apps/<app>/` directory in an array. The builder emits the selector.
3. Default-export one contribution per entry at its exact installed path. Use `requiresApp` for app-specific APIs and `requiresCapabilities` for portable slots. Keep app-owned mounts under `integrations/`. Only add a new slot when the current contracts cannot express the requirement. Document its absence, failure and authorization behavior.
4. Declare install sources in `registryDependencies`. Use `requiresPlugins` for plugin IDs that must be present. A required ID alone installs nothing. Check the [application API index](../../../apps/docs/reference/application-apis.mdx) for permitted imports. Keep server-only modules out of client dependency chains.
5. For built-ins, run `bun demo:sync` and inspect the generated catalogs and mirror diff. Run `bun demo:check`, `bun architecture:inventory --check` and `bun docs:authoring --check`. Change the item definition or the shared compiler if the generated output is wrong.
6. Exercise an empty starter and the isolated install. Verify the mount actually runs. For a new integration point, cover an external item with `bun run --cwd packages/cli test:registry-authoring`. For a published registry run `bunx chat-js registry check --target ../my-app --item my-plugin` from the registry. Type-check the target and verify removal and reinstall preserve authored edits and saved data.
