import { randomUUID } from 'node:crypto';
import type { CardDeskKind, CardDeskLoad, CardDeskQuote, CardDeskStatus } from '../../../../packages/api-contracts/src/index.ts';
import type { Database, SQLConnection } from '../database.ts';
import { APIProblem } from '../errors.ts';
import type { CardDeskPartnerAdapter, CardDeskPartnerOutcome } from './ports.ts';
import { MockCardDeskPartner } from './mock-partner.ts';

type QuoteInput = { cardRef?: string; deliveryHash: string; amountCents: string; feeCents: string;
  partnerFeeCents: string; kind: CardDeskKind; termsHash: string };
type QuoteRow = {
  quote_id: string; payer: string; card_ref: string; delivery_hash: string;
  amount_cents: string; fee_cents: string; partner_fee_cents: string; kind: CardDeskKind;
  expires_at: Date; terms_hash: string; used_at: Date | null;
};
type LoadRow = QuoteRow & {
  load_id: string; status: CardDeskStatus; accepted_at: Date | null; accept_by: Date;
  refund_after: Date; outcome_at: Date | null; created_at: Date;
  partner_reference: string | null; partner_settled_at: Date | null;
};
type TransitionReason = 'load_created' | 'load_accepted' | 'partner_settled' | 'partner_failed' | 'accept_timeout' | 'outcome_timeout';
type LoadAction = 'accept' | 'refund-expired' | { action: 'settled' | 'failed'; partnerReference: string | null };

const HASH = /^0x[0-9a-f]{64}$/;
const MAX_FEE_BPS = 250n;
const REFUND_DELAY_MS = 72 * 60 * 60 * 1000;
const ACCEPT_DELAY_MS = 10 * 60 * 1000;
const LOAD_SELECT = `SELECT l.*, q.payer, q.card_ref, q.delivery_hash, q.amount_cents, q.fee_cents,
  q.partner_fee_cents, q.kind, q.expires_at, q.terms_hash, q.used_at
  FROM card_desk_loads l JOIN card_desk_quotes q
    ON q.quote_id = l.quote_id AND q.user_id = l.user_id
  WHERE l.load_id = $1 AND l.user_id = $2`;

function viewQuote(row: QuoteRow): CardDeskQuote {
  return { quote_id: row.quote_id, payer: row.payer, card_ref: row.card_ref, delivery_hash: row.delivery_hash,
    amount_cents: row.amount_cents, fee_cents: row.fee_cents, partner_fee_cents: row.partner_fee_cents,
    kind: row.kind, expiry: row.expires_at.toISOString(), terms_hash: row.terms_hash };
}

function viewLoad(row: LoadRow): CardDeskLoad {
  return { ...viewQuote(row), load_id: row.load_id, status: row.status, created_at: row.created_at.toISOString(),
    accepted_at: row.accepted_at?.toISOString() ?? null, accept_by: row.accept_by.toISOString(),
    refund_after: row.refund_after.toISOString(), outcome_at: row.outcome_at?.toISOString() ?? null,
    partner_reference: row.partner_reference, simulation: true };
}

async function recordTransition(tx: SQLConnection, loadID: string, from: CardDeskStatus | null, to: CardDeskStatus,
  reason: TransitionReason, now: Date): Promise<void> {
  await tx.query(`INSERT INTO card_desk_events (load_id, from_status, to_status, reason, occurred_at)
    VALUES ($1,$2,$3,$4,$5)`, [loadID, from, to, reason, now.toISOString()]);
}

/** Fixture only: records the lifecycle without moving funds, calling an issuer, or signing transactions. */
export class CardDeskService {
  private readonly db: Database;
  private readonly now: () => Date;
  private readonly partner: CardDeskPartnerAdapter;

  constructor(db: Database, now = () => new Date(), partner: CardDeskPartnerAdapter = new MockCardDeskPartner()) {
    this.db = db; this.now = now; this.partner = partner;
  }

  get capabilities() { return this.partner.capabilities; }

  catalog() { return this.partner.catalog(); }

  private async activeCard(connection: SQLConnection, userID: string, expectedID?: string): Promise<string> {
    const { rows: [card] } = await connection.query<{ id: string; status: string }>(
      'SELECT id, status FROM cards WHERE user_id = $1 FOR UPDATE', [userID]);
    if (!card) throw new APIProblem(409, 'card_required', 'Create your card before requesting a card load.');
    if (card.status !== 'active' || (expectedID && card.id !== expectedID)) {
      throw new APIProblem(409, 'card_state_conflict', 'This card is not available for a load.');
    }
    return card.id;
  }

