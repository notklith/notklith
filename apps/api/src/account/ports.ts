export type AccountType = 'eoa' | 'kernel_ecdsa' | 'kernel_passkey';

export interface AccountDeploymentState {
  accountType: AccountType;
  factoryAddress: string | null;
  deployedAddress: string | null;
  chainId: bigint | null;
  deployedAt: Date | null;
  nonce: bigint;
}

export interface UserOperation {
  sender: string;
  nonce: bigint;
  initCode: string;
  callData: string;
  callGasLimit: bigint;
  verificationGasLimit: bigint;
  preVerificationGas: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  paymasterAndData: string;
  signature: string;
}

export interface BundlerAdapter {
  estimateUserOperationGas(userOp: Partial<UserOperation>, entryPoint: string): Promise<{ callGasLimit: bigint; verificationGasLimit: bigint; preVerificationGas: bigint }>;
  sendUserOperation(userOp: UserOperation, entryPoint: string): Promise<string>;
  getUserOperationReceipt(userOpHash: string): Promise<{ success: boolean; receipt: unknown } | null>;
}

export interface PaymasterAdapter {
  sponsorUserOperation(userOp: Partial<UserOperation>, entryPoint: string): Promise<{ paymasterAndData: string; callGasLimit?: bigint; verificationGasLimit?: bigint; preVerificationGas?: bigint }>;
}

/** Account factory and execution boundary. No real keys or bundler calls until EntryPoint addresses are confirmed. */
export interface AccountAdapter {
  readonly accountType: AccountType;
  readonly factoryAddress: string | null;
  
  /** Compute the counterfactual address for this account without deploying it. */
  computeAddress(owner: string, salt: bigint): Promise<string>;
  
  /** Build the initCode for account deployment. Returns empty string if already deployed. */
  buildInitCode(owner: string, salt: bigint): Promise<string>;
  
  /** Build callData for a single execution. */
  encodeExecute(target: string, value: bigint, data: string): string;
  
  /** Sign a user operation with the account's credential. For passkey accounts, this would trigger WebAuthn. */
  signUserOperation(userOp: Partial<UserOperation>, chainId: bigint): Promise<string>;
}
