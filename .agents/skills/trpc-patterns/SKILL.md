---
name: trpc-patterns
description: Implement ChatJS tRPC routers, TanStack Query hooks, mutations, and cache invalidation. Use when adding or changing tRPC procedures or their React consumers in Chat and its registry plugins.
---

# ChatJS tRPC patterns

## Choose the owner

- Keep core Chat procedures under `apps/chat/trpc/routers/`. Only core routers need manual registration in `_app.ts`.
- Find the plugin's [canonical source](../../../packages/registry/DEVELOPMENT.md#sources-and-ownership) and follow the [router entry contract](../../../apps/docs/reference/plugin-api.mdx#entry-points). Default-export a namespaced router as in [Search](../../../packages/registry/src/plugins/search/apps/chat/router.ts). Run `bun demo:sync` for the reference app or `chat-js sync` in an installed project and check the generated registration.
- Use `protectedProcedure` for signed-in accounts. For EVE conversation access, use `eveOwnedProcedure` for reads and `eveMutationProcedure` for same-origin writes. Validate input with Zod. Scope queries to the authenticated owner and recheck access at the write.
- Keep plugin queries in `*-queries.ts` and tables in `database/tables.ts`. Follow the [database access rules](../../../apps/docs/reference/slots/server.mdx#database-access) for the supplied transaction or a standalone operation. Use [documented operations](../../../apps/docs/reference/application-apis.mdx) for application data. Keep server imports out of client modules.

## React queries

Use `useTRPC()` with TanStack Query:

```tsx
const trpc = useTRPC();
const query = useQuery({
  ...trpc.feature.list.queryOptions(),
  enabled: Boolean(condition),
});
```

For mutations, use generated mutation options and invalidate related keys after success:

```tsx
const trpc = useTRPC();
const queryClient = useQueryClient();

const mutation = useMutation(
  trpc.feature.update.mutationOptions({
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: trpc.feature.list.queryKey(),
      }),
  })
);
```

Handle loading and error states in the consumer. For server prefetches, check [hydration and cache ownership](../lazy-prefetch-pattern/SKILL.md).
