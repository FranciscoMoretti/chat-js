# One worker per starter

Chat and Board each own one EVE worker. A worker can expose several channels and run several capabilities. Each app sends requests to its own worker at EVE’s standard `/eve/v1` endpoint. App callers provide their authenticated transport, and the shared dispatch client opens the session or delivers an event.

## Resolution

Each starter ships an internal `lib/eve/worker-root.ts` used by Next, setup and the worker launch scripts. Chat’s EVE project lives at the app root. Board’s lives in `integrations/factory`, where the CLI installs its selected capabilities. Both use EVE’s single-project integration. The public application config contains app choices such as Board’s backend and its dependency checks.

| Consumer | Behavior |
| --- | --- |
| Development | Next manages Chat’s worker. Board supervises its local worker and routes the same endpoint to its loopback process. |
| Build and deployment | The standalone EVE build uses the starter’s project directory. Next passes that directory to EVE for a Vercel service or self-hosted worker. |
| Setup | Validate the starter’s agent project before preparing the shared workflow database. |
| Readiness | Check the worker and account database. Board also reads a channel list through its selected backend. A failed or timed-out check yields HTTP 503. |
| Dispatch | Every channel uses the starter endpoint. Authentication, thread binding and publication policy belong to the channel. |
