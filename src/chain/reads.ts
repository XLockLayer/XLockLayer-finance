import { BaseError, ContractFunctionRevertedError, erc20Abi, hexToString, HttpRequestError, RpcRequestError, size, TimeoutError, type Abi } from 'viem'
import { getBalance, getCode, multicall, readContract } from 'viem/actions'
import { NETWORK } from '../config/network'
import { xlockAbi } from '../contract/abi'
import type { LockStatus } from '../contract/constants'
import { STATUSES } from '../contract/constants'
import { cleanText } from '../lib/format'
import { rpc } from './client'

export interface Call {
  address: `0x${string}`
  abi: Abi
  functionName: string
  args?: readonly unknown[]
}
export type Result = { ok: true; value: unknown } | { ok: false; error: unknown }

let multicallOk: Promise<boolean> | null = null
const hasMulticall = () =>
  (multicallOk ??= getCode(rpc, { address: NETWORK.multicall3 })
    .then((c) => !!c && size(c) > 0)
    .catch(() => {
      multicallOk = null // ask again next time
      return false
    }))

/** True when the network failed, as opposed to a contract answering with a revert or nothing. */
const isTransportError = (e: unknown) =>
  e instanceof BaseError && !e.walk((x) => x instanceof ContractFunctionRevertedError) && !!e.walk((x) => x instanceof HttpRequestError || x instanceof TimeoutError || x instanceof RpcRequestError)

/** An outage must surface as a failed read, so the last good data is kept and marked. */
function assertReached(results: Result[]): Result[] {
  const first = results[0]
  if (first && !first.ok && results.every((r) => !r.ok && isTransportError(r.error))) throw first.error
  return results
}

/** Batched when Multicall3 is present, four at a time otherwise. One failing item never fails the batch. `bytes` is the most call data in one request. */
export async function readMany(calls: Call[], bytes = 4096): Promise<Result[]> {
  if (!calls.length) return []
  if (await hasMulticall()) {
    const out = await multicall(rpc, { contracts: calls as never, multicallAddress: NETWORK.multicall3, allowFailure: true, batchSize: bytes })
    const results = (out as { status: string; result?: unknown; error?: unknown }[]).map(
      (r): Result => (r.status === 'success' ? { ok: true, value: r.result } : { ok: false, error: r.error }),
    )
    return assertReached(results)
  }
  const results: Result[] = new Array(calls.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(4, calls.length) }, async () => {
      while (next < calls.length) {
        const i = next++
        try {
          results[i] = { ok: true, value: await readContract(rpc, calls[i] as never) }
        } catch (error) {
          results[i] = { ok: false, error }
        }
      }
    }),
  )
  return assertReached(results)
}

export interface TokenMeta {
  address: `0x${string}`
  symbol: string
  name: string
  /** null when the token does not answer decimals(): amounts are then shown in base units. */
  decimals: number | null
}

const bytes32Abi = [
  { type: 'function', name: 'symbol', stateMutability: 'view', inputs: [], outputs: [{ type: 'bytes32' }] },
  { type: 'function', name: 'name', stateMutability: 'view', inputs: [], outputs: [{ type: 'bytes32' }] },
] as const

const metaCache = new Map<string, TokenMeta>()

async function legacyText(address: `0x${string}`, functionName: 'symbol' | 'name') {
  try {
    const raw = await readContract(rpc, { address, abi: bytes32Abi, functionName })
    return cleanText(hexToString(raw, { size: 32 }))
  } catch {
    return ''
  }
}

export async function readTokens(addresses: readonly `0x${string}`[]): Promise<Map<string, TokenMeta>> {
  const out = new Map<string, TokenMeta>()
  const need: `0x${string}`[] = []
  for (const a of new Set(addresses)) {
    const hit = metaCache.get(a)
    if (hit) out.set(a, hit)
    else need.push(a)
  }
  if (need.length) {
    const res = await readMany(
      need.flatMap((address) => (['symbol', 'name', 'decimals'] as const).map((functionName) => ({ address, abi: erc20Abi as Abi, functionName }))),
    )
    for (const [i, address] of need.entries()) {
      const [s, n, d] = res.slice(i * 3, i * 3 + 3) as [Result, Result, Result]
      const symbol = (s.ok ? cleanText(s.value, 16) : await legacyText(address, 'symbol')) || 'Unnamed token'
      const name = n.ok ? cleanText(n.value) : await legacyText(address, 'name')
      const decimals = d.ok && Number(d.value) >= 0 && Number(d.value) <= 77 ? Number(d.value) : null
      const meta = { address, symbol, name, decimals }
      if (s.ok && d.ok) metaCache.set(address, meta) // partial answers are asked again
      out.set(address, meta)
    }
  }
  return out
}

