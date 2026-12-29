import { describe, expect, it } from 'vitest'
import { formatQuery, groupTokens, pageOf, parseQuery, searchLocks, searchTokens, type ListedLock } from '../lib/list'

const T1 = ('0x' + 'Aa'.repeat(20)) as `0x${string}`
const T2 = ('0x' + 'b2'.repeat(20)) as `0x${string}`
const T3 = ('0x' + 'c3'.repeat(20)) as `0x${string}`
const ME = '0x' + 'D4'.repeat(20)
const lock = (id: number, o: Partial<ListedLock> = {}) => ({ id: BigInt(id), owner: ME, token: T1, amount: 10n, label: '', status: 'LOCKED', ...o }) as ListedLock & { token: `0x${string}` }
const LOCKS = [
  lock(12, { token: T2, label: 'Team Reserve', status: 'BURNED' }),
  lock(5, { status: 'CLAIMABLE', amount: 7n }),
  lock(4, { token: T3, owner: '0x' + 'e5'.repeat(20), status: 'UNLOCKED' }),
  lock(3, { label: 'round 12' }),
  lock(2, { token: T3, status: 'CLAIMABLE' }),
]
const NAMES = new Map([
  [T1, { symbol: 'FHBR', name: 'Fixture Harbour' }],
  [T2, { symbol: 'NWP', name: 'Northwind Points' }],
])
const find = (q: string, status: '' | 'locked' | 'claimable' | 'withdrawn' | 'burned' = '') => searchLocks(LOCKS, NAMES, { q, status }).map((l) => Number(l.id))

describe('searching locks', () => {
  it('shows all without a search, in the given order', () => expect(find(' ')).toEqual([12, 5, 4, 3, 2]))
  it('takes #12 as an ID only, and 12 as an ID or part of a text', () => {
    expect(find('#12')).toEqual([12])
    expect(find('12')).toEqual([12, 3])
    expect(find('#99')).toEqual([])
    expect(find('#team')).toEqual([])
    const named = [lock(12), lock(7, { label: 'After #12' })]
    expect(searchLocks(named, NAMES, { q: '#12', status: '' }).map((l) => l.id)).toEqual([12n])
    expect(searchLocks(named, NAMES, { q: 'after #12', status: '' }).map((l) => l.id)).toEqual([7n])
  })
  it('finds symbol, name and label in any letter case', () => {
    expect(find('fhbr')).toEqual([5, 3])
    expect(find('NORTHWIND')).toEqual([12])
    expect(find('team res')).toEqual([12])
  })
  it('finds tokens and wallets by the start of their address', () => {
    expect(find('0xAAAA')).toEqual([5, 3])
    expect(find(ME.toLowerCase())).toEqual([12, 5, 3, 2])
    expect(find('0xE5')).toEqual([4])
    expect(find('0xd5')).toEqual([])
  })
  it('filters by status, with and without a search', () => {
    expect(find('', 'locked')).toEqual([3])
    expect(find('', 'claimable')).toEqual([5, 2])
    expect(find('', 'withdrawn')).toEqual([4])
    expect(find('', 'burned')).toEqual([12])
    expect(find('fhbr', 'claimable')).toEqual([5])
  })
  it('works before the names are read', () => expect(searchLocks(LOCKS, undefined, { q: 'round', status: '' }).map((l) => l.id)).toEqual([3n]))
})

describe('tokens', () => {
  it('adds up only what is still in the contract', () => {
    expect(groupTokens(LOCKS)).toEqual([
      { token: T1, locks: 2, active: 2, held: 17n },
      { token: T3, locks: 2, active: 1, held: 10n },
      { token: T2, locks: 1, active: 0, held: 0n },
    ])
    expect(groupTokens([])).toEqual([])
  })
  it('puts one token written in two ways together', () => {
    expect(groupTokens([lock(2), lock(3, { token: T1.toLowerCase() })])).toMatchObject([{ locks: 2, held: 20n }])
  })
  it('is searched by symbol, name and start of address', () => {
    const all = groupTokens(LOCKS), of = (q: string) => searchTokens(all, NAMES, q).map((t) => t.token)
    expect(of('')).toEqual([T1, T3, T2])
    expect(of('points')).toEqual([T2])
    expect(of('fh')).toEqual([T1])
    expect(of('0xC3c3')).toEqual([T3])
    expect(of('0xzz')).toEqual([])
  })
})

describe('pages', () => {
  const list = Array.from({ length: 45 }, (_, i) => i)
  it('cuts a list and stays within it', () => {
    expect(pageOf(list, 1, 20)).toMatchObject({ page: 1, pages: 3, from: 1, to: 20 })
    expect(pageOf(list, 3, 20)).toMatchObject({ items: [40, 41, 42, 43, 44], page: 3, from: 41, to: 45 })
    expect(pageOf(list, 99, 20).page).toBe(3)
    expect(pageOf(list.slice(0, 40), 9, 20)).toMatchObject({ pages: 2, page: 2 })
    expect(pageOf([], 4, 20)).toEqual({ items: [], page: 1, pages: 1, from: 0, to: 0 })
  })
  it('keeps search, status and page in the address', () => {
    expect(parseQuery('?q=a+b&status=burned&page=3')).toEqual({ q: 'a b', status: 'burned', page: 3 })
    for (const bad of ['?status=toString&page=0', '?status=open&page=-1', '?page=1e3', '?page=x', '']) expect(parseQuery(bad)).toEqual({ q: '', status: '', page: 1 })
    expect(parseQuery('?q=' + 'a'.repeat(200)).q).toHaveLength(80)
    expect(formatQuery({ q: ' ', status: '', page: 1 })).toBe('')
    const all = { q: 'ß & #1', status: 'locked', page: 2 } as const
    expect(parseQuery(formatQuery(all))).toEqual(all)
  })
})