  async createQuote(userID: string, input: QuoteInput, connection?: SQLConnection): Promise<CardDeskQuote> {
    if (!HASH.test(input.deliveryHash) || !HASH.test(input.termsHash)) throw new APIProblem(400, 'invalid_hash', 'Card terms and delivery hashes must be lowercase 32-byte hashes.');
    const cents = (value: string) => /^(0|[1-9][0-9]{0,17})$/.test(value) ? BigInt(value) : -1n;
    const amount = cents(input.amountCents), fee = cents(input.feeCents), partnerFee = cents(input.partnerFeeCents);
    if (amount <= 0n || fee < 0n || partnerFee < 0n || fee * 10_000n > amount * MAX_FEE_BPS) {
      throw new APIProblem(422, 'invalid_quote_amount', 'The amount or Noklith fee is outside the supported range.');
    }
    const work = async (tx: SQLConnection) => {
      const cardID = await this.activeCard(tx, userID);
      // Fixtures have one card per owner. Partner card references are never accepted from the caller.
      if (input.cardRef !== undefined && input.cardRef !== cardID) throw new APIProblem(400, 'invalid_card_ref', 'Card reference is invalid.');
      const now = this.now(), expiry = new Date(now.getTime() + 60_000);
      const result = await tx.query<QuoteRow>(`INSERT INTO card_desk_quotes
        (quote_id, user_id, payer, card_ref, delivery_hash, amount_cents, fee_cents, partner_fee_cents, kind, expires_at, terms_hash, created_at)
        VALUES ($1,$2,$3,$3::uuid::text,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [randomUUID(), userID, cardID, input.deliveryHash, amount.toString(), fee.toString(), partnerFee.toString(),
        input.kind, expiry.toISOString(), input.termsHash, now.toISOString()]);
      return viewQuote(result.rows[0]!);
    };
    return connection ? work(connection) : this.db.transaction(work);
  }

  async load(userID: string, quoteID: string, connection?: SQLConnection): Promise<CardDeskLoad> {
    const work = async (tx: SQLConnection) => {
      const result = await tx.query<QuoteRow>('SELECT * FROM card_desk_quotes WHERE quote_id = $1 AND user_id = $2 FOR UPDATE',
        [quoteID, userID]);
      const quote = result.rows[0];
      if (!quote) throw new APIProblem(404, 'quote_not_found', 'Card Desk quote not found.');
      if (quote.used_at) throw new APIProblem(409, 'quote_already_used', 'This Card Desk quote has already been used.');
      await this.activeCard(tx, userID, quote.payer);
      const now = this.now();
      if (quote.expires_at.getTime() <= now.getTime()) throw new APIProblem(409, 'quote_expired', 'This Card Desk quote has expired.');
      const loadID = randomUUID();
      const { rows: [load] } = await tx.query<LoadRow>(`INSERT INTO card_desk_loads
        (load_id, quote_id, user_id, status, accept_by, refund_after, created_at)
        VALUES ($1,$2,$3,'ESCROWED',$4,$5,$6) RETURNING *`,
      [loadID, quoteID, userID, new Date(now.getTime() + ACCEPT_DELAY_MS).toISOString(),
        new Date(now.getTime() + REFUND_DELAY_MS).toISOString(), now.toISOString()]);
      await tx.query('UPDATE card_desk_quotes SET used_at = $2 WHERE quote_id = $1', [quoteID, now.toISOString()]);
      await recordTransition(tx, loadID, null, 'ESCROWED', 'load_created', now);
      return viewLoad({ ...quote, ...load! });
    };
    return connection ? work(connection) : this.db.transaction(work);
  }

  accept(userID: string, loadID: string, connection?: SQLConnection): Promise<CardDeskLoad> {
    return this.transition(userID, loadID, 'accept', connection);
  }

  async recordFixtureOutcome(userID: string, loadID: string, outcome: 'settled' | 'failed', connection?: SQLConnection): Promise<CardDeskLoad> {
    if (outcome === 'failed') return this.transition(userID, loadID, { action: 'failed', partnerReference: null }, connection);
    if (!this.partner.capabilities.refill || !this.partner.refill) {
      throw new APIProblem(503, 'partner_capability_unavailable', 'Card refills are not available for this partner.');
    }
    const load = connection ? await this.findLoad(connection, userID, loadID) : await this.findLoad(this.db, userID, loadID);
    if (load.status !== 'ACCEPTED') throw new APIProblem(409, 'load_state_conflict', 'A partner outcome requires an accepted load.');
    const result = await this.partner.refill({ cardReference: load.card_ref, amountCents: BigInt(load.amount_cents), idempotencyKey: `card-desk-${loadID}` });
    if (result.state === 'pending') throw new APIProblem(503, 'partner_pending', 'The card partner has not confirmed the load yet.');
    if (result.state !== 'succeeded' || !result.partnerReference) {
      return this.transition(userID, loadID, { action: 'failed', partnerReference: result.partnerReference }, connection);
    }
    return this.transition(userID, loadID, { action: 'settled', partnerReference: result.partnerReference }, connection);
  }

  refundExpired(userID: string, loadID: string, connection?: SQLConnection): Promise<CardDeskLoad> {
    return this.transition(userID, loadID, 'refund-expired', connection);
  }

  async getLoad(userID: string, loadID: string): Promise<CardDeskLoad> {
    return viewLoad(await this.findLoad(this.db, userID, loadID));
  }

  /** Durable partner webhook intake. Repeats are detected by partner reference and the load's terminal state. */
  async receivePartnerWebhook(input: { loadID: string; eventType: 'refill_succeeded' | 'refill_failed' | 'refund_completed';
    partnerReference: string; payload: Record<string, unknown> }): Promise<{ duplicate: boolean }> {
    return this.db.transaction(async tx => {
      // Webhooks are partner-authenticated, not user-scoped: lock the load by its own ID.
      const result = await tx.query<{ status: CardDeskStatus; partner_reference: string | null }>(
        'SELECT status, partner_reference FROM card_desk_loads WHERE load_id = $1 FOR UPDATE', [input.loadID]);
      const load = result.rows[0];
      if (!load) throw new APIProblem(404, 'load_not_found', 'Card Desk load not found.');
      if (load.partner_reference === input.partnerReference && load.status !== 'ACCEPTED') return { duplicate: true };
      const now = this.now();
      await tx.query(`INSERT INTO card_desk_partner_webhooks
        (load_id, event_type, partner_reference, payload, received_at)
        VALUES ($1,$2,$3,$4,$5)`,
      [input.loadID, input.eventType, input.partnerReference, JSON.stringify(input.payload), now.toISOString()]);
      return { duplicate: false };
    });
  }

  private async findLoad(tx: SQLConnection, userID: string, loadID: string, lock = false): Promise<LoadRow> {
    const result = await tx.query<LoadRow>(LOAD_SELECT + (lock ? ' FOR UPDATE OF l' : ''), [loadID, userID]);
    if (!result.rows[0]) throw new APIProblem(404, 'load_not_found', 'Card Desk load not found.');
    return result.rows[0];
  }

  private async transition(userID: string, loadID: string, action: LoadAction, connection?: SQLConnection): Promise<CardDeskLoad> {
    const work = async (tx: SQLConnection) => {
      const row = await this.findLoad(tx, userID, loadID, true);
      if (action === 'accept' && row.status === 'ESCROWED') await this.activeCard(tx, userID, row.payer);
      const now = this.now();
      let status: CardDeskStatus, reason: TransitionReason;
      if (action === 'accept') {
        if (row.status !== 'ESCROWED') throw new APIProblem(409, 'load_state_conflict', 'Only an escrowed load can be accepted.');
        if (now >= row.accept_by) throw new APIProblem(409, 'accept_deadline_passed', 'The acceptance deadline has passed.');
        status = 'ACCEPTED'; reason = 'load_accepted';
      } else if (action === 'refund-expired') {
        if (row.status !== 'ESCROWED' && row.status !== 'ACCEPTED') {
          throw new APIProblem(409, 'load_state_conflict', 'This load can no longer be refunded.');
        }
        const deadline = row.status === 'ESCROWED' ? row.accept_by : row.refund_after;
        if (now < deadline) throw new APIProblem(409, 'refund_too_early', 'The refund deadline has not passed.');
        status = 'REFUNDED'; reason = row.status === 'ESCROWED' ? 'accept_timeout' : 'outcome_timeout';
      } else {
        if (row.status !== 'ACCEPTED') throw new APIProblem(409, 'load_state_conflict', 'A partner outcome requires an accepted load.');
        status = action.action === 'settled' ? 'SETTLED' : 'REFUNDED';
        reason = action.action === 'settled' ? 'partner_settled' : 'partner_failed';
      }
      const accepting = status === 'ACCEPTED';
      const partnerReference = typeof action === 'object' ? action.partnerReference : null;
      if (status === 'SETTLED' && !partnerReference) throw new APIProblem(502, 'partner_reference_missing', 'The partner did not return a settlement reference.');
      if (status === 'REFUNDED' && reason === 'partner_failed' && !partnerReference) {
        throw new APIProblem(502, 'partner_reference_missing', 'The partner did not return a failure reference.');
      }
      const { rows: [updated] } = await tx.query<LoadRow>(`UPDATE card_desk_loads
        SET status = $2, accepted_at = $3, refund_after = $4, outcome_at = $5,
            partner_reference = $6, partner_settled_at = $7
        WHERE load_id = $1 RETURNING *`,
      [loadID, status, accepting ? now.toISOString() : row.accepted_at?.toISOString() ?? null,
        accepting ? new Date(now.getTime() + REFUND_DELAY_MS).toISOString() : row.refund_after.toISOString(),
        accepting ? null : now.toISOString(), status === 'REFUNDED' && reason === 'partner_failed' ? partnerReference :
          status === 'SETTLED' ? partnerReference : null, status === 'SETTLED' ? now.toISOString() : null]);
      await recordTransition(tx, loadID, row.status, status, reason, now);
      return viewLoad({ ...row, ...updated! });
    };
    return connection ? work(connection) : this.db.transaction(work);
  }
}
