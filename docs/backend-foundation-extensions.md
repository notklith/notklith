# Backend Foundation Extensions

This document summarizes the new domains added to the crypto-card API backend. All implementations use mock adapters and are safe for fixture/test modes. Production deployment requires additional integration work documented in the gates below.

## 1. Card Desk (Physical Card Top-ups)

**Status**: Fixture-only, no production settlement

### What was added
- Partner adapter interface (`CardDeskPartnerAdapter`) for card provider operations: catalog, issue, refill, status, balance, freeze
- Settlement adapter interface (`CardDeskSettlementAdapter`) for on-chain escrow (not implemented)
- Mock partner with idempotent refill, configurable success/failure/pending outcomes
- Database migrations: quotes, loads, events, partner_reference, webhooks
- Quote → Load → Accept → Settle state machine with refund deadlines
- Fixture outcome endpoint for testing settlement without real transactions

### Integration gates for production
- [ ] Partner API finalized: endpoints, authentication, webhooks, rate limits
- [ ] Deployed Card Desk contracts: verified addresses, ABI, signer custody
- [ ] Operational procedures: webhook retry, reconciliation, refund monitoring
- [ ] End-to-end testing with partner sandbox and testnet contracts

**Tests**: 4 passing (lifecycle, journaling, partner retry, isolation)

---

## 2. Account Abstraction (Smart Contract Wallets)

**Status**: Mock adapters, no bundler/paymaster integration

### What was added
- Account adapter interface (`AccountAdapter`) for Kernel ECDSA, Kernel Passkey, EOA
- Bundler and paymaster adapter interfaces (`BundlerAdapter`, `PaymasterAdapter`)
- Mock implementations: compute counterfactual addresses, build initCode, encode execute
- `AccountService` for deployment state tracking and nonce management
- Database migration: accounts table with deployment state, guardians, recovery threshold

### Integration gates for production
- [ ] EntryPoint v0.6/v0.7 addresses confirmed for target networks
- [ ] Bundler provider selected: API keys, rate limits, monitoring
- [ ] Paymaster policy: sponsorship rules, gas price limits, abuse detection
- [ ] Passkey credential storage: WebAuthn backend, recovery flow
- [ ] Kernel factory deployment: audit, addresses, salt derivation

**Tests**: 1 passing (counterfactual address, deployment, nonce)

---

## 3. Park/Stocks (Tokenized Asset Trading)

**Status**: Mock custody, no real broker integration

### What was added
- Custody adapter interface (`ParkCustodyAdapter`) for tokenized asset trading
- Mock custody with synthetic quotes for SPY, AAPL, GLD
- Database migrations: positions (quantity_micro, cost_basis_cents), transactions (buy/sell with idempotency)
- `ParkService` for idempotent buy operations and position tracking
- Pooled balance reconciliation interface (not enforced)

### Integration gates for production
- [ ] Custody provider selected: API access, compliance approval, fee structure
- [ ] Asset catalog finalized: tickers, trading hours, minimum purchase amounts
- [ ] Reconciliation procedures: pooled balance checks, transaction settlement monitoring
- [ ] Webhook processing: order status updates, failure handling, retry policy
- [ ] Tax reporting: cost basis calculation, realized gains, 1099 preparation

**Tests**: 1 passing (buy idempotency, position updates, catalog)

---

## Safety Notes

1. **No real funds at risk**: All adapters throw explicit errors when attempting operations without configured external services.
2. **Mock-only execution**: Fixture mode uses deterministic mock responses. Production paths are blocked until integration gates are cleared.
3. **Idempotency enforced**: Card Desk uses load-level idempotency keys, Park uses transaction-level idempotency_key with unique constraints.
4. **State machine constraints**: Database CHECK constraints prevent invalid state transitions (e.g., SETTLED without partner_reference).
5. **Audit trails**: Card Desk events table, Park transactions table preserve full history for reconciliation and compliance.

## Next Steps

Before enabling any production path:
1. Review and approve integration partner agreements
2. Deploy and audit smart contracts (Card Desk settlement, AA factory/EntryPoint)
3. Set up operational monitoring: stuck transactions, refund deadlines, pooled balance drift
4. Implement webhook processors with at-least-once delivery and duplicate detection
5. Load test with partner sandboxes to confirm rate limits and retry behavior
