import type { AccountAdapter, BundlerAdapter, PaymasterAdapter, UserOperation, AccountType } from './ports.ts';

/**
 * Mock account adapter for testing. Computes deterministic counterfactual addresses but does not
 * sign real user operations or deploy contracts. Use only in fixture and test modes.
 */
export class MockAccountAdapter implements AccountAdapter {
  readonly accountType: AccountType;
  readonly factoryAddress: string | null;

  constructor(accountType: AccountType, factoryAddress: string | null = null) {
    this.accountType = accountType;
    this.factoryAddress = factoryAddress;
  }

  async computeAddress(owner: string, salt: bigint): Promise<string> {
    // Deterministic mock address: hash(accountType, factory, owner, salt) truncated to 20 bytes
    const input = `${this.accountType}:${this.factoryAddress}:${owner}:${salt}`;
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return `0x${Array.from(new Uint8Array(hash).slice(0, 20), b => b.toString(16).padStart(2, '0')).join('')}`;
  }

  async buildInitCode(owner: string, salt: bigint): Promise<string> {
    if (!this.factoryAddress) return '';
    // Mock initCode: factoryAddress + createAccount(owner, salt) selector
    return `${this.factoryAddress}5fbfb9cf${owner.slice(2).padStart(64, '0')}${salt.toString(16).padStart(64, '0')}`;
  }

  encodeExecute(target: string, value: bigint, data: string): string {
    // Mock execute selector + abi.encode(target, value, data)
    return `0xb61d27f6${target.slice(2).padStart(64, '0')}${value.toString(16).padStart(64, '0')}${data.slice(2)}`;
  }

  async signUserOperation(): Promise<string> {
    throw new Error(`${this.accountType} account adapter cannot sign user operations without real credentials.`);
  }
}

export class MockBundlerAdapter implements BundlerAdapter {
  async estimateUserOperationGas(): Promise<{ callGasLimit: bigint; verificationGasLimit: bigint; preVerificationGas: bigint }> {
    throw new Error('Bundler is not configured: cannot estimate user operation gas.');
  }

  async sendUserOperation(): Promise<string> {
    throw new Error('Bundler is not configured: cannot submit user operations.');
  }

  async getUserOperationReceipt(): Promise<null> {
    return null;
  }
}

export class MockPaymasterAdapter implements PaymasterAdapter {
  async sponsorUserOperation(): Promise<{ paymasterAndData: string }> {
    throw new Error('Paymaster is not configured: cannot sponsor user operations.');
  }
}
