import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ParkService } from '../src/park/service.ts';
import { MockParkCustody } from '../src/park/mock-custody.ts';
import { migrate } from '../src/migrate.ts';
import { testDatabase } from './database.ts';

test('Park service buys assets idempotently and updates positions', async t => {
  const db = testDatabase();
  t.after(async () => { await db.close(); });
  await migrate(db);
  
  const custody = new MockParkCustody();
  const service = new ParkService(db, custody);
  
  const userID = crypto.randomUUID();
  await db.query('INSERT INTO app_users (id, authentication) VALUES ($1, $2)', [userID, 'fixture']);
  
  const catalog = await service.catalog();
  assert.ok(catalog.length > 0);
  const spy = catalog.find(a => a.ticker === 'SPY');
  assert.ok(spy);
  assert.equal(spy.assetType, 'etf');
  
  const quote = await service.quote('SPY');
  assert.equal(quote.ticker, 'SPY');
  assert.ok(quote.priceCentsPerShare > 0n);
  
  const transaction = await service.buy({
    userID,
    ticker: 'SPY',
    quantityMicro: 500_000n,
    maxPriceCentsPerShare: quote.priceCentsPerShare,
    idempotencyKey: 'buy-spy-001',
  });
  assert.equal(transaction.ticker, 'SPY');
  assert.equal(transaction.transaction_type, 'buy');
  assert.equal(transaction.status, 'settled');
  assert.equal(String(transaction.quantity_micro), '500000');
  assert.ok(transaction.external_reference);
  
  const position = await service.getPosition(userID, 'SPY');
  assert.ok(position);
  assert.equal(String(position.quantity_micro), '500000');
  assert.ok(BigInt(position.cost_basis_cents) > 0n);
  
  const retry = await service.buy({
    userID,
    ticker: 'SPY',
    quantityMicro: 500_000n,
    maxPriceCentsPerShare: quote.priceCentsPerShare,
    idempotencyKey: 'buy-spy-001',
  });
  assert.equal(retry.transaction_id, transaction.transaction_id);
  
  const secondBuy = await service.buy({
    userID,
    ticker: 'SPY',
    quantityMicro: 300_000n,
    maxPriceCentsPerShare: quote.priceCentsPerShare,
    idempotencyKey: 'buy-spy-002',
  });
  assert.notEqual(secondBuy.transaction_id, transaction.transaction_id);
  
  const updatedPosition = await service.getPosition(userID, 'SPY');
  assert.equal(String(updatedPosition?.quantity_micro), '800000');
  
  const positions = await service.listPositions(userID);
  assert.equal(positions.length, 1);
  assert.equal(positions[0]?.ticker, 'SPY');
});
