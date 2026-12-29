import { createWalletClient, custom, erc20Abi, parseEventLogs, type Abi } from 'viem'
import { getTransactionReceipt, readContract, simulateContract, waitForTransactionReceipt } from 'viem/actions'
import { NETWORK } from '../config/network'
import { xlockAbi } from '../contract/abi'
import { explain, type Failure } from '../contract/errors'
import { rpc, xLayer } from './client'
import { getWallet } from './wallet'

/** approve() declared without a return value, so tokens that return nothing work as well as tokens that return true. */
const approveAbi = [
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [] },
] as const

export type TxPhase = 'checking' | 'wallet' | 'submitted'
export type TxOutcome =
  | { status: 'success'; hash: `0x${string}`; lockId?: bigint }
  | { status: 'reverted'; hash: `0x${string}` }
  | { status: 'unconfirmed'; hash: `0x${string}` }
  | { status: 'failed'; failure: Failure }

export class Stop extends Error {}

/** The wallet must still be the same account, on X Layer, as when the user pressed the button. */
export async function requireContext(account: `0x${string}`, epoch: number) {
  const w = getWallet()
  if (w.epoch !== epoch || w.account !== account || !w.wallet) throw new Stop('The wallet account or network changed. Start again.')
  const chain = Number(await w.wallet.provider.request({ method: 'eth_chainId' }))
  if (chain !== NETWORK.chainId) throw new Stop('Your wallet is not on X Layer. Switch network, then try again.')
  return w.wallet.provider
}

export interface SendArgs {
  account: `0x${string}`
  epoch: number
  address: `0x${string}`
  abi: Abi
  functionName: string
  args: readonly unknown[]
  value?: bigint
  onPhase: (p: TxPhase, hash?: `0x${string}`) => void
}

/** Simulate, ask the wallet once, wait for the receipt. Never retries a signed transaction. */
export async function send(a: SendArgs): Promise<TxOutcome> {
  let hash: `0x${string}`
  try {
    a.onPhase('checking')
    await requireContext(a.account, a.epoch)
    const call = { address: a.address, abi: a.abi, functionName: a.functionName, args: a.args, value: a.value, account: a.account }
    await simulateContract(rpc, call as never)
    const provider = await requireContext(a.account, a.epoch)
    a.onPhase('wallet')
    const wallet = createWalletClient({ chain: xLayer, transport: custom(provider, { retryCount: 0 }) })
    hash = await wallet.writeContract(call as never)
  } catch (e) {
    if (e instanceof Stop) return { status: 'failed', failure: { kind: 'network', message: e.message } }
    return { status: 'failed', failure: explain(e) }
  }
  a.onPhase('submitted', hash)
  return confirm(hash, a.address)
}

export async function confirm(hash: `0x${string}`, xlockOrToken: `0x${string}`, once = false): Promise<TxOutcome> {
  try {
    let cancelled = false
    const receipt = once
      ? await getTransactionReceipt(rpc, { hash })
      : await waitForTransactionReceipt(rpc, {
          hash,
          timeout: 90_000,
          onReplaced: (r) => {
            cancelled = r.reason !== 'repriced'
          },
        })
    if (cancelled) return { status: 'failed', failure: { kind: 'rejected', message: 'The transaction was cancelled or replaced in your wallet.' } }
    if (receipt.status !== 'success') return { status: 'reverted', hash: receipt.transactionHash }
    const [made] = parseEventLogs({ abi: xlockAbi, eventName: 'LockCreated', logs: receipt.logs.filter((l) => l.address.toLowerCase() === xlockOrToken.toLowerCase()) })
    return { status: 'success', hash: receipt.transactionHash, lockId: made?.args.lockId }
  } catch {
    // Timeout or RPC trouble: the transaction may still land, so it is reported as unknown, not as failed.
    return { status: 'unconfirmed', hash }
  }
}

export const readAllowance = (token: `0x${string}`, owner: `0x${string}`, spender: `0x${string}`) =>
  readContract(rpc, { address: token, abi: erc20Abi, functionName: 'allowance', args: [owner, spender] })

/** Some tokens refuse to change a non-zero allowance: detect that by simulation so the user can reset it first. */
export async function approvalNeedsReset(token: `0x${string}`, account: `0x${string}`, spender: `0x${string}`, amount: bigint) {
  if ((await readAllowance(token, account, spender)) === 0n) return false
  try {
    await simulateContract(rpc, { address: token, abi: approveAbi, functionName: 'approve', args: [spender, amount], account })
    return false
  } catch {
    return true
  }
}

export { approveAbi }
