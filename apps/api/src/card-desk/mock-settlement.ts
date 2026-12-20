import type { CardDeskSettlementAdapter } from './ports.ts';
import type { CardDeskKind } from '../../../../packages/api-contracts/src/index.ts';

/**
 * Mock settlement adapter used in fixture and testnet modes before deployed contracts.
 * Every call reports that the settlement layer is unavailable; no on-chain transactions are signed or broadcast.
 */
export class MockCardDeskSettlement implements CardDeskSettlementAdapter {
  async load(input: { quoteId: string; payer: string; kind: CardDeskKind; amountCents: bigint; feeCents: bigint; partnerFeeCents: bigint }): Promise<string> {
    throw new Error(`Card Desk settlement layer is not deployed: cannot escrow ${input.amountCents} cents for ${input.payer}.`);
  }

  async accept(loadId: string): Promise<void> {
    throw new Error(`Card Desk settlement layer is not deployed: cannot accept load ${loadId}.`);
  }

  async confirm(loadId: string, partnerReference: string): Promise<void> {
    throw new Error(`Card Desk settlement layer is not deployed: cannot confirm load ${loadId} with partner reference ${partnerReference}.`);
  }

  async fail(loadId: string): Promise<void> {
    throw new Error(`Card Desk settlement layer is not deployed: cannot fail load ${loadId}.`);
  }

  async refund(loadId: string): Promise<void> {
    throw new Error(`Card Desk settlement layer is not deployed: cannot refund load ${loadId}.`);
  }
}
