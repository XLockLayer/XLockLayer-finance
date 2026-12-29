import { getAddress, isAddress, zeroAddress } from 'viem'
import type { Register } from './registry'

export type ContractEntry =
  | { kind: 'stated'; address: `0x${string}` }
  | { kind: 'absent' }
  | { kind: 'unconfirmed' }
  | { kind: 'invalid'; reason: string }

/** Only an exact, checksummed, non-special address in a 'stated' record is ever used. */
export function resolveContract(r: Register): ContractEntry {
  if (r.state === 'absent') return { kind: 'absent' }
  if (r.state === 'unconfirmed') return { kind: 'unconfirmed' }
  if (!isAddress(r.value, { strict: false })) return { kind: 'invalid', reason: 'not an address' }
  if (getAddress(r.value) !== r.value) return { kind: 'invalid', reason: 'checksum does not match' }
  const low = r.value.toLowerCase()
  if (low === zeroAddress || low === '0x000000000000000000000000000000000000dead') return { kind: 'invalid', reason: 'reserved address' }
  return { kind: 'stated', address: r.value }
}

const HOSTS = { x: ['x.com'], github: ['github.com'], telegram: ['t.me'] } as const

export interface LinkEntry {
  url: string
  handle: string
}

/** Link rule: the URL is stored, the handle is derived from it. Anything else is inert. */
export function resolveLink(r: Register, kind: keyof typeof HOSTS): LinkEntry | null {
  if (r.state !== 'stated') return null
  let u: URL
  try {
    u = new URL(r.value)
  } catch {
    return null
  }
  const first = u.pathname.split('/').filter(Boolean)[0]
  if (u.protocol !== 'https:' || !(HOSTS[kind] as readonly string[]).includes(u.hostname) || !first) return null
  return { url: u.href, handle: first }
}