/** Throws when the address is not a readable ERC-20 (no code, or no balanceOf / decimals). */
export async function readTokenForLock(address: `0x${string}`, owner?: `0x${string}`, spender?: `0x${string}`) {
  const code = await getCode(rpc, { address })
  if (!code) throw new TokenError('There is no contract at this address on X Layer.')
  const meta = (await readTokens([address])).get(address)!
  if (meta.decimals === null) throw new TokenError('This contract does not report decimals, so it cannot be locked from this page.')
  const probe = await readMany([
    { address, abi: erc20Abi as Abi, functionName: 'balanceOf', args: [owner ?? NETWORK.multicall3] },
    ...(owner && spender ? [{ address, abi: erc20Abi as Abi, functionName: 'allowance', args: [owner, spender] }] : []),
  ])
  if (!probe[0]!.ok) throw new TokenError('This contract does not behave like a token.')
  if (owner && spender && !probe[1]!.ok) throw new TokenError('The token allowance could not be read.')
  return {
    meta,
    balance: owner ? (probe[0]!.value as bigint) : null,
    allowance: owner && spender ? ((probe[1] as { value: bigint }).value as bigint) : null,
  }
}
export class TokenError extends Error {}

export const readNativeBalance = (address: `0x${string}`) => getBalance(rpc, { address })
export const readFee = (xlock: `0x${string}`) => readContract(rpc, { address: xlock, abi: xlockAbi, functionName: 'lockFee' })

export interface LockRecordData {
  id: bigint
  owner: `0x${string}`
  token: `0x${string}`
  amount: bigint
  unlockTime: bigint
  burned: boolean
  withdrawn: boolean
  label: string
  status: LockStatus
}
export type LockRow = { id: bigint; lock: LockRecordData; token: TokenMeta } | { id: bigint; error: true }

export async function readLocks(xlock: `0x${string}`, ids: readonly bigint[]): Promise<LockRow[]> {
  const base = { address: xlock, abi: xlockAbi as Abi }
  const res = await readMany(ids.flatMap((id) => [{ ...base, functionName: 'getLock', args: [id] }, { ...base, functionName: 'getLockStatus', args: [id] }]))
  const locks = ids.map((id, i): LockRecordData | null => {
    const l = res[i * 2]!
    const s = res[i * 2 + 1]!
    if (!l.ok || !s.ok || !(STATUSES as readonly string[]).includes(s.value as string)) return null
    const v = l.value as Omit<LockRecordData, 'id' | 'status'>
    return { ...v, label: cleanText(v.label, 256), id, status: s.value as LockStatus }
  })
  const tokens = await readTokens(locks.flatMap((l) => (l && l.status !== 'NOT_FOUND' ? [l.token] : [])))
  return ids.map((id, i): LockRow => {
    const lock = locks[i]
    return lock ? { id, lock, token: tokens.get(lock.token) ?? { address: lock.token, symbol: 'Unnamed token', name: '', decimals: null } } : { id, error: true }
  })
}

export const readLockCount = (xlock: `0x${string}`) => readContract(rpc, { address: xlock, abi: xlockAbi, functionName: 'lockCount' })
export const readUserIds = (xlock: `0x${string}`, user: `0x${string}`) => readContract(rpc, { address: xlock, abi: xlockAbi, functionName: 'getUserLocks', args: [user] })
export const readTokenIds = (xlock: `0x${string}`, token: `0x${string}`) => readContract(rpc, { address: xlock, abi: xlockAbi, functionName: 'getTokenLocks', args: [token] })

/** Where an address typed by someone leads: to the locks of a token, or to those of a wallet. */
export async function addressKind(xlock: `0x${string}`, address: `0x${string}`): Promise<'token' | 'wallet'> {
  const [asToken, asWallet, code] = await Promise.all([readTokenIds(xlock, address), readUserIds(xlock, address), getCode(rpc, { address })])
  return asToken.length ? 'token' : asWallet.length ? 'wallet' : code ? 'token' : 'wallet'
}
