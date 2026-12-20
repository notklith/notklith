import type { ParkCustodyAdapter, ParkAsset, ParkQuote, ParkOrderResult } from './ports.ts';

/**
 * Mock custody adapter for testing Park/Stocks without a real provider. Returns synthetic
 * quotes and simulates settled orders. Use only in fixture and test modes.
 */
export class MockParkCustody implements ParkCustodyAdapter {
  private readonly orders = new Map<string, ParkOrderResult>();
  private readonly pooledBalances = new Map<string, bigint>();

  async catalog(): Promise<ParkAsset[]> {
    return [
      { ticker: 'SPY', name: 'SPDR S&P 500 ETF', assetType: 'etf', minPurchaseCents: 1000n, maxPurchaseCents: 1000000n, tradingEnabled: true },
      { ticker: 'AAPL', name: 'Apple Inc.', assetType: 'stock', minPurchaseCents: 1000n, maxPurchaseCents: 1000000n, tradingEnabled: true },
      { ticker: 'GLD', name: 'SPDR Gold Trust', assetType: 'commodity', minPurchaseCents: 1000n, maxPurchaseCents: 1000000n, tradingEnabled: true },
    ];
  }

  async quote(ticker: string): Promise<ParkQuote> {
    const now = new Date();
    const prices: Record<string, bigint> = { SPY: 45000n, AAPL: 18000n, GLD: 19500n };
    return {
      ticker,
      priceCentsPerShare: prices[ticker] ?? 10000n,
      quotedAt: now,
      expiresAt: new Date(now.getTime() + 60_000),
    };
  }

  async buy(input: { ticker: string; quantityMicro: bigint; maxPriceCentsPerShare: bigint; idempotencyKey: string }): Promise<ParkOrderResult> {
    const existing = this.orders.get(input.idempotencyKey);
    if (existing) return existing;
    const quote = await this.quote(input.ticker);
    const result: ParkOrderResult = {
      externalReference: `mock-buy-${input.idempotencyKey.slice(0, 8)}`,
      status: 'settled',
      quantityMicro: input.quantityMicro,
      priceCentsPerShare: quote.priceCentsPerShare,
      totalCents: (input.quantityMicro * quote.priceCentsPerShare) / 1_000_000n,
      feeCents: 0n,
      settledAt: new Date(),
    };
    this.orders.set(input.idempotencyKey, result);
    this.pooledBalances.set(input.ticker, (this.pooledBalances.get(input.ticker) ?? 0n) + input.quantityMicro);
    return result;
  }

  async sell(input: { ticker: string; quantityMicro: bigint; minPriceCentsPerShare: bigint; idempotencyKey: string }): Promise<ParkOrderResult> {
    const existing = this.orders.get(input.idempotencyKey);
    if (existing) return existing;
    const quote = await this.quote(input.ticker);
    const result: ParkOrderResult = {
      externalReference: `mock-sell-${input.idempotencyKey.slice(0, 8)}`,
      status: 'settled',
      quantityMicro: input.quantityMicro,
      priceCentsPerShare: quote.priceCentsPerShare,
      totalCents: (input.quantityMicro * quote.priceCentsPerShare) / 1_000_000n,
      feeCents: 0n,
      settledAt: new Date(),
    };
    this.orders.set(input.idempotencyKey, result);
    this.pooledBalances.set(input.ticker, (this.pooledBalances.get(input.ticker) ?? 0n) - input.quantityMicro);
    return result;
  }

  async orderStatus(externalReference: string): Promise<ParkOrderResult> {
    for (const order of this.orders.values()) {
      if (order.externalReference === externalReference) return order;
    }
    throw new Error(`Order ${externalReference} not found in mock custody.`);
  }

  async pooledBalance(ticker: string): Promise<bigint> {
    return this.pooledBalances.get(ticker) ?? 0n;
  }
}
