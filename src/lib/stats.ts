import type { LockStatus } from '../contract/constants'

export interface LockFields {
  token: string
  unlockTime: bigint
  burned: boolean
  withdrawn: boolean
}

/** The rule of getLockStatus in the contract, applied to the fields of getLock and the time of a block. */
export const statusAt = (l: Omit<LockFields, 'token'>, time: number): Exclude<LockStatus, 'NOT_FOUND'> =>
  l.burned ? 'BURNED' : l.withdrawn ? 'UNLOCKED' : BigInt(time) >= l.unlockTime ? 'CLAIMABLE' : 'LOCKED'

export const SOON_SECONDS = 30 * 86_400

export interface Stats {
  /** still in the contract: Locked or Claimable */
  active: number
  /** Locked, with an unlock time in the next 30 days */
  soon: number
  burns: number
  tokens: number
}

export function countLocks(locks: readonly LockFields[], time: number): Stats {
  const s: Stats = { active: 0, soon: 0, burns: 0, tokens: new Set(locks.map((l) => l.token.toLowerCase())).size }
  for (const l of locks) {
    const status = statusAt(l, time)
    if (status === 'BURNED') s.burns++
    if (status === 'LOCKED' || status === 'CLAIMABLE') s.active++
    if (status === 'LOCKED' && l.unlockTime <= BigInt(time + SOON_SECONDS)) s.soon++
  }
  return s
}

/** The locks to list, newest first: none before `first`, and at most `limit`. */
export function publicIds(count: bigint, first: number, limit: number): bigint[] {
  const from = count - BigInt(limit) > BigInt(first) ? count - BigInt(limit) : BigInt(first)
  const ids: bigint[] = []
  for (let id = count - 1n; id >= from; id--) ids.push(id)
  return ids
}
