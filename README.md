<div align="center">

<img src="apps/web/dist/assets/noklith-icon-256.png" alt="Noklith logo" width="96">

# Noklith

**Self-custodial money infrastructure for the Robinhood Chain ecosystem.**

A passkey-first smart account, programmable card desk, and tokenized asset custody layer.

[Website](https://noklith.com) &nbsp;·&nbsp; [Documentation](docs/) &nbsp;·&nbsp; [API Reference](docs/api.md)

<br>

![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24-339933?style=flat-square&logo=node.js&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5.x-000000?style=flat-square&logo=fastify&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-336791?style=flat-square&logo=postgresql&logoColor=white)
![viem](https://img.shields.io/badge/viem-EVM-6366f1?style=flat-square)
![Robinhood Chain](https://img.shields.io/badge/Robinhood_Chain-USDG-00c805?style=flat-square)

</div>

<br>

<table>
<tr>
<td width="33%" valign="top">

### Passkey-first accounts
Every user gets a Kernel smart account owned by a WebAuthn passkey. Backup signer, social recovery, and cross-chain deployment batches are built in. No seed phrase, no custodian.

</td>
<td width="33%" valign="top">

### Card Desk with escrow
Card loads move through an on-chain escrow state machine: quote, load, accept, confirm or fail. Confirmers attest partner outcomes 2-of-3. Refunds are guaranteed by contract deadlines, not tickets.

</td>
<td width="33%" valign="top">

### Programmable money
Sub-accounts (slabs) with their own rules, shared multi-signer slabs, automated Float refills, payday splits, bill cards, and tokenized treasury positions.

</td>
</tr>
</table>

## Architecture

Noklith is a monorepo with separate deployable services and shared contract definitions.

```
noklith/
├── apps/
│   ├── api/          Fastify API, PostgreSQL ledger, Card Desk, account services
│   ├── web/          Website and account dashboard (static build)
│   └── ios/          SwiftUI app shell (optional)
├── packages/
│   ├── api-contracts/  Shared TypeScript + JSON Schema wire definitions
│   └── contracts/      Solidity contracts (Card Desk settlement, factories)
├── deploy/           Caddy + Docker Compose production stack
├── docs/             Architecture, API, operations and security docs
└── scripts/          Development and CI helper scripts
```

### Core services (apps/api)

| Domain | Responsibility |
|---|---|
| **Auth** | SIWE (EOA sign-in), passkey challenges, session management, rate limiting |
| **Accounts** | Kernel account deployment, passkey/backup signers, guardian recovery, nonce tracking |
| **Card Desk** | Escrow quote/load lifecycle, partner adapter (IZIPAY), confirmer attestation |
| **Funding** | Stablecoin top-ups via ERC-20 transfer verification, personal deposit addresses |
| **Ledger** | Immutable append-only entries, available/held balance derivation |
| **Risk** | Velocity limits, drain detection, sanctions screening at quote time |
| **Park/Stocks** | Tokenized asset custody, fractional positions, cost-basis tracking |

## Quick start

Requires **Node.js 24** and PostgreSQL 18 (or Docker for the bundled compose file).

```bash
cd apps/api
npm ci --ignore-scripts
npm run check          # TypeScript type check
npm test               # Full test suite (PGlite by default)
npm run dev:fixture    # Local API with fixture data on http://127.0.0.1:3000
```

For a real PostgreSQL instance:

```bash
docker compose up -d
cp .env.example .env
npm run migrate
npm start
```

The `dev:fixture` entry point runs the complete Fastify HTTP API against an embedded PostgreSQL WASM database. It serves synthetic card/ledger data and never connects to a wallet or blockchain.

## Development principles

1. **Money is never a float.** Dollar amounts are integer cents as strings; token amounts use their smallest units.
2. **The issuer is the source of truth.** Card balance discrepancies are recorded as ledger entries, never silently overwritten.
3. **No keys in the app or repo.** Signing happens in the user's wallet. Server configuration comes from environment variables.
4. **Idempotency is mandatory.** Card creation, state changes, and funding requests require `Idempotency-Key`.
5. **State transitions are constrained.** Database CHECK constraints and row locks prevent invalid transitions under concurrency.
6. **Balances derive from deltas.** There is no mutable `balance` column; every cent is traceable to a ledger entry.

## Testing

The test suite runs against PGlite (PostgreSQL WASM) by default and covers API routes, authentication, card events, funding verification, deposits, event streaming, risk rules, RPC bounds, and monetary arithmetic.

For full PostgreSQL concurrency tests (row locks, advisory locks, parallel sessions), set `TEST_POSTGRES_URL` to an isolated database:

```bash
TEST_POSTGRES_URL=postgresql://... npm test
```

CI runs on every push via `.github/workflows/api-checks.yml`: type checking, PGlite tests, real PostgreSQL tests, loopback smoke scenario, npm audit, and gitleaks.

## Documentation

| Document | Contents |
|---|---|
| [API](docs/api.md) | Routes, contracts, error shapes, persistence boundaries |
| [Auth](docs/auth.md) | SIWE flow, challenge binding, session lifecycle |
| [Funding](docs/funding.md) | Top-up state machine, chain verification, issuer credit retry |
| [Deposits](docs/deposits.md) | Personal deposit addresses, xpub derivation, block scanning |
| [Card Desk](docs/card-desk-foundation.md) | Escrow lifecycle, partner capabilities, integration gates |
| [Backend extensions](docs/backend-foundation-extensions.md) | Account abstraction, Park custody, integration checklist |
| [Operations](docs/operations.md) | Server setup, deployment, backups, rollback |
| [Mainnet](docs/mainnet.md) | Production switch checklist, live issuer requirements |

## Security

Noklith never stores card numbers, CVVs, expiries, or plaintext identity data. Card details are delivered directly to the user's email or hosted frame. The database keeps only card ID, last four digits, status, and balance.

- **PCI scope**: SAQ-A. No card data touches Noklith systems.
- **Identity data**: Cardholder name and email are encrypted client-side to the passkey, held only during the partner request, and reduced to a `deliveryHash` afterward.
- **Signer separation**: Confirmer keys, automation session keys, and treasury keys live on separate infrastructure with distinct custody.
- **Mainnet gates**: Real stablecoins require `NETWORK_MODE=mainnet`, `MAINNET_ENABLED=true`, and a live IZIPAY key. All three must be explicit.

Do not commit `.env` files, API keys, seed phrases, or private keys. The repository includes gitleaks configuration to catch accidental secret commits.

## Deployment

Production runs on a VPS with Docker Compose: PostgreSQL 18.3 (internal network), the API container (Node 24), and Caddy (TLS termination behind Cloudflare). The `deploy/deploy.sh` script builds a release archive, verifies CI checks, backs up the database, runs migrations, and activates the new version with rollback support.

See [docs/operations.md](docs/operations.md) for the full deployment procedure, backup verification, and rollback instructions.

## License

[MIT](LICENSE) for the original Noklith code. Third-party assets, fonts, and marks keep their own licenses (see `apps/web/dist/assets/` license files and `packages/contracts/` notices).

---

<div align="center">

**Your money stays in your keys until you send it to your card.**

</div>
