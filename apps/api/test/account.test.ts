import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AccountService } from '../src/account/service.ts';
import { MockAccountAdapter } from '../src/account/mock-adapters.ts';
import { migrate } from '../src/migrate.ts';
import { testDatabase } from './database.ts';

test('Account service computes counterfactual addresses and tracks deployment state', async t => {
  const db = testDatabase();
  t.after(async () => { await db.close(); });
  await migrate(db);
  
  const adapters = new Map();
  adapters.set('kernel_ecdsa', new MockAccountAdapter('kernel_ecdsa', '0xFactory0000000000000000000000000000000001'));
  const service = new AccountService(db, adapters);
  
  const userID = crypto.randomUUID();
  await db.query('INSERT INTO app_users (id, authentication) VALUES ($1, $2)', [userID, 'fixture']);
  
  const account = await service.getOrCreateAccount(userID, 'kernel_ecdsa');
  assert.equal(account.account_type, 'kernel_ecdsa');
  assert.equal(account.factory_address, '0xFactory0000000000000000000000000000000001');
  assert.equal(account.deployed_address, null);
  assert.equal(String(account.nonce), '0');
  
  const owner = '0x' + '1'.repeat(40);
  const counterfactual = await service.computeCounterfactualAddress(userID, owner, 0n);
  assert.ok(counterfactual.startsWith('0x'));
  assert.equal(counterfactual.length, 42);
  
  const sameCounterfactual = await service.computeCounterfactualAddress(userID, owner, 0n);
  assert.equal(sameCounterfactual, counterfactual);
  
  const differentSalt = await service.computeCounterfactualAddress(userID, owner, 1n);
  assert.notEqual(differentSalt, counterfactual);
  
  await service.markDeployed(userID, counterfactual, 8453n);
  const deployed = (await db.query('SELECT * FROM accounts WHERE user_id = $1', [userID])).rows[0];
  assert.equal(deployed?.deployed_address, counterfactual);
  assert.equal(String(deployed?.chain_id), '8453');
  assert.ok(deployed?.deployed_at);
  
  const nonce1 = await service.incrementNonce(userID);
  assert.equal(nonce1, 1n);
  const nonce2 = await service.incrementNonce(userID);
  assert.equal(nonce2, 2n);
});
