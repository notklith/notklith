import type { CardDeskKind } from '../../../../packages/api-contracts/src/index.ts';

export interface CardDeskCapabilities {
  issue: boolean;
  refill: boolean;
  balance: boolean;
  transactions: boolean;
  freeze: boolean;
  hostedFrame: boolean;
}

export interface CardDeskPartnerOutcome {
  state: 'succeeded' | 'failed' | 'pending';
  partnerReference: string | null;
}

export interface CardDeskProduct {
  productId: string;
  network: string;
  regions: string[];
  minLoadCents: bigint;
  maxLoadCents: bigint;
  currency: string;
}

/** Partner boundary for the specification's card issue/refill flow. No implementation is enabled yet. */
export interface CardDeskPartnerAdapter {
  readonly capabilities: CardDeskCapabilities;
  catalog(): Promise<CardDeskProduct[]>;
  issue(input: { productId: string; amountCents: bigint; deliveryEmail: string; name: string; idempotencyKey: string }): Promise<CardDeskPartnerOutcome>;
  refill?(input: { cardReference: string; amountCents: bigint; idempotencyKey: string }): Promise<CardDeskPartnerOutcome>;
  status(reference: string): Promise<CardDeskPartnerOutcome>;
  balance?(cardReference: string): Promise<bigint>;
  freeze?(cardReference: string, frozen: boolean): Promise<void>;
  hostedFrameUrl?(cardReference: string): Promise<string>;
}

/** Chain/contract boundary. Values are opaque until the deployed ABI and EIP-712 signing policy are approved. */
export interface CardDeskSettlementAdapter {
  load(input: { quoteId: string; payer: string; kind: CardDeskKind; amountCents: bigint; feeCents: bigint; partnerFeeCents: bigint }): Promise<string>;
  accept(loadId: string): Promise<void>;
  confirm(loadId: string, partnerReference: string): Promise<void>;
  fail(loadId: string): Promise<void>;
  refund(loadId: string): Promise<void>;
}
