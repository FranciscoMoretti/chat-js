# Can native EVE receipts replace Chat’s model billing ledger?

**Keep [Chat’s ledger](eve-model-accounting.md) as the sole source of model debits.** On EVE 1.32.0 all five known prices matched, but EVE emitted six receipts for eight attempts. The [pilot](../apps/chat/tests/eve-native-receipts.ts) only compares supplied evidence. It has no database, provider, or network access and stays out of generated applications.

## What we verified

| Evidence | Result |
| --- | --- |
| EVE 1.32.0 generated Chat app, built worker, Credits, temporary PostgreSQL and a loopback model fixture | Two runs each exercised six turns and one successful manual compaction. Five priced receipts (including the summary) and one unpriced receipt matched Chat’s returned attempts. The rate-limited attempt before a successful retry and the interrupted stream remained pending. Credits went from 50 to 41 and stayed at 41 through replay. |
| EVE 1.32.0 public client, fixture streams, temporary PostgreSQL and Chat’s real Credits adapter | The [integration tests](../apps/chat/tests/eve-native-receipts.e2e.ts) passed. The ledger charged seven fixture cents across model turns and maintenance. Comparing repeated streams left every ledger row and the balance unchanged. A changed price at the same stream position was rejected. |
| EVE 1.32.0 local event producers | A priced retry and a successful answer can produce two receipts for one run. A retry without usage produced none. Combining a priced and an unpriced summary produced the priced subtotal without an incomplete-price flag. |
| EVE 1.10.0 generated Chat app, built worker, Credits, temporary PostgreSQL and local provider fixture | Six turns plus a failed manual compaction produced eight ledger attempts and five native receipts. Four returned prices matched and one returned response had no price. Three attempts stayed pending. Credits went from 50 to 42 and replay left 42. |

An interruption marker in the 1.10 fixture also interrupted its summary. The 1.32 fixture scoped the interruption to the intended turn. The difference in summary outcome cannot be attributed to the upgrade. A pending entry does not prove the provider charged anything. Partial pricing and child attribution were exercised separately with fixtures. No paid provider was used.

Both 1.32 worker runs also verified retention. After `session.end()` and the durable `session.ended` event, a deletion-scoped snapshot still contained all six receipts and five completed content events. The ordinary stream returned 401. Chat’s deletion policy restricts access. Ending the session leaves the underlying evidence intact.

## Engineering choices

- **Authorize in Chat.** [Message admission](../apps/chat/lib/eve/spending-admission.ts) checks the account balance. [Each model attempt](../apps/chat/lib/db/eve-model-ledger.ts) checks ownership and the live conversation binding. Neither operation reserves a concurrent budget. EVE can cancel a turn before a model run, but a run may include several provider attempts.
- **Compare each receipt once.** Use session ID, durable line and fact index. Compare the individual amounts at Chat’s database precision by original session and billed turn. Equal amounts are still incomplete when either side lacks a price or a ledger attempt is pending. EVE 1.32’s optional market price is a list price and cannot substitute for actual provider cost.
- **Use verified lineage.** Count child model receipts under their authorized root turn. Report parent rollups and unattributed usage separately. Assign summary runs through the context change that requested them. An aggregate may conceal one missing price.
- **Keep the scope narrow.** Tool receipts, guest limits, auxiliary titles and separately metered follow-ups have distinct policies. The pilot compares isolated model fixtures. Arbitrary mixed activity would need trustworthy purpose and attempt identities before settlement. EVE’s optional provider metadata on a settled run cannot identify every interrupted request.

## Connected workers

For an independent worker funded by its operator, leave Chat account charges off. For Chat-funded execution, keep authorization, receipt validation and settlement in Chat. The [worker ledger](../apps/chat/lib/eve/worker-billing.ts) calls the same [Chat operation](../apps/chat/lib/eve/operations/billing.ts) locally or over the authenticated callback. Repeated receipt writes carry the same attempt identity. Chat rechecks ownership before every new attempt. Never rerun a paid call to recover evidence. Native-only settlement would need complete attempt attribution and explicit missing-price evidence, including compaction and delegated usage.

## Reproduce the maintained check

From `apps/chat` with an isolated migrated test database, run `bunx vitest run --config vitest.eve.config.ts tests/eve-native-receipts.e2e.ts`. This exercises the public EVE client with fixture responses and real application transactions. The separate worker runs above were exploratory.
