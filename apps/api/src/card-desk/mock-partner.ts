import type { CardDeskPartnerAdapter, CardDeskPartnerOutcome, CardDeskCapabilities, CardDeskProduct } from './ports.ts';

/**
 * Deterministic mock partner used only in fixture mode and tests. It never contacts a card
 * network and never issues payable card details: every product is labelled as a simulation.
 */
export class MockCardDeskPartner implements CardDeskPartnerAdapter {
  readonly capabilities: CardDeskCapabilities;
  private readonly calls = new Map<string, CardDeskPartnerOutcome>();
  private readonly balances = new Map<string, bigint>();
  private refillResult: 'succeeded' | 'failed' | 'pending';

  constructor(options: { capabilities?: Partial<CardDeskCapabilities>; refillResult?: 'succeeded' | 'failed' | 'pending' } = {}) {
    this.capabilities = { issue: true, refill: true, balance: true, transactions: true, freeze: true, hostedFrame: false,
      ...options.capabilities };
    this.refillResult = options.refillResult ?? 'succeeded';
  }

  setRefillResult(result: 'succeeded' | 'failed' | 'pending') { this.refillResult = result; }

  async catalog(): Promise<CardDeskProduct[]> {
    return [{ productId: 'mock-visa', network: 'visa', regions: ['US', 'EU'], minLoadCents: 100n,
      maxLoadCents: 100_000n, currency: 'USD' }];
  }

  async issue(input: { productId: string; amountCents: bigint; deliveryEmail: string; name: string;
    idempotencyKey: string }): Promise<CardDeskPartnerOutcome> {
    if (!this.capabilities.issue) return { state: 'failed', partnerReference: null };
    const existing = this.calls.get(input.idempotencyKey);
    if (existing) return existing;
    const result: CardDeskPartnerOutcome = { state: 'succeeded', partnerReference: `mock-card-${input.idempotencyKey.slice(0, 8)}` };
    this.calls.set(input.idempotencyKey, result);
    return result;
  }

  async refill(input: { cardReference: string; amountCents: bigint; idempotencyKey: string }): Promise<CardDeskPartnerOutcome> {
    if (!this.capabilities.refill) return { state: 'failed', partnerReference: null };
    const existing = this.calls.get(input.idempotencyKey);
    if (existing) return existing;
    const result: CardDeskPartnerOutcome = { state: this.refillResult,
      partnerReference: `mock-refill-${input.idempotencyKey.slice(0, 8)}` };
    if (result.state === 'pending') return result;
    this.calls.set(input.idempotencyKey, result);
    if (result.state === 'succeeded') this.balances.set(input.cardReference, (this.balances.get(input.cardReference) ?? 0n) + input.amountCents);
    return result;
  }

  async status(reference: string): Promise<CardDeskPartnerOutcome> {
    for (const outcome of this.calls.values()) {
      if (outcome.partnerReference === reference) return outcome;
    }
    return { state: 'pending', partnerReference: reference };
  }

  async balance(cardReference: string): Promise<bigint> { return this.balances.get(cardReference) ?? 0n; }

  async freeze(): Promise<void> { /* mock partner has no state to change */ }
}
