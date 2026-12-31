# Draft: batch stream-position reads for reconciliation

Unpublished draft. Requires user review before submission.

Target: Eve session client/runtime and `vercel/workflow` stream storage. Observed packages: `eve@0.52.2`, `@workflow/world-postgres@5.0.0-beta.40`.

## Problem and measured impact

An application repairs missed usage hooks by reading each session's stream from a durable billing cursor with `follow: false`. Even when every stream is unchanged, each session requires an HTTP request, authentication, and a stream tail lookup. A local owner with 178 conversations took 121,157 milliseconds and 180 HTTP requests in a measured reconciliation run.

An earlier local adapter batched exact non-EOF stream chunk counts, compared them with the application’s durable cursors, and opened only changed streams. A subsequent run with 179 conversations took 90 milliseconds and one HTTP request. Both measurements used the same Bun profiling harness; host load and the dataset differed, so these timings are diagnostic observations, not a controlled latency benchmark. The reduction in stream requests is the intended mechanism. No transcript bytes are selected by the batch query.

## Requested public capability

Expose an authenticated, bounded batch read of authoritative stream positions, with a storage-level batch implementation where supported. Preserve the existing cursor coordinate: `getReadable().getTailIndex() + 1` counts data chunks, excluding EOF. Report missing streams distinctly from known empty streams, and authorize every requested session before returning its metadata.

Chat removed its earlier PostgreSQL adapter to keep the worker’s storage private. It now uses the EVE client for every reconciliation read. A public batch API could reduce requests during owner-wide sweeps while preserving that boundary.

## Recovery constraints

An exact position match says only that the previously ingested prefix covers the observed stream. It does not declare a session finished, suppress future appends, or advance a billing cursor. A later append must be reconciled on the next check. A stream shorter than its durable cursor is an error requiring recovery, not evidence of settlement.

Do not replace the position check with a terminal-event flag: Eve can emit `turn.completed` while deferred coordination remains pending, and older durable sessions can retain older authored hooks. Lifecycle-derived dirty markers require stronger execution and deployment guarantees.

## Local acceptance evidence

The historical measurements above predate the current API-only reconciliation path. Chat now checks the active session between periodic owner-wide sweeps. It reads one overlapping line to detect a shortened stream and skips all previously settled events during ordinary reconciliation. Unpriced tool receipts still require full replay.

`apps/chat/lib/eve/reconcile-usage.test.ts` covers root and child stream rewinds, append handling, owner checks and bounded scheduling. `apps/chat/tests/eve-usage-cursor.e2e.ts` covers interrupted replay, idempotent charging, unpriced usage and owner-scoped monotonic cursors. `apps/chat/tests/eve-live.e2e.ts` compares the durable billing cursor with the EVE client’s snapshot. Re-measure full sweep latency against current EVE before proposing a batch endpoint upstream.
