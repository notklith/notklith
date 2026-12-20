# Card Desk foundation (fixture only)

This milestone adds a persisted Card Desk-shaped quote/load state machine to the existing Fastify API. It is a compatibility seam for future contract and partner integration, not an implementation of the on-chain Card Desk.

## Scope and safety

- Routes are registered only by the explicit local fixture server (`npm run dev:fixture`). They are absent in ordinary testnet and mainnet modes.
- Every returned load has `simulation: true`.
- Creating a quote, loading, accepting, recording a fixture outcome, or expiring a refund does not transfer funds, call IZIPAY, change the card ledger, or sign/broadcast a transaction.
- `fixture-outcome` is a test-only state transition. `settled` means only that the simulated state changed to `SETTLED`.
- This state machine is intentionally separate from `/v1/top-ups`. Existing top-ups verify an ERC-20 transfer and then fund the IZIPAY card from the issuer's prefunded balance; they are not Card Desk escrow.

## Fixture routes

All routes except fixture session creation require the fixture bearer token.

| Method and path | Purpose |
|---|---|
| `POST /v1/card-desk/quotes` | Create a quote with `delivery_hash`, `terms_hash`, amount, fees and kind. Requires `Idempotency-Key`. |
| `POST /v1/card-desk/quotes/:id/load` | Consume a quote once and create an `ESCROWED` load. Requires `Idempotency-Key`. |
| `GET /v1/card-desk/loads/:id` | Read an owner-scoped load. |
| `POST /v1/card-desk/loads/:id/accept` | Move `ESCROWED` to `ACCEPTED` before the 10-minute accept deadline. Requires `Idempotency-Key`. |
| `POST /v1/card-desk/loads/:id/fixture-outcome` | Simulate a partner result (`settled` or `failed`) after acceptance. Requires `Idempotency-Key`. |
| `POST /v1/card-desk/loads/:id/refund-expired` | Simulate a refund transition after the applicable deadline. Requires `Idempotency-Key` and fixture authentication. |

The fixture state graph is `ESCROWED → ACCEPTED → SETTLED | REFUNDED`, and `ESCROWED → REFUNDED`. Terminal states cannot transition again. The initial accept deadline is ten minutes; accepted loads become refundable after 72 hours.

## Persistence and future integration

Migration `012_card_desk_foundation.sql` adds `card_desk_quotes` and `card_desk_loads` with unique quote consumption, ownership keys, integer-cent amounts, hash validation and state constraints. Migration `013_card_desk_events.sql` journals every state transition with its reason in a separate audit table. Migration `014_card_desk_partner_reference.sql` stores the partner's settlement reference after a successful refill. Migration `015_card_desk_webhooks.sql` prepares durable webhook processing with at-least-once delivery and duplicate detection by partner reference.

`CardDeskService` owns quote validation and the transition rules. It delegates card operations to `CardDeskPartnerAdapter` (catalog, issue, refill, status, balance, freeze, hostedFrame) and would delegate on-chain settlement to `CardDeskSettlementAdapter` (load, accept, confirm, fail, refund). The mock partner adapter provides idempotent refill with configurable success/failure/pending outcomes. The mock settlement adapter throws an explicit error that contracts are not deployed.

Routes reuse existing owner authentication and transaction-scoped idempotency. The fixture quote binds to the owner's current card, and the card must still be active when loading or accepting. Fixture events do not feed the normal payment history or WebSocket stream.

### Integration gates

The production flow must not be enabled until these external dependencies are confirmed:

1. **Partner API and capabilities**: finalized sandbox and production endpoints, confirmed support for issue/refill/balance/transactions/freeze/hostedFrame operations, webhook authentication secret, rate limits, and idempotency guarantees.
2. **Deployed Card Desk contracts**: verified addresses on target networks, deployed ABIs matching `CardDeskSettlementAdapter` interface, confirmed signer custody (Safe/KMS/offline confirmer), and security review approval.
3. **Operational procedures**: webhook retry policy, confirmer key rotation, escrow reconciliation, refund deadline monitoring, and incident response for stuck loads.
4. **Testing**: end-to-end simulation with testnet contracts, partner sandbox, and real webhook delivery; concurrent load acceptance and partner outcome handling; refund deadline enforcement under clock skew.

Do not enable production settlement until all gates are cleared. The fixture-only path with mock adapters allows safe feature development and testing without risk to real funds or partner integrations.

