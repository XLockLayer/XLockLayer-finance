import { beforeEach, describe, expect, it, vi } from 'vitest'

const asked: string[][] = []
const BAD = '0xbad'
vi.mock('../chain/reads', () => ({
  // As a request answers in which one token uses up all the gas: nobody in it gets an answer. Alone, only that token has none.
  readTokens: async (part: string[]) => {
    asked.push(part)
    return new Map(part.map((a) => [a, { address: a, symbol: a, name: '', decimals: part.includes(BAD) ? null : 18 }]))
  },
}))
const { loadTokens, uniqueTokens } = await import('../chain/board')
const names = (n: number) => Array.from({ length: n }, (_, i) => `0x${i}` as `0x${string}`)

describe('reading many tokens', () => {
  beforeEach(() => void (asked.length = 0))
  it('asks for twenty at a time and returns all', async () => {
    const got = await loadTokens(names(45))
    expect(got.size).toBe(45)
    expect(asked.map((p) => p.length).sort()).toEqual([20, 20, 5])
  })
  it('does not let one token spoil the others in its request', async () => {
    const got = await loadTokens([...names(25), BAD])
    expect([...got.values()].filter((t) => t.decimals === null).map((t) => t.address)).toEqual([BAD])
    expect(asked.filter((p) => p.length === 1)).toHaveLength(6)
  })
  it('lists each token once, in the order of the locks', () => {
    expect(uniqueTokens([{ token: '0x2' }, { token: '0x1' }, { token: '0x2' }])).toEqual(['0x2', '0x1'])
  })
})
