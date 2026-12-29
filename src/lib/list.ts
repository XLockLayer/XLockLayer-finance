import type { LockStatus } from '../contract/constants'

/** What Explore and Tokens search in. */
export interface ListedLock {
  id: bigint
  owner: string
  token: string
  amount: bigint
  label: string
  status: LockStatus
}
export interface Named {
  symbol: string
  name: string
}

export const STATUS_FILTERS = { locked: 'LOCKED', claimable: 'CLAIMABLE', withdrawn: 'UNLOCKED', burned: 'BURNED' } as const
export type StatusFilter = keyof typeof STATUS_FILTERS

export interface ListQuery {
  q: string
  status: StatusFilter | ''
  page: number
}

export function parseQuery(search: string): ListQuery {
  const p = new URLSearchParams(search)
  const status = p.get('status') ?? ''
  const page = p.get('page') ?? ''
  return { q: (p.get('q') ?? '').slice(0, 80), status: Object.hasOwn(STATUS_FILTERS, status) ? (status as StatusFilter) : '', page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1 }
}

/** The address part for a list: only what differs from the plain list. */
export function formatQuery({ q, status, page }: ListQuery): string {
  const p = new URLSearchParams()
  if (q.trim()) p.set('q', q.trim())
  if (status) p.set('status', status)
  if (page > 1) p.set('page', String(page))
  return p.size ? '?' + p : ''
}

const has = (needle: string, ...texts: (string | undefined)[]) => texts.some((t) => t?.toLowerCase().includes(needle))

/** #12 is a lock ID and nothing else. 12 is a lock ID or part of a name. 0x is the start of an address. The rest is part of a name or label. */
export function searchLocks<L extends ListedLock>(locks: readonly L[], names: ReadonlyMap<string, Named> | undefined, query: Pick<ListQuery, 'q' | 'status'>): L[] {
  const q = query.q.trim().toLowerCase()
  const status = query.status && STATUS_FILTERS[query.status]
  const id = /^#?\s*(\d{1,30})$/.exec(q)?.[1]
  return locks.filter((l) => {
    if (status && l.status !== status) return false
    if (!q) return true
    if (id !== undefined && l.id === BigInt(id)) return true
    if (q.startsWith('#')) return false
    if (q.startsWith('0x')) return l.token.toLowerCase().startsWith(q) || l.owner.toLowerCase().startsWith(q)
    const t = names?.get(l.token)
    return has(q, t?.symbol, t?.name, l.label)
  })
}

export interface TokenTotal {
  token: `0x${string}`
  locks: number
  /** locks whose tokens are still in the contract: Locked or Claimable */
  active: number
  /** what those locks hold together, in base units */
  held: bigint
}

/** One entry for each token: most locks first, and among equals the one locked last. */
export function groupTokens(locks: readonly (ListedLock & { token: `0x${string}` })[]): TokenTotal[] {
  const by = new Map<string, TokenTotal>()
  for (const l of locks) {
    const key = l.token.toLowerCase()
    const t = by.get(key) ?? { token: l.token, locks: 0, active: 0, held: 0n }
    by.set(key, t)
    t.locks++
    if (l.status === 'LOCKED' || l.status === 'CLAIMABLE') {
      t.active++
      t.held += l.amount
    }
  }
  return [...by.values()].sort((a, b) => b.locks - a.locks)
}

export function searchTokens(tokens: readonly TokenTotal[], names: ReadonlyMap<string, Named> | undefined, q: string): TokenTotal[] {
  const n = q.trim().toLowerCase()
  if (!n) return [...tokens]
  if (n.startsWith('0x')) return tokens.filter((t) => t.token.toLowerCase().startsWith(n))
  return tokens.filter((t) => has(n, names?.get(t.token)?.symbol, names?.get(t.token)?.name))
}

/** One page of a list. A page beyond the end is the last one. */
export function pageOf<T>(list: readonly T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(list.length / size))
  const at = Math.min(Math.max(1, page), pages)
  const from = (at - 1) * size
  return { items: list.slice(from, from + size), page: at, pages, from: list.length ? from + 1 : 0, to: Math.min(from + size, list.length) }
}
