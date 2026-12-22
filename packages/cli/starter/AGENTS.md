# Chat application

- Use Bun. Run `bun run test:types`, `bun run lint` and `bun run test:unit` after changing source.
- Edit routes in `app/`, the web configuration in `app.config.ts` and the EVE agent in `agent/` and `agent.config.ts`. Keep credentials in the local environment.
- Use Server Components for data loading and Client Components for interaction. Reuse `components/ui/` and keep sidebar, composer and message slots available for plugins.
- Keep `chatjs.app` in `package.json`. Customize application mounts in `integrations/`. Preserve the typed mounts and their documented imports when reorganizing layouts.
- Installed plugins and tools live in `chatjs/plugins/` and `chatjs/tools/`. Optional dependencies under `chatjs/shared/` and `chatjs/ui/` may disappear with their last consumer. Keep core code independent of them.
- Default-export one contribution per plugin entry. Keep queries and schemas with the plugin. Use `chat-js status` to inspect local edits before changing installed features. Run `chat-js sync` after editing entries and `chat-js sync --check` to verify registration. The CLI owns `chatjs/generated/` and overwrites it on sync.
- Define core tables in `lib/db/schema.ts`. Keep plugin tables with their plugin. Use `bun run db:generate`, review the SQL, then run `bun run db:migrate` when ready to apply it.
- See `HOSTING.md` for deployment and `docs/cleanup.md` for scheduled cleanup.
