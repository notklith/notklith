import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { CardDeskService } from '../src/card-desk/service.ts';
import { MockCardDeskPartner } from '../src/card-desk/mock-partner.ts';
import { migrate } from '../src/migrate.ts';
import { testDatabase } from './database.ts';

const deliveryHash = `0x${'a'.repeat(64)}`;
const termsHash = `0x${'b'.repeat(64)}`;
const headers = (token: string, key?: string) => ({ authorization: `Bearer ${token}`, ...(key ? { 'idempotency-key': key } : {}) });
const json = <T>(response: { json(): T }) => response.json() as T;

test('Card Desk fixture lifecycle is isolated, idempotent, and cannot settle after refund', async t => {
  const db = testDatabase();
  let now = new Date('2026-12-01T12:00:00.000Z');
  const desk = new CardDeskService(db, () => now);
  const app = buildApp({ db, networkMode: 'fixture', cardDesk: desk, now: () => now });
  t.after(async () => { await app.close(); await db.close(); });
  await migrate(db);
  const sessionResponse = await app.inject({ method: 'POST', url: '/v1/fixture/sessions', payload: { profile: 'empty' } });
  const session = json<{ access_token: string }>(sessionResponse);
  const cardResponse = await app.inject({ method: 'POST', url: '/v1/cards', headers: headers(session.access_token, 'card-create-01'), payload: {} });
  assert.equal(cardResponse.statusCode, 200, cardResponse.body);
  const card = cardResponse.json<{ card: { id: string } }>().card;
  const ledgerBefore = await db.query('SELECT count(*)::text AS count FROM ledger_entries WHERE card_id = $1', [card.id]);

  const quotePayload = { delivery_hash: deliveryHash, amount_cents: '10000', fee_cents: '250', partner_fee_cents: '75', kind: 'refill', terms_hash: termsHash };
  const quoteResponse = await app.inject({ method: 'POST', url: '/v1/card-desk/quotes', headers: headers(session.access_token, 'quote-01'), payload: quotePayload });
  assert.equal(quoteResponse.statusCode, 200, quoteResponse.body);
  const quote = json<{ quote: { quote_id: string } }>(quoteResponse).quote;
  const repeatedQuote = await app.inject({ method: 'POST', url: '/v1/card-desk/quotes', headers: headers(session.access_token, 'quote-01'), payload: quotePayload });
  assert.equal(json<{ quote: { quote_id: string } }>(repeatedQuote).quote.quote_id, quote.quote_id);

  const loadResponse = await app.inject({ method: 'POST', url: `/v1/card-desk/quotes/${quote.quote_id}/load`, headers: headers(session.access_token, 'load-key-01'), payload: {} });
  assert.equal(loadResponse.statusCode, 200, loadResponse.body);
  const load = json<{ load: { load_id: string; status: string; simulation: boolean } }>(loadResponse).load;
  assert.equal(load.status, 'ESCROWED');
  assert.equal(load.simulation, true);

  const acceptResponse = await app.inject({ method: 'POST', url: `/v1/card-desk/loads/${load.load_id}/accept`, headers: headers(session.access_token, 'accept-01'), payload: {} });
  assert.equal(acceptResponse.statusCode, 200, acceptResponse.body);
  assert.equal(json<{ load: { status: string } }>(acceptResponse).load.status, 'ACCEPTED');
  const outcome = await app.inject({ method: 'POST', url: `/v1/card-desk/loads/${load.load_id}/fixture-outcome`, headers: headers(session.access_token, 'outcome-01'), payload: { outcome: 'settled' } });
  assert.equal(outcome.statusCode, 200, outcome.body);
  assert.equal(json<{ load: { status: string; partner_reference: string | null } }>(outcome).load.status, 'SETTLED');
  assert.ok(json<{ load: { partner_reference: string | null } }>(outcome).load.partner_reference);

  const secondOutcome = await app.inject({ method: 'POST', url: `/v1/card-desk/loads/${load.load_id}/fixture-outcome`, headers: headers(session.access_token, 'outcome-02'), payload: { outcome: 'settled' } });
  assert.equal(secondOutcome.statusCode, 409, secondOutcome.body);

  const noCardQuote = await app.inject({ method: 'POST', url: '/v1/card-desk/quotes', headers: headers((await app.inject({
    method: 'POST', url: '/v1/fixture/sessions', payload: { profile: 'empty' },
  })).json<{ access_token: string }>().access_token, 'quote-empty-1'), payload: quotePayload });
  assert.equal(noCardQuote.statusCode, 409);
  const overFee = await app.inject({ method: 'POST', url: '/v1/card-desk/quotes', headers: headers(session.access_token, 'quote-high-fee'),
    payload: { ...quotePayload, fee_cents: '251' } });
  assert.equal(overFee.statusCode, 422);
  const unauthenticated = await app.inject({ url: `/v1/card-desk/loads/${load.load_id}` });
  assert.equal(unauthenticated.statusCode, 401);
  assert.deepEqual(await db.query('SELECT status, partner_reference FROM card_desk_loads WHERE load_id = $1', [load.load_id]).then(result => result.rows[0]),
    { status: 'SETTLED', partner_reference: json<{ load: { partner_reference: string } }>(outcome).load.partner_reference });
  assert.equal(await db.query('SELECT count(*)::text AS count FROM ledger_entries WHERE card_id = $1', [card.id]).then(result => result.rows[0]?.count), ledgerBefore.rows[0]?.count);

  const quoteTwo = json<{ quote: { quote_id: string } }>(await app.inject({ method: 'POST', url: '/v1/card-desk/quotes',
    headers: headers(session.access_token, 'quote-02'), payload: quotePayload })).quote;
  const loadTwo = json<{ load: { load_id: string } }>(await app.inject({ method: 'POST', url: `/v1/card-desk/quotes/${quoteTwo.quote_id}/load`,
    headers: headers(session.access_token, 'load-key-02'), payload: {} })).load;
  now = new Date(now.getTime() + 10 * 60 * 1000);
  const lateAccept = await app.inject({ method: 'POST', url: `/v1/card-desk/loads/${loadTwo.load_id}/accept`,
    headers: headers(session.access_token, 'accept-late'), payload: {} });
  assert.equal(lateAccept.statusCode, 409);
  const timedOutRefund = await app.inject({ method: 'POST', url: `/v1/card-desk/loads/${loadTwo.load_id}/refund-expired`,
    headers: headers(session.access_token, 'refund-expired-01'), payload: {} });
  assert.equal(timedOutRefund.statusCode, 200, timedOutRefund.body);
  assert.equal(json<{ load: { status: string } }>(timedOutRefund).load.status, 'REFUNDED');
});

