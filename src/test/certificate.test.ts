import { describe, expect, it } from 'vitest'
import type { LockStatus } from '../contract/constants'
import { certify, fileName, headOf, parseId, postOnX, shareText, utcDate, versionOf, type ReadLock } from '../proof/certificate'
import { compose, setAmount } from '../proof/card'
import { rewriteHead } from '../proof/edge'
import { proofPath } from '../proof/path'
import { qr } from '../proof/qr'

const T = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed' as const // published EIP-55 examples; test input only
const X = '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359' as const
const row = (o: { id?: bigint; status?: LockStatus; amount?: bigint; symbol?: string; decimals?: number | null; label?: string } = {}): ReadLock => ({
  id: o.id ?? 7n,
  lock: { id: o.id ?? 7n, owner: X, token: T, amount: o.amount ?? 1_250_500_000n, unlockTime: 1_814_055_420n, burned: o.status === 'BURNED', withdrawn: o.status === 'UNLOCKED', label: o.label ?? '', status: o.status ?? 'LOCKED' },
  token: { address: T, symbol: o.symbol ?? 'ABC', name: 'Abc', decimals: o.decimals === undefined ? 6 : o.decimals },
})
const make = (o?: Parameters<typeof row>[0]) => certify(row(o), X)!

describe('certificate', () => {
  it('names each state after what the contract reports', () => {
    expect((['LOCKED', 'CLAIMABLE', 'BURNED', 'UNLOCKED'] as const).map((status) => make({ status }).title)).toEqual(['Token Lock Certificate', 'Claimable Position', 'Token Burn Certificate', 'Completed Position'])
    expect(certify(row({ status: 'NOT_FOUND' }), X)).toBeNull()
  })
  it('keeps amounts exact at any size and any decimals', () => {
    expect(make().amount).toBe('1,250.5')
    expect(make({ amount: 2n ** 256n - 1n, decimals: 0 }).amount.replaceAll(',', '')).toBe((2n ** 256n - 1n).toString())
    expect(make({ amount: 1n, decimals: 18 }).amount).toBe('0.000000000000000001')
  })
  it('describes missing token details instead of guessing them', () => {
    const c = make({ decimals: null, symbol: 'Unnamed token', amount: 5n })
    expect(`${c.amount} ${c.unit}`).toBe('5 base units of 0x5aAe…eAed')
    expect(c.partial).toBe(true)
    expect(make({ symbol: 'Unnamed token' }).unit).toBe('tokens of 0x5aAe…eAed')
  })
  it('accepts only canonical ids', () => {
    expect(parseId('0')).toBe(0n)
    for (const bad of ['', '007', '-1', '1.5', '0x1', ' 1', '1 ', 'abc', '9'.repeat(31)]) expect(parseId(bad), bad).toBeNull()
  })
  it('spells dates the same everywhere', () => {
    expect(utcDate(1_814_055_420)).toBe('27 Jun 2027, 00:17 UTC')
    expect(utcDate(1e15)).toBe('Out of range')
  })
  it('reads the id from the address', () => {
    expect(['/proof/12', '/proof/12/', '/sub/proof/3', '/proof', '/proof/', '/proof/a/b', '/', '/proofs/1'].map(proofPath)).toEqual(['12', '12', '3', '', '', 'a/b', null, null])
  })
})

describe('sharing', () => {
  it('writes the post from the record and encodes it', () => {
    const text = '1,250.5 ABC locked on X Layer through XLock.\n\nUnlock: 27 Jun 2027, 00:17 UTC\n\nView the on-chain record:\nhttps://xlock.finance/proof/7'
    expect(shareText(make())).toBe(text)
    expect(new URL(postOnX(make())).searchParams.get('text')).toBe(text)
    expect(shareText(make({ status: 'BURNED' }))).toBe('1,250.5 ABC burned through XLock on X Layer.\n\nView the on-chain record:\nhttps://xlock.finance/proof/7')
  })
  it('does not let a symbol add a link or a mention', () => {
    for (const symbol of ['evil.com', '@someone', 'https://a.b', '#tag', 'a/b']) expect(shareText(make({ symbol })), symbol).toContain('1,250.5 tokens of 0x5aAe…eAed')
    expect(shareText(make({ symbol: 'USD.e' }))).toContain('USD.e')
    expect(new URL(postOnX(make({ symbol: '&url=x' }))).searchParams.has('url')).toBe(false)
  })
  it('names files after the lock', () => {
    expect([fileName(make()), fileName(make({ status: 'BURNED' }))]).toEqual(['XLock-Lock-7.png', 'XLock-Burn-7.png'])
  })
  it('changes the picture address whenever the picture changes', () => {
    const v = [make(), make({ status: 'CLAIMABLE' }), make({ status: 'BURNED' }), make({ amount: 1n }), make({ symbol: 'XYZ' })].map(versionOf)
    expect(new Set(v).size).toBe(v.length)
    expect(versionOf(make())).toBe(v[0])
  })
})

describe('social tags and picture', () => {
  const page = '<!doctype html><html><head><meta charset="utf-8" /><title>Old</title><meta name="description" content="old" /><meta property="og:title" content="old" /></head><body><div id="root"><p>x</p></div></body></html>'
  it('replaces the general tags and escapes everything', () => {
    const html = rewriteHead(page, headOf(make({ symbol: '"><script>$&' })))
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('old')
    expect(html.match(/og:title/g)).toHaveLength(1)
    expect(html).toContain('&#34;&#62;&#60;script&#62;$&#38;')
    expect(html.indexOf('<base href="/" />')).toBeLessThan(html.indexOf('og:title'))
  })
  it('sets long amounts smaller, then on several lines, without losing a digit', () => {
    const long = make({ amount: 2n ** 256n - 1n, decimals: 0 }).amount
    expect(setAmount('1,250.5').lines).toEqual(['1,250.5'])
    expect(setAmount(long).lines.length).toBeLessThanOrEqual(4)
    expect(setAmount(long).lines.join('')).toBe(long)
    const wide = setAmount('123,456,789,012,345,678,901,234,567,890').lines
    expect(wide.length).toBeGreaterThan(1)
    expect(wide.slice(0, -1).every((l) => l.endsWith(','))).toBe(true)
  })
  it('uses the token address when a symbol cannot be drawn', () => {
    expect(compose(make({ symbol: '漢字' })).map((p) => p.text)).toContain('tokens of 0x5aAe…eAed')
  })
  it('makes a code of the right shape', () => {
    const c = qr('https://xlock.finance/proof/7')
    expect(c.size).toBe(29)
    expect([c.dark(0, 0), c.dark(1, 1), c.dark(3, 3)]).toEqual([true, false, true])
  })
})
