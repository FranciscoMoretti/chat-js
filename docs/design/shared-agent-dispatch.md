# Shared EVE dispatch

Chat begins a conversation with an authenticated user's first message. Factory Board opens a session for a thread and can deliver many watcher events into it. Both call the starter’s EVE v1 session endpoints under `/eve/v1`. Each application owns the decision to admit a message, how to authenticate the call, and what to tell the user when delivery fails.

## Interface and ownership

| Caller | Application-owned input | Shared worker operation | Durable state |
| --- | --- | --- | --- |
| Chat creation | Account identity, authorized model and tool, prepared content | Open the Chat starter’s worker with the admitted operation ID and initial message. Validate the returned session and require a first-delivery ID. | Existing Chat creation journal and conversation binding |
| Board watcher | Service identity, Board thread and event cursor, selected event text | Open the Board starter’s worker using the thread operation ID. Send the cursor as the EVE idempotency key with Board thread context. | PostgreSQL lease per Board scope and thread, plus one receipt per accepted cursor |

The server-side worker client accepts an authenticated request function. It owns protocol paths, session identifier parsing, inactive-session reopening and bounded readiness retries. Each retry uses the original event key. Chat's subsequent sends, steering, cancellation and stream recovery retain their existing journal and native session handling.

## Who publishes a reply?

The Board watcher labels a directly addressed post with its thread and mention status in authenticated EVE client context. It recognizes the Factory actor, the project handle, and the literal `@agent` alias in prose. Reactions, scheduled wake-ups and ordinary background posts do not request automatic publication.

The Board channel imports a history entry for each authenticated direct mention. EVE's consumed delivery carries its own entry even when queued or steered messages share a turn. The entry identifies the caller and thread. Ordinary Board text cannot supply this metadata. The newest consumed mention requests a final answer, and subsequent background deliveries leave that request in place. The next turn starts with its own publication decision. On successful settlement, the channel submits the final text and its destination to a separate EVE workflow. Its posting step writes to that thread using stable reply IDs. Transient Board failures retry with backoff on the worker’s durable queue. A permanent refusal or exhausted step leaves a failed workflow run. It ignores reasoning, tool results and narration. During a direct turn, the ordinary `vb reply` command is disabled. A successful explicit reply carrying attachments answers the mention that started that tool call. A later mention in the same turn can still receive an answer. Background turns can still use the Board tools when work warrants a reply, or finish silently.

## Ordering and failure behavior

EVE 1.6.0 derives a continuation token from the authenticated principal and operation ID. Its create handler first resolves that token, then creates the session on a miss. Board serializes initial opens and subsequent sends per thread with a committed PostgreSQL lease. Its key includes backend, project channel namespace, Board name and thread. Different threads can deliver concurrently. PostgreSQL chooses the winner among contenders, so cursors identify replays without imposing arrival order.

The watcher first checks the cursor receipt, then acquires the lease with a random owner token. After acquisition it rereads the receipt in a fresh snapshot in case the previous owner committed while it waited. On remote acceptance, one database statement deletes the current owner’s lease and records the receipt atomically. A replaced owner can neither record a receipt nor release its successor's lease. Confirmed receipts survive worker restarts and session rollover.

Each attempt has 30 seconds across pool checkout, SQL, lease contention, EVE and finalization. The watcher shares the host's postgres.js pool and releases the connection before contacting EVE. Its short SQL requests use PostgreSQL's simple query protocol so each data statement executes in an implicit transaction with its own statement timeout and ten-second lock timeout. The pg driver's literal escaping handles dynamic text in these batches. Expiry removes queued work or requests cancellation of the active statement. PostgreSQL starts its statement timeout when it receives the query. This limits execution on the server even if the watcher stops responding. Time spent waiting for a connection or in transit can move that cutoff past the caller’s deadline.

The database clock grants a lease for 45 seconds, leaving time for an on-time owner to finalize. A failed delivery releases its lease when possible. A crashed or timed-out owner leaves at most one lease row per affected thread, which the next watcher can reclaim after expiry. Contenders poll for the lease within their attempt budget. The overall watcher allows three attempts within 235 seconds, then writes the existing thread-visible failure notice.

A crash after remote acceptance and before local commit leaves delivery uncertain. EVE can deduplicate the retried key in the same session. Session expiry during that window can allow a duplicate in a replacement session. A strict once-only guarantee across that case would require an upstream delivery receipt query or a durable protocol shared with EVE. Receipts hold opaque identifiers, grow with accepted events, and must be retained for the Board's replay horizon. An operator retiring a Board can remove that Board scope's receipts and leases after disabling its watcher.

## Rollout and verification

New Board recipes generate the `FactoryWakeReceipt` and `FactoryWakeLease` tables from the existing Factory schema module.

- The Chat creation tests exercise admission, operation identity and returned bindings through the production path.
- The worker protocol test drives inactive-session and readiness responses. It checks every request for key and thread-context preservation.
- The PostgreSQL tests race first events on independent connections, replay a committed cursor after session rollover and retry a failed delivery. They exhaust a one-connection pool, cancel an insert blocked inside PostgreSQL, and verify that the pool is available during remote delivery. Reclaiming an expired lease exercises both crash recovery and rejection of stale owners. Run them with `CHATJS_DISPATCH_TEST_DATABASE_URL` pointing at a disposable database and `bun test packages/cli/test/board-dispatch.test.ts`. Each test creates and removes its own schema.
