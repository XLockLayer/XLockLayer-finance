import { encodeErrorResult, parseAbi, ContractFunctionRevertedError } from 'viem'
import { describe, expect, it } from 'vitest'
import { resolveContract, resolveLink } from '../config/register'
import { CONTRACT, explorerAddressUrl, SOURCIFY_URL } from '../config/registry'
import { xlockAbi } from '../contract/abi'
import { DEAD_ADDRESS, MAX_LOCK_SECONDS } from '../contract/constants'
import { explain } from '../contract/errors'
import { cleanText, formatAmount, formatCountdown } from '../lib/format'
import { checkAddress, checkAmount, checkLabel, checkUnlockTime, toLocalInput } from '../lib/validate'

/* A published EIP-55 example address; test input only. */
const A = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed'

describe('contract register', () => {
  it('is inert unless stated', () => {
    expect(resolveContract({ state: 'absent', value: '' }).kind).toBe('absent')
    expect(resolveContract({ state: 'absent', value: A }).kind).toBe('absent')
    expect(resolveContract({ state: 'unconfirmed', value: A }).kind).toBe('unconfirmed')
  })
  it('accepts only an exact checksummed, non-reserved address', () => {
    expect(resolveContract({ state: 'stated', value: A })).toEqual({ kind: 'stated', address: A })
    for (const value of ['', '0x1234', A.toLowerCase(), A.slice(0, -1) + 'D', '0x' + '0'.repeat(40), DEAD_ADDRESS, '0x' + 'ab'.repeat(32)])
      expect(resolveContract({ state: 'stated', value }).kind, value).toBe('invalid')
  })
})

describe('link register', () => {
  it('derives the handle from a stated https URL', () => {
    expect(resolveLink({ state: 'stated', value: 'https://x.com/sample' }, 'x')).toEqual({ url: 'https://x.com/sample', handle: 'sample' })
    expect(resolveLink({ state: 'stated', value: 'https://github.com/sample/repo' }, 'github')?.handle).toBe('sample')
    expect(resolveLink({ state: 'stated', value: 'https://t.me/sample' }, 'telegram')?.url).toBe('https://t.me/sample')
    expect(resolveLink({ state: 'stated', value: 'https://github.com/sample' }, 'telegram')).toBeNull()
  })
  it('stays inert otherwise', () => {
    for (const value of ['', '#', 'x.com/sample', 'http://x.com/sample', 'https://x.com/', 'https://evil.example/sample', 'javascript:alert(1)'])
      expect(resolveLink({ state: 'stated', value }, 'x'), value).toBeNull()
    expect(resolveLink({ state: 'unconfirmed', value: 'https://x.com/sample' }, 'x')).toBeNull()
    expect(resolveLink({ state: 'absent', value: 'https://x.com/sample' }, 'x')).toBeNull()
  })
})

describe('user input', () => {
  it('checks address checksums without rejecting plain hex', () => {
    expect(checkAddress(A)).toEqual({ ok: true, value: A })
    expect(checkAddress(` ${A.toLowerCase()} `)).toEqual({ ok: true, value: A })
    expect(checkAddress(A.slice(0, -1) + 'D').ok).toBe(false)
    expect(checkAddress('0x' + '0'.repeat(40)).ok).toBe(false)
    expect(checkAddress('0x' + 'ab'.repeat(32)).ok).toBe(false)
  })
  it('turns amounts into exact integers for any decimals', () => {
    expect(checkAmount('1.000000000000000001', 18)).toEqual({ ok: true, value: 1000000000000000001n })
    expect(checkAmount('12345678901234567.89', 6)).toEqual({ ok: true, value: 12345678901234567890000n })
    expect(checkAmount('7', 0)).toEqual({ ok: true, value: 7n })
    expect(checkAmount('7.1', 0).ok).toBe(false)
    expect(checkAmount('1.0000001', 6).ok).toBe(false)
    for (const bad of ['', '0', '0.0', '-1', '1e5', '1,000', '.', 'abc']) expect(checkAmount(bad, 18).ok, bad).toBe(false)
    expect(checkAmount('9'.repeat(80), 0).ok).toBe(false)
  })
  it('follows the contract bounds for unlock times', () => {
    const now = 1_800_000_000 - (1_800_000_000 % 60)
    expect(checkUnlockTime(toLocalInput(now + 3600), now)).toEqual({ ok: true, value: now + 3600 })
    expect(checkUnlockTime(toLocalInput(now - 60), now).ok).toBe(false)
    expect(checkUnlockTime(toLocalInput(now), now).ok).toBe(false)
    expect(checkUnlockTime(toLocalInput(now + MAX_LOCK_SECONDS + 120), now).ok).toBe(false)
    expect(checkUnlockTime(toLocalInput(now + 7200), now, now + 7200).ok).toBe(false)
    expect(checkUnlockTime('', now).ok).toBe(false)
  })
  it('limits labels by bytes, not characters', () => {
    expect(checkLabel('a'.repeat(256)).ok).toBe(true)
    expect(checkLabel('a'.repeat(257)).ok).toBe(false)
    expect(checkLabel('é'.repeat(128)).ok).toBe(true)
    expect(checkLabel('é'.repeat(129)).ok).toBe(false)
  })
})

describe('display', () => {
  it('formats without floating point', () => {
    expect(formatAmount(123456789012345678901234567890n, 18)).toBe('123,456,789,012.34567890123456789')
    expect(formatAmount(1_234_567_890n, 6, 2)).toBe('1,234.56…')
    expect(formatAmount(1n, 18, 4)).toBe('<0.0001')
    expect(formatAmount(5n, 0)).toBe('5')
  })
  it('counts down', () => {
    expect(formatCountdown(0)).toBe('0s')
    expect(formatCountdown(-5)).toBe('0s')
    expect(formatCountdown(90_061)).toBe('1d 1h 1m')
    expect(formatCountdown(3661)).toBe('1h 01m 01s')
  })
  it('strips control and direction characters from strangers’ text', () => {
    expect(cleanText('a\u202eb\u0000c\u200bd')).toBe('abcd')
    expect(cleanText('x'.repeat(100), 10)).toHaveLength(10)
    expect(cleanText(42)).toBe('')
  })
})

describe('failures', () => {
  const reverted = (data: `0x${string}`) => new ContractFunctionRevertedError({ abi: xlockAbi, data, functionName: 'lock' })
  const reason = (s: string) => encodeErrorResult({ abi: parseAbi(['error Error(string)']), errorName: 'Error', args: [s] })

  it('keeps a declined signature apart from a revert and an outage', () => {
    expect(explain({ code: 4001 }).kind).toBe('rejected')
    expect(explain(reverted(reason('Tokens still locked'))).kind).toBe('revert')
    expect(explain(new Error('fetch failed')).kind).toBe('network')
  })
  it('explains contract and token reverts', () => {
    expect(explain(reverted(reason('Not the lock owner'))).message).toContain('Only the wallet that owns')
    const short = encodeErrorResult({ abi: xlockAbi, errorName: 'ERC20InsufficientBalance', args: [A, 1n, 2n] })
    expect(explain(reverted(short)).message).toBe('The token balance is too low.')
  })
})

describe('links to the chain', () => {
  it('makes both from the one contract address and the chain', () => {
    expect(explorerAddressUrl(CONTRACT.value)).toBe('https://www.oklink.com/x-layer/address/0x86c888762623c3BC26441f8C8Eb943C56A5DDe33')
    expect(SOURCIFY_URL).toBe('https://repo.sourcify.dev/196/0x86c888762623c3BC26441f8C8Eb943C56A5DDe33')
  })
})
