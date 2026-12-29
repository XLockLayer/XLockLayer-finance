import { describe, expect, it } from 'vitest'
import { mayReload, QUIET_MS, STAMP } from '../lib/reload'

const store = (first?: string) => {
  const m = new Map(first === undefined ? [] : [[STAMP, first]])
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}
const at = (now: number, o = {}) => ({ now, online: true, busy: false, ...o })
const T = 1_800_000_000_000

describe('reload after a part is missing', () => {
  it('happens once, then not again within a minute', () => {
    const s = store()
    expect(mayReload(s, at(T))).toBe(true)
    expect(mayReload(s, at(T + 1))).toBe(false)
    expect(mayReload(s, at(T + QUIET_MS - 1))).toBe(false)
    expect(mayReload(s, at(T + QUIET_MS))).toBe(true)
  })
  it('does not happen offline or with a wallet connected, and leaves no stamp', () => {
    const s = store()
    expect(mayReload(s, at(T, { online: false }))).toBe(false)
    expect(mayReload(s, at(T, { busy: true }))).toBe(false)
    expect(s.getItem(STAMP)).toBeNull()
  })
  it('does not happen when the stamp cannot be kept', () => {
    expect(mayReload({ getItem: () => null, setItem: () => {} }, at(T))).toBe(false)
    expect(mayReload({ getItem: () => { throw new Error('blocked') }, setItem: () => {} }, at(T))).toBe(false)
  })
  it('survives a damaged stamp and a clock set back', () => {
    expect(mayReload(store('x'), at(T))).toBe(true)
    expect(mayReload(store(String(T + 5000)), at(T))).toBe(false)
  })
})
