# Chat application

- Use Bun. Run `bun run test:types`, `bun run lint` and `bun run test:unit` after changing source.
- Edit routes in `app/`, the web configuration in `app.config.ts` and the EVE agent in `agent/` and `agent.config.ts`. Keep credentials in the local environment.
- Use Server Components for data loading and Client Components for interaction. Reuse `components/ui/` and keep sidebar, composer and message slots available for plugins.
- Customize integrations in `integrations/`. Installed plugins and tools live in `chatjs/plugins/` and `chatjs/tools/`. Run `chat-js status` to inspect local changes before syncing. The CLI writes `chatjs/generated/` during installation and sync.
- Define core tables in `lib/db/schema.ts`. Keep plugin tables with their plugin. Use `bun run db:generate`, review the SQL, then run `bun run db:migrate` when ready to apply it.
- See `HOSTING.md` for deployment and `docs/cleanup.md` for scheduled cleanup.
