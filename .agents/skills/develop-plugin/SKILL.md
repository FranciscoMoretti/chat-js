---
name: develop-plugin
description: Build or migrate a ChatJS registry plugin, choose app variants and extension points, and verify installation in a customized starter. Use for plugin contributions and their dependencies.
---

# Develop a ChatJS plugin

1. Trace the feature through [Composition](../../../apps/docs/core/composition.mdx), the [entry table](../../../apps/docs/reference/plugin-api.mdx#entry-points) and [application APIs](../../../apps/docs/reference/application-apis.mdx). Check [slot rules](../../../apps/docs/reference/slots/server.mdx#slot-contracts) for ordering, absence, failure, access and transaction boundaries. If no slot fits, explain the missing behavior and follow [Change a plugin contract](../../../packages/registry/DEVELOPMENT.md#change-a-plugin-contract).
2. Use `definePluginItem` in `plugins/<id>/item.ts`. Follow [file discovery](../../../packages/registry/DEVELOPMENT.md#file-discovery) for built-ins. For [multiple apps](../../../apps/docs/plugins/build.mdx#supporting-multiple-apps), compare the variants in [Search](../../../packages/registry/src/plugins/search/item.ts).
3. Check [installation requirements](../../../apps/docs/reference/plugin-api.mdx#storage-and-installation) against the target starter. Verify `requiresApp` and `requiresCapabilities`, then check install sources in `registryDependencies` separately from identity checks in `requiresPlugins`.
4. Default-export the contribution at the installed entry path. Check the mount under the app's `integrations/` and keep server imports out of client dependency chains.
5. For built-ins, run `bun demo:sync` and inspect the catalog and mirror diff. Correct the item or compiler if output is wrong. Run `bun demo:check`, `bun architecture:inventory --check` and `bun docs:authoring --check`.
6. For new integration points, exercise an external fixture with `bun run --cwd packages/cli test:registry-authoring`. From a published registry, run `bunx chat-js registry check --target ../my-app --item my-plugin`. Follow the [verification checklist](../../../apps/docs/plugins/build.mdx#verification-checklist). Type-check the empty and isolated installs, exercise the customized mount and verify edits and saved data survive removal and reinstall.
