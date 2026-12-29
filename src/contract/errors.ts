import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from 'viem'

const REASONS: Record<string, string> = {
  'Insufficient OKB fee': 'The protocol fee sent is below the current fee. Review the lock again.',
  'Invalid token address': 'The contract rejected this token address.',
  'Amount must be > 0': 'The amount must be above zero.',
  'Unlock time must be in future': 'The unlock time is no longer in the future. Choose a later time.',
  'Unlock time too far': 'The unlock time is more than 36,500 days ahead.',
  'Label too long': 'The label is longer than 256 bytes.',
  'No tokens received': 'The contract received no tokens from this transfer, so no lock can be made.',
  'Fee transfer failed': 'The fee could not be delivered to the fee recipient. This is a contract setting; try again later.',
  'Refund failed': 'The contract could not return excess OKB to your wallet.',
  'Not the lock owner': 'Only the wallet that owns this lock can do this.',
  'Lock already settled': 'This lock has already been withdrawn or burned.',
  'Tokens still locked': 'The contract says the unlock time has not arrived yet.',
  'New unlock time must be later': 'The new time must be later than the current unlock time.',
}
const CUSTOM: Record<string, string> = {
  SafeERC20FailedOperation: 'The token refused the transfer.',
  ERC20InsufficientBalance: 'The token balance is too low.',
  ERC20InsufficientAllowance: 'The approval is too low. Approve the amount again.',
  ReentrancyGuardReentrantCall: 'The token tried to re-enter the contract, so the action was stopped.',
  FailedInnerCall: 'The token call failed.',
  AddressEmptyCode: 'There is no token contract at this address.',
}

export type Failure = { kind: 'rejected' | 'revert' | 'network'; message: string }

export function explain(e: unknown): Failure {
  const base = e instanceof BaseError ? e : null
  const code = (e as { code?: number })?.code
  if (code === 4001 || base?.walk((x) => x instanceof UserRejectedRequestError)) return { kind: 'rejected', message: 'You declined the request in your wallet. Nothing was sent.' }
  const rev = base?.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null | undefined
  if (rev) {
    const name = rev.data?.errorName
    const reason = name === 'Error' ? String(rev.data?.args?.[0] ?? '') : rev.reason
    const message = (reason && (REASONS[reason] ?? `The call would fail: ${reason.slice(0, 120)}`)) || (name && CUSTOM[name]) || 'The call would fail on the contract or the token.'
    return { kind: 'revert', message }
  }
  const short = base?.shortMessage ?? (e as Error)?.message ?? 'Unknown error'
  if (/insufficient funds/i.test(String(base?.details ?? '') + short)) return { kind: 'network', message: 'There is not enough OKB for the fee and network gas.' }
  return { kind: 'network', message: `The network or wallet did not complete the request. ${String(short).split('\n')[0]!.slice(0, 160)}` }
}
