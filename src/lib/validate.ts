import { getAddress, isAddress, parseUnits } from 'viem'
import { MAX_LABEL_BYTES, MAX_LOCK_SECONDS } from '../contract/constants'

export type Check<T> = { ok: true; value: T } | { ok: false; error: string }
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

export function checkAddress(raw: string): Check<`0x${string}`> {
  const s = raw.trim()
  if (!s) return fail('Enter an address.')
  if (!/^0x[0-9a-fA-F]{40}$/.test(s)) return fail('An address is 0x followed by 40 characters (0-9, a-f).')
  const body = s.slice(2)
  const mixed = body !== body.toLowerCase() && body !== body.toUpperCase()
  if (mixed && !isAddress(s)) return fail('The capital letters do not match this address. Copy it again from the source.')
  const value = getAddress(s.toLowerCase())
  if (/^0x0{40}$/.test(value)) return fail('This is the empty address.')
  return { ok: true, value }
}

export function checkAmount(raw: string, decimals: number): Check<bigint> {
  const s = raw.trim()
  if (!s) return fail('Enter an amount.')
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return fail('Use digits and at most one decimal point.')
  const frac = s.split('.')[1] ?? ''
  if (frac.length > decimals) return fail(`This token has ${decimals} decimal places at most.`)
  const value = parseUnits(s, decimals)
  if (value === 0n) return fail('The amount must be above zero.')
  if (value >= 2n ** 256n) return fail('The amount is too large.')
  return { ok: true, value }
}

/** `local` is the value of a datetime-local input. Contract rule: now < unlock <= now + 36500 days. */
export function checkUnlockTime(local: string, nowSec: number, after?: number): Check<number> {
  if (!local) return fail('Choose a date and time.')
  const value = Math.floor(new Date(local).getTime() / 1000)
  if (!Number.isFinite(value)) return fail('This date cannot be read.')
  if (value <= nowSec + 60) return fail('Choose a time at least a few minutes ahead.')
  if (after !== undefined && value <= after) return fail('The new time must be later than the current unlock time.')
  if (value > nowSec + MAX_LOCK_SECONDS) return fail('The contract allows at most 36,500 days ahead.')
  return { ok: true, value }
}

export const labelBytes = (label: string) => new TextEncoder().encode(label).length

export function checkLabel(label: string): Check<string> {
  return labelBytes(label) > MAX_LABEL_BYTES ? fail(`The label is longer than ${MAX_LABEL_BYTES} bytes.`) : { ok: true, value: label }
}

export function toLocalInput(unix: number): string {
  const d = new Date(unix * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