test('Card Desk journals only committed transitions and keeps fixture payments out of the ledger', async t => {
  const db = testDatabase();
  const sessionClock = new Date('2026-12-01T12:00:00.123Z');
  let now = sessionClock;
  const desk = new CardDeskService(db, () => now);
  const app = buildApp({ db, networkMode: 'fixture', cardDesk: desk, now: () => sessionClock });
  t.after(async () => { await app.close(); await db.close(); });
  await migrate(db);
  await migrate(db);
  const session = async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/fixture/sessions', payload: { profile: 'standard' } });
    assert.equal(response.statusCode, 200, response.body);
    return response.json<{ access_token: string }>().access_token;
  };
  const owner = await session(), other = await session();
  const post = (url: string, key: string, payload: object = {}, token = owner) =>
    app.inject({ method: 'POST', url, payload, headers: headers(token, key) });
  const read = (url: string, token = owner) => app.inject({ url, headers: headers(token) });
  const catalog = await read('/v1/card-desk/catalog');
  assert.equal(catalog.statusCode, 200, catalog.body);
  assert.equal(catalog.json().simulation, true);
  assert.equal(catalog.json().capabilities.refill, true);
  assert.equal(catalog.json().capabilities.hostedFrame, false);
  assert.equal(catalog.json().products[0].product_id, 'mock-visa');
  const card = (await read('/v1/card')).json().card;
  const otherCard = (await read('/v1/card', other)).json().card;
  const history = (await read('/v1/history')).json();
  const payload = { delivery_hash: deliveryHash, terms_hash: termsHash, kind: 'refill',
    amount_cents: '10000', fee_cents: '250', partner_fee_cents: '75' };
  const quotes = '/v1/card-desk/quotes';
  const foreign = await post(quotes, 'foreign-card', { ...payload, card_ref: otherCard.id });
  assert.equal(foreign.statusCode, 400);

  const expired = await post(quotes, 'expiry-quote', payload);
  assert.equal(expired.statusCode, 200, expired.body);
  now = new Date(now.getTime() + 60_000);
  assert.equal((await post(`${quotes}/${expired.json().quote.quote_id}/load`, 'expired-load')).json().error.code, 'quote_expired');

  const quote = await post(quotes, 'audit-quote', payload);
  assert.equal(quote.statusCode, 200, quote.body);
  const reordered = await post(quotes, 'audit-quote', Object.fromEntries(Object.entries(payload).reverse()));
  assert.deepEqual(reordered.json(), quote.json());
  const loadURL = `${quotes}/${quote.json().quote.quote_id}/load`;
  assert.equal((await post(loadURL, 'foreign-load', {}, other)).statusCode, 404);
  assert.equal((await post(`/v1/cards/${card.id}/freeze`, 'freeze-card')).statusCode, 200);
  assert.equal((await post(loadURL, 'audit-load')).json().error.code, 'card_state_conflict');
  assert.equal((await post(`/v1/cards/${card.id}/unfreeze`, 'unfreeze-card')).statusCode, 200);

  const load = await post(loadURL, 'audit-load');
  assert.equal(load.statusCode, 200, load.body);
  assert.deepEqual((await post(loadURL, 'audit-load')).json(), load.json());
  assert.equal((await post(loadURL, 'audit-load-other-key')).json().error.code, 'quote_already_used');
  const id = load.json().load.load_id, url = `/v1/card-desk/loads/${id}`;
  assert.equal((await read(url, other)).statusCode, 404);
  assert.equal((await post(`${url}/accept`, 'foreign-accept', {}, other)).statusCode, 404);
  assert.equal((await post(`${url}/fixture-outcome`, 'early-outcome', { outcome: 'settled' })).statusCode, 409);

  now = new Date(now.getTime() + 1_234);
  const accepted = await post(`${url}/accept`, 'audit-accept');
  assert.equal(accepted.statusCode, 200, accepted.body);
  assert.equal(accepted.json().load.accepted_at, now.toISOString());
  const refundAt = now.getTime() + 72 * 60 * 60 * 1000;
  assert.equal(Date.parse(accepted.json().load.refund_after), refundAt);
  now = new Date(refundAt - 1);
  assert.equal((await post(`${url}/refund-expired`, 'audit-refund')).json().error.code, 'refund_too_early');
  now = new Date(refundAt);
  const refund = await post(`${url}/refund-expired`, 'audit-refund');
  assert.equal(refund.statusCode, 200, refund.body);
  assert.equal(refund.json().load.status, 'REFUNDED');
  assert.deepEqual((await post(`${url}/refund-expired`, 'audit-refund')).json(), refund.json());
  assert.equal((await post(`${url}/fixture-outcome`, 'late-outcome', { outcome: 'settled' })).statusCode, 409);
  const events = await db.query('SELECT reason, to_status FROM card_desk_events WHERE load_id = $1 ORDER BY seq', [id]);
  assert.deepEqual(events.rows, [
    { reason: 'load_created', to_status: 'ESCROWED' },
    { reason: 'load_accepted', to_status: 'ACCEPTED' },
    { reason: 'outcome_timeout', to_status: 'REFUNDED' },
  ]);
  assert.deepEqual((await read('/v1/card')).json().card, card);
  assert.deepEqual((await read('/v1/history')).json(), history);
});

