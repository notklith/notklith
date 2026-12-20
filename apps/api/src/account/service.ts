import type { Database, SQLConnection } from '../database.ts';
import type { AccountAdapter, AccountType } from './ports.ts';
import { APIProblem } from '../errors.ts';

interface AccountRow {
  user_id: string;
  account_type: AccountType;
  factory_address: string | null;
  deployed_address: string | null;
  chain_id: string | null;
  deployed_at: Date | null;
  nonce: string;
  guardian_addresses: unknown;
  recovery_threshold: number | null;
  [key: string]: unknown;
}

export class AccountService {
  private readonly db: Database;
  private readonly adapters: Map<AccountType, AccountAdapter>;

  constructor(db: Database, adapters: Map<AccountType, AccountAdapter>) {
    this.db = db;
    this.adapters = adapters;
  }

  async getOrCreateAccount(userID: string, accountType: AccountType, connection?: SQLConnection): Promise<AccountRow> {
    const work = async (tx: SQLConnection) => {
      const existing = await tx.query<AccountRow>('SELECT * FROM accounts WHERE user_id = $1 FOR UPDATE', [userID]);
      if (existing.rows[0]) return existing.rows[0];
      const adapter = this.adapters.get(accountType);
      if (!adapter) throw new APIProblem(400, 'account_type_unavailable', `Account type ${accountType} is not supported.`);
      const result = await tx.query<AccountRow>(`INSERT INTO accounts
        (user_id, account_type, factory_address, nonce, created_at, updated_at)
        VALUES ($1, $2, $3, 0, now(), now()) RETURNING *`,
      [userID, accountType, adapter.factoryAddress]);
      return result.rows[0]!;
    };
    return connection ? work(connection) : this.db.transaction(work);
  }

  async computeCounterfactualAddress(userID: string, owner: string, salt: bigint): Promise<string> {
    const account = await this.db.query<AccountRow>('SELECT * FROM accounts WHERE user_id = $1', [userID]);
    if (!account.rows[0]) throw new APIProblem(404, 'account_not_found', 'Account not found.');
    const adapter = this.adapters.get(account.rows[0].account_type);
    if (!adapter) throw new APIProblem(500, 'account_adapter_missing', 'Account adapter is not configured.');
    return adapter.computeAddress(owner, salt);
  }

  async markDeployed(userID: string, deployedAddress: string, chainId: bigint, connection?: SQLConnection): Promise<void> {
    const work = async (tx: SQLConnection) => {
      await tx.query(`UPDATE accounts SET deployed_address = $2, chain_id = $3, deployed_at = now(), updated_at = now()
        WHERE user_id = $1`, [userID, deployedAddress, chainId.toString()]);
    };
    return connection ? work(connection) : this.db.transaction(work);
  }

  async incrementNonce(userID: string, connection?: SQLConnection): Promise<bigint> {
    const work = async (tx: SQLConnection) => {
      const result = await tx.query<{ nonce: string }>('UPDATE accounts SET nonce = nonce + 1, updated_at = now() WHERE user_id = $1 RETURNING nonce', [userID]);
      return BigInt(result.rows[0]!.nonce);
    };
    return connection ? work(connection) : this.db.transaction(work);
  }
}
