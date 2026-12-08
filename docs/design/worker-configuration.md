# Worker configuration

## Goal

A generated app declares its named EVE workers once. Local startup, deployment, setup, and host readiness derive the worker names and project directories from that declaration. Both supplied apps keep their existing public worker URLs.

## Design

| Consumer | Chat | Board |
| --- | --- | --- |
| App declaration | `application.workers.chat` points to the app root | `application.workers.factory` points to `./integrations/factory`. The app also selects its Board backend. |
| Development and deployment | Next passes the map to EVE, which manages the process | The dev launcher supervises the Factory process and Next. Deployment passes the same map to EVE. |
| Setup | Validate the declared worker projects, then prepare the configured workflow world | Use the same validation against the nested project and prepare the shared workflow world once. |
| Host readiness | Check the account database and each named EVE health endpoint | Additionally perform a bounded channel-list read through the configured Board client. |

The declaration lives in `application.config.ts` and contains ordinary TypeScript data that both Next and standalone Node scripts can load. The same declaration lists required dependencies by name. Server-side adapters in `lib/eve/worker-dependencies.ts` implement those names, so loading Next configuration never initializes a database or an SDK. Board's existing Factory client selects managed Board, self-hosted PostgreSQL, or development SQLite. A channel-list read exercises the actual selected backend, including its credentials and routing. Only the success or failure of this read contributes to the public result. On first use, the Board SDK can perform its configured backend initialization, including existing PostgreSQL auto-migrations.

Setup validates worker directories before provisioning. This allows failures in project assembly to surface before database changes. EVE's existing setup continues to prepare the workflow world once per application.

## Failure and verification

A failed database check, unreachable worker, or inaccessible Board backend yields HTTP 503 with `{"status":"unavailable"}`. All checks must succeed for HTTP 200 with `{"status":"ready"}`. The request deadline bounds the response. Concurrent probes reuse an in-flight backend read until it settles. Chat's Next-managed dev process and Board's two-process dev supervisor keep their existing shutdown and port behavior.

The route tests exercise failed database, worker and Board dependencies, unexpected EVE responses, and the deadline. The Board probe has also been exercised with the actual SQLite and PostgreSQL SDK adapters and an unavailable PostgreSQL endpoint. A hosted managed Board requires deployment credentials for live acceptance. The scaffold suite checks the named worker mount; the canonical application declaration is also included in the legacy Factory registry payload.
