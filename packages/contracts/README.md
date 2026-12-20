# Card Desk contracts

Solidity contracts for the Card Desk escrow and settlement layer. These contracts are not deployed yet and must not be used for production funds.

## Prerequisites

- [Foundry](https://book.getfoundry.sh/getting-started/installation)
- Solidity 0.8.20+

## Build and test

```bash
forge build
forge test
```

## Deployment

Deployment addresses, ABIs, and signer custody are not finalized. Do not deploy these contracts without security review and operational approval.

## Integration

The TypeScript `CardDeskSettlementAdapter` in `apps/api/src/card-desk/ports.ts` defines the backend integration boundary. The deployed contract must implement the escrow state machine, signature verification, and refund deadlines described in `docs/card-desk-foundation.md`.
