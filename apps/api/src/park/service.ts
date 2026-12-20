import type { Database, SQLConnection } from '../database.ts';
import type { ParkCustodyAdapter, ParkOrderResult } from './ports.ts';
import { APIProblem } from '../errors.ts';

interface PositionRow {
  user_id: string;
  ticker: string;
  quantity_micro: string;
  cost_basis_cents: string;
  last_updated_at: Date;
  [key: string]: unknown;
}

interface TransactionRow {
  transaction_id: string;
  user_id: string;
  ticker: string;
  transaction_type: 'buy' | 'sell';
  quantity_micro: string;
  price_cents_per_share: string;
  total_cents: string;
  fee_cents: string;
  external_reference: string | null;
  idempotency_key: string | null;
  status: string;
  created_at: Date;
  settled_at: Date | null;
  [key: string]: unknown;
}

export class ParkService {
  private readonly db: Database;
  private readonly custody: ParkCustodyAdapter;

  constructor(db: Database, custody: ParkCustodyAdapter) {
    this.db = db;
    this.custody = custody;
  }

  catalog() { return this.custody.catalog(); }

  async quote(ticker: string) { return this.custody.quote(ticker); }

  async buy(input: { userID: string; ticker: string; quantityMicro: bigint; maxPriceCentsPerShare: bigint; idempotencyKey: string }): Promise<TransactionRow> {
    return this.db.transaction(async tx => {
      const existing = await tx.query<TransactionRow>(
        'SELECT * FROM park_transactions WHERE user_id = $1 AND idempotency_key = $2',
        [input.userID, input.idempotencyKey]);
      if (existing.rows[0]) return existing.rows[0];

      const result = await this.custody.buy({ ticker: input.ticker, quantityMicro: input.quantityMicro,
        maxPriceCentsPerShare: input.maxPriceCentsPerShare, idempotencyKey: input.idempotencyKey });
      
      if (result.status === 'pending') {
        const pending = await tx.query<TransactionRow>(`INSERT INTO park_transactions
          (user_id, ticker, transaction_type, quantity_micro, price_cents_per_share, total_cents, fee_cents, external_reference, idempotency_key, status, created_at)
          VALUES ($1,$2,'buy',$3,$4,$5,$6,$7,$8,'pending',now()) RETURNING *`,
        [input.userID, input.ticker, result.quantityMicro.toString(), result.priceCentsPerShare.toString(),
          result.totalCents.toString(), result.feeCents.toString(), result.externalReference, input.idempotencyKey]);
        return pending.rows[0]!;
      }

      if (result.status === 'failed') throw new APIProblem(502, 'custody_failed', 'Custody provider rejected the order.');

      const transaction = await tx.query<TransactionRow>(`INSERT INTO park_transactions
        (user_id, ticker, transaction_type, quantity_micro, price_cents_per_share, total_cents, fee_cents, external_reference, idempotency_key, status, created_at, settled_at)
        VALUES ($1,$2,'buy',$3,$4,$5,$6,$7,$8,'settled',now(),$9) RETURNING *`,
      [input.userID, input.ticker, result.quantityMicro.toString(), result.priceCentsPerShare.toString(),
        result.totalCents.toString(), result.feeCents.toString(), result.externalReference, input.idempotencyKey,
        result.settledAt?.toISOString() ?? new Date().toISOString()]);

      await tx.query(`INSERT INTO park_positions (user_id, ticker, quantity_micro, cost_basis_cents, last_updated_at)
        VALUES ($1,$2,$3,$4,now())
        ON CONFLICT (user_id, ticker) DO UPDATE SET
          quantity_micro = park_positions.quantity_micro + EXCLUDED.quantity_micro,
          cost_basis_cents = park_positions.cost_basis_cents + EXCLUDED.cost_basis_cents,
          last_updated_at = now()`,
      [input.userID, input.ticker, result.quantityMicro.toString(), result.totalCents.toString()]);

      return transaction.rows[0]!;
    });
  }

  async getPosition(userID: string, ticker: string): Promise<PositionRow | null> {
    const result = await this.db.query<PositionRow>('SELECT * FROM park_positions WHERE user_id = $1 AND ticker = $2', [userID, ticker]);
    return result.rows[0] ?? null;
  }

  async listPositions(userID: string): Promise<PositionRow[]> {
    const result = await this.db.query<PositionRow>('SELECT * FROM park_positions WHERE user_id = $1 ORDER BY ticker', [userID]);
    return result.rows;
  }
}
