export interface ParkAsset {
  ticker: string;
  name: string;
  assetType: 'stock' | 'etf' | 'commodity';
  minPurchaseCents: bigint;
  maxPurchaseCents: bigint;
  tradingEnabled: boolean;
}

export interface ParkQuote {
  ticker: string;
  priceCentsPerShare: bigint;
  quotedAt: Date;
  expiresAt: Date;
}

export interface ParkOrderResult {
  externalReference: string;
  status: 'pending' | 'settled' | 'failed';
  quantityMicro: bigint;
  priceCentsPerShare: bigint;
  totalCents: bigint;
  feeCents: bigint;
  settledAt?: Date;
}

/** Custody provider boundary for tokenized asset trading. No implementation is enabled yet. */
export interface ParkCustodyAdapter {
  /** List available assets for trading. */
  catalog(): Promise<ParkAsset[]>;
  
  /** Get current price quote for an asset. */
  quote(ticker: string): Promise<ParkQuote>;
  
  /** Submit a buy order. Returns external reference and pending status. */
  buy(input: { ticker: string; quantityMicro: bigint; maxPriceCentsPerShare: bigint; idempotencyKey: string }): Promise<ParkOrderResult>;
  
  /** Submit a sell order. */
  sell(input: { ticker: string; quantityMicro: bigint; minPriceCentsPerShare: bigint; idempotencyKey: string }): Promise<ParkOrderResult>;
  
  /** Check order status by external reference. */
  orderStatus(externalReference: string): Promise<ParkOrderResult>;
  
  /** Get total pooled custody balance for a ticker across all users (for reconciliation). */
  pooledBalance(ticker: string): Promise<bigint>;
}
