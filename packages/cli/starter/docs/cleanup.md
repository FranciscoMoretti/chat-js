# Scheduled cleanup

The authenticated `GET /api/cron/cleanup` route runs the app's attachment cleanup and any installed plugin cleanup tasks. Set `CRON_SECRET` on the server and scheduler.

Vercel uses the schedule in `vercel.json`. On other hosts, schedule `bun run cleanup` with the public HTTPS `APP_URL` and `CRON_SECRET` in the scheduler environment. Avoid overlapping runs.

A successful response means every task completed. Retry incomplete work and investigate repeated failures in the server logs. Check each plugin's retention policy separately.