test('Card Desk partner capability gates operations and retries a pending refill idempotently', async t => {
  const db = testDatabase();
  let now = new Date('2026-12-03T12:00:00.000Z');
  const partner = new MockCardDeskPartner({ refillResult: 'pending' });
  const desk = new CardDeskService(db, () => now, partner);
  const app = buildApp({ db, networkMode: 'fixture', cardDesk: desk, now: () => now });
  t.after(async () => { await app.close(); await db.close(); });
  await migrate(db);
  const token = (await app.inject({ method: 'POST', url: '/v1/fixture/sessions', payload: { profile: 'empty' } })).json<{ access_token: string }>().access_token;
  await app.inject({ method: 'POST', url: '/v1/cards', headers: headers(token, 'partner-card'), payload: {} });
  const quote = (await app.inject({ method: 'POST', url: '/v1/card-desk/quotes', headers: headers(token, 'partner-quote'),
    payload: { delivery_hash: deliveryHash, terms_hash: termsHash, kind: 'refill', amount_cents: '10000', fee_cents: '250', partner_fee_cents: '0' } })).json().quote;
  const load = (await app.inject({ method: 'POST', url: `/v1/card-desk/quotes/${quote.quote_id}/load`, headers: headers(token, 'partner-load'), payload: {} })).json().load;
  await app.inject({ method: 'POST', url: `/v1/card-desk/loads/${load.load_id}/accept`, headers: headers(token, 'partner-accept'), payload: {} });
  const pending = await app.inject({ method: 'POST', url: `/v1/card-desk/loads/${load.load_id}/fixture-outcome`,
    headers: headers(token, 'partner-outcome-pending'), payload: { outcome: 'settled' } });
  assert.equal(pending.statusCode, 503, pending.body);
  assert.equal((await desk.getLoad((await app.inject({ url: '/v1/me', headers: headers(token) })).json().id, load.load_id)).status, 'ACCEPTED');

  // The same partner adapter returns its confirmed idempotent result after a retry.
  partner.setRefillResult('succeeded');
  const retry = await app.inject({ method: 'POST', url: `/v1/card-desk/loads/${load.load_id}/fixture-outcome`,
    headers: headers(token, 'partner-outcome-success'), payload: { outcome: 'settled' } });
  assert.equal(retry.statusCode, 200, retry.body);
  assert.equal(retry.json().load.status, 'SETTLED');
  assert.equal((await partner.balance(load.card_ref)).toString(), '10000');
});

test('Card Desk fixture routes are absent in ordinary testnet mode', async t => {
  const db = testDatabase();
  const app = buildApp({ db, networkMode: 'testnet' });
  t.after(async () => { await app.close(); await db.close(); });
  assert.equal((await app.inject({ method: 'POST', url: '/v1/card-desk/quotes', payload: {} })).statusCode, 404);
});
