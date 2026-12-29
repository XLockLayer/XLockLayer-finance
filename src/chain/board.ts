import type { Abi } from 'viem'
import { getBlock } from 'viem/actions'
import { FIRST_PUBLIC_LOCK_ID } from '../config/site'
import { xlockAbi } from '../contract/abi'
import { cleanText } from '../lib/format'
import { countLocks, publicIds, statusAt, type Stats } from '../lib/stats'
import { rpc } from './client'
import { readLockCount, readMany, readTokens, type LockRecordData, type TokenMeta } from './reads'

/*
 * Every public lock, read with lockCount() and getLock(id) and kept in memory while the page is open.
 *   - 250 locks a request, three requests at a time, newest first.
 *   - A burned or withdrawn lock can never change again, so it is read once.
 *   - Locks still in the contract are read again on every refresh while they are few, and every five minutes when not.
 *   - Beyond BOARD_LIMIT only the newest are read, and the page says so.
 */
export const BOARD_LIMIT = 5_000
const PER_REQUEST = 250
const LANES = 3
const FEW = 500
const MANY_MS = 300_000

export interface Board {
  /** newest first */
  locks: LockRecordData[]
  /** public locks in the contract, exact even when not all are read */
  total: number
  stats: Stats
  readAt: number
}
type Raw = Omit<LockRecordData, 'status'>
const kept = new Map<bigint, { lock: Raw; at: number }>()
const isOpen = (l: Raw) => !l.burned && !l.withdrawn
let count = 0n
let last: Board | null = null
export const lastBoard = () => last

/** Makes the next read ask for every lock that can still change, however many there are. */
export const askAgain = () => kept.forEach((k) => (k.at = 0))

export async function loadBoard(xlock: `0x${string}`, onProgress: (done: number, of: number) => void = () => {}): Promise<Board> {
  const [n, block] = await Promise.all([readLockCount(xlock), getBlock(rpc)])
  if (n > count) count = n // it only ever grows; an endpoint may lag behind another
  const ids = publicIds(count, FIRST_PUBLIC_LOCK_ID, BOARD_LIMIT)
  const open = ids.reduce((sum, id) => sum + (kept.has(id) && isOpen(kept.get(id)!.lock) ? 1 : 0), 0)
  const old = Date.now() - (open > FEW ? MANY_MS : 0)
  const need = ids.filter((id) => {
    const k = kept.get(id)
    return !k || (isOpen(k.lock) && k.at <= old)
  })

  let next = 0
  let done = ids.length - need.length
  const lane = async () => {
    while (next < need.length) {
      const part = need.slice(next, (next += PER_REQUEST))
      const res = await readMany(part.map((id) => ({ address: xlock, abi: xlockAbi as Abi, functionName: 'getLock', args: [id] })), 1 << 20)
      res.forEach((r, i) => {
        if (!r.ok) return
        const v = r.value as Omit<Raw, 'id'>
        kept.set(part[i]!, { lock: { ...v, label: cleanText(v.label, 256), id: part[i]! }, at: Date.now() })
      })
      // What was read is kept. A total is never made from an incomplete list.
      const bad = res.find((r) => !r.ok)
      if (bad && !bad.ok) throw bad.error
      onProgress((done += part.length), ids.length)
    }
  }
  await Promise.all(Array.from({ length: LANES }, lane))

  const time = Number(block.timestamp)
  const locks = ids.map((id) => {
    const { lock } = kept.get(id)!
    return { ...lock, status: statusAt(lock, time) }
  })
  last = { locks, total: Math.max(0, Number(count) - FIRST_PUBLIC_LOCK_ID), stats: countLocks(locks, time), readAt: Date.now() }
  return last
}

/** The tokens of these locks, each once, in the order they appear. */
export const uniqueTokens = (locks: readonly { token: `0x${string}` }[]) => [...new Set(locks.map((l) => l.token))]

const TOKENS_A_REQUEST = 20
/**
 * Symbols, names and decimals of any number of tokens, a few at a time. A token contract can be anyone's, and one that
 * uses up a whole request would take the others in it down: whatever stayed without an answer is asked once more alone.
 */
export async function loadTokens(addresses: readonly `0x${string}`[]): Promise<Map<string, TokenMeta>> {
  const out = new Map<string, TokenMeta>()
  let next = 0
  const lane = async () => {
    while (next < addresses.length) {
      const part = addresses.slice(next, (next += TOKENS_A_REQUEST))
      const got = await readTokens(part)
      if (part.length > 1) for (const a of part) if (got.get(a)?.decimals === null) (await readTokens([a])).forEach((t) => got.set(a, t))
      got.forEach((t, a) => out.set(a, t))
    }
  }
  await Promise.all(Array.from({ length: LANES }, lane))
  return out
}
