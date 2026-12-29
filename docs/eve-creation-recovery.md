# Interrupted conversation creation

## Incident and evidence

On September 21, 2026, the local browser reproduced `Usage reconciliation is unavailable` on a new message. One earlier `hello` creation had a committed ChatJS reservation in `uncertain` state and no session binding. Owner usage reconciliation rejected that row before reading any usage streams. The API then mislabeled this creation failure as usage unavailability.

The native operation lookup returned `eve_operation_not_found` for the reservation ID (the native idempotency key). Retrying the original immutable command succeeded with the same reservation. The initial transport exception was discarded by the old implementation, so its precise historical cause cannot be established from the retained logs. A successful retry is not evidence that the original worker failure is understood.

## Recovery boundary

- Admission validates ownership, model and credits. It persists the complete creation command on the existing reservation before dispatch.
- Execution is separate from admission. Both explicit browser retry and recovery call the same executor, reservation transaction lock and native idempotency key.
- Owner reconciliation first finishes interrupted message creations, then reconciles their native usage, then allows admission to continue. It does not skip unbound rows or certify unknown usage as free.
- Native receipts are checked before dispatch. A lost response adopts the existing native session; a request that never arrived reuses its original identity and payload.
- The temporary command journal is cleared in the binding transaction and during deletion. It is recovery intent, not another model transcript.
- Earlier plain-text commands without content hashes can be reconstructed exactly from existing immutable columns. Older attachment/tool commands without journals still require their original request; recovery never guesses missing content.
- Saved-copy and deletion journals remain separate. Their unresolved states retain the existing admission guard.
- Logs identify operation, error type, native phase and HTTP status without logging message bodies or credentials. Recovery failure has its own API code instead of being labeled a usage failure.

## Verification

- Real browser: reproduced the original failure, retried its original operation, received a response, reloaded, and sent a follow-up.
- Real worker: injected a lost response after successful native acceptance. A subsequent browser creation recovered that reservation automatically. The native receipt and ChatJS binding matched, and the temporary journal was cleared.
- PostgreSQL integration tests: request never dispatched; accepted request with lost reply; continued outage preserves the journal and prevents new admission; retry does not allocate a duplicate; recovered session enters usage reconciliation.
- Existing billing cursor tests retain their unknown-cost and replay checks.
- Deletion contract assertions now use logical-chat identity and verify metadata erasure on the chat record rather than the branch record.

## First-turn binding race

The lost-response browser probe exposed a second failure: `turn.started` waited five seconds for the HTTP caller to bind the native session, then parked the session with `Conversation binding is not ready`. A later successful binding alone did not repair that failed turn.

Native scope resolution now looks up pending owner reservations by their native operation receipts. It binds only a receipt whose session ID exactly matches the trusted hook context, using the same atomic binding operation as the HTTP caller. The binding write is owner-scoped, rejects deletion and conflicting sessions, and tolerates the hook winning the race against the HTTP response. It neither trusts a model-provided conversation ID nor merely extends the timeout. The worker was restarted to load the changed authored hook bundle before repeating the live probe.

## Failed-step evidence during deletion

Deletion of the deliberately failed test sessions revealed a shared parser inconsistency: `step.failed` persisted an unknown-cost evidence record and returned `false`, which retirement interpreted as an unpriced completed call. Owner admission already excludes failed-step events from that condition. The parser now preserves the evidence but returns no completed-charge result for failed steps, consistently with failed auxiliary hook calls. Unknown completed model/tool charges remain blocking. Both failed test sessions were subsequently removed through the normal authenticated deletion API; no rows or guards were bypassed.

## Diagnosing new chat failures in production

Search web runtime logs for `Conversation admission failed` on `POST /api/agent-conversations` near the reported time. Include stdout. The platform can label structured Pino errors as informational. Use the platform request ID to isolate one HTTP attempt and `operationId` to find retries of the same message.

Read `stage` before attributing the failure to billing. For example, `unresolved_binding` identifies the older branch and its state. A failure at `usage_stream` identifies the branch, native session and starting cursor for the failed read, even when other reads finish later. At `ingest_usage`, the read reached an event but processing it failed. The cursor still identifies the start of the read. A failure at `balance` means reconciliation completed and the spending policy failed.

For worker failures, check the HTTP status and recognized EVE code. For database failures, check the SQLSTATE, including codes from nested driver errors. Missing codes mean the cause supplied no recognized code. Keep message content, response bodies, headers and SQL parameters out of incident reports. A historical entry containing only `errorType: Error` cannot distinguish these cases.

### After a domain change

Check `GET /api/health` on the public app after deployment. Expect HTTP 200 and `{"status":"ready"}`. Checking only `/eve/v1/health` on the new domain misses a stale `EVE_INTERNAL_ORIGIN` because the app may still call the previous domain.

For `redirect_refused`, correlate the failed read with CDN request records by time and session path. Check the hostname and HTTP status. A 308 can occur before the worker runs, leaving no worker runtime log. Point the internal origin directly at the trusted worker and redeploy. Keep redirects disabled for authenticated requests. Verify readiness again before retrying the original operation.
