---
"@chat-js/registry": minor
---

Board gives each verified user a private workspace. Owners can invite teammates by email, share a link and revoke membership. Existing deployments should back up Board storage and the application database, keep their original owner and member settings, and run `bun run db:migrate` before upgrading.

Board plugins receive the active workspace ID for live events. Use the authorized member's `threadKey` for stored thread data and recheck membership before delayed writes.
