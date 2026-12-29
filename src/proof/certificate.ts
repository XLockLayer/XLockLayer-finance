import type { LockRow } from '../chain/reads'
import { NETWORK } from '../config/network'
import { SITE_URL } from '../config/site'
import { formatAmount, shortAddress } from '../lib/format'

/*
 * One lock record, worded for people. The page, the downloaded picture, the share text and the social preview are all
 * made from this, and this is made only from what the contract and the token contract answered.
 */
export type ReadLock = Extract<LockRow, { lock: unknown }>
export type Kind = 'lock' | 'claimable' | 'burn' | 'completed'

export interface Certificate {
  id: string
  kind: Kind
  title: string
  state: string
  /** exact, never rounded */
  amount: string
  /** the symbol, or a plain description when the token does not give a usable one */
  unit: string
  tokenName: string
  token: `0x${string}`
  owner: `0x${string}`
  contract: `0x${string}`
  unlockUnix: number
  unlock: string
  /** one sentence about the state */
  line: string
  label: string
  /** the token did not answer for its symbol or decimals; asked again on the next read */
  partial: boolean
  url: string
}

/** How an amount is described when the token does not say how many decimals it has. */
export const BASE_UNITS = 'base units of'

const WORDS: Record<Kind, { title: string; state: string; line: (date: string) => string }> = {
  lock: { title: 'Token Lock Certificate', state: 'Locked', line: (d) => `Locked until ${d}` },
  claimable: { title: 'Claimable Position', state: 'Claimable', line: (d) => `Unlock time reached ${d}` },
  burn: { title: 'Token Burn Certificate', state: 'Burned', line: () => 'Sent to the dead address, for good' },
  completed: { title: 'Completed Position', state: 'Withdrawn', line: () => 'Withdrawn by the owner' },
}
const KIND = { LOCKED: 'lock', CLAIMABLE: 'claimable', BURNED: 'burn', UNLOCKED: 'completed' } as const

/** A lock ID exactly as the contract counts it: digits, no sign, no leading zero. */
export const parseId = (raw: string): bigint | null => (/^(0|[1-9]\d{0,29})$/.test(raw) ? BigInt(raw) : null)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** Spelled out here so the server, every browser and the pictures agree to the letter. */
export function utcDate(unix: number): string {
  if (!Number.isFinite(unix) || unix > 8_640_000_000_000) return 'Out of range'
  const d = new Date(unix * 1000)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`
}

export const certificateUrl = (id: string) => `${SITE_URL}/proof/${id}`

export function certify(row: ReadLock, contract: `0x${string}`): Certificate | null {
  const { lock, token } = row
  if (lock.status === 'NOT_FOUND') return null
  const kind = KIND[lock.status]
  const id = lock.id.toString()
  const unlockUnix = Number(lock.unlockTime)
  const unlock = utcDate(unlockUnix)
  const named = token.symbol !== 'Unnamed token'
  return {
    id,
    kind,
    title: WORDS[kind].title,
    state: WORDS[kind].state,
    amount: token.decimals === null ? formatAmount(lock.amount, 0) : formatAmount(lock.amount, token.decimals),
    unit: token.decimals === null ? `${BASE_UNITS} ${named ? token.symbol : shortAddress(lock.token)}` : named ? token.symbol : `tokens of ${shortAddress(lock.token)}`,
    tokenName: token.name,
    token: lock.token,
    owner: lock.owner,
    contract,
    unlockUnix,
    unlock,
    line: WORDS[kind].line(unlock),
    label: lock.label,
    partial: token.decimals === null || !named,
    url: certificateUrl(id),
  }
}

/** A symbol is written by a stranger. One that would turn into a link or a mention in a post is replaced by the token address. */
const postable = (c: Certificate) => (/:\/\/|www\.|\.[a-z]{2,}|[@#/]/i.test(c.unit) ? `tokens of ${shortAddress(c.token)}` : c.unit)

export function shareText(c: Certificate): string {
  const what = `${c.amount} ${postable(c)}`
  const record = `View the on-chain record:\n${c.url}`
  if (c.kind === 'burn') return `${what} burned through XLock on ${NETWORK.name}.\n\n${record}`
  if (c.kind === 'completed') return `${what}: lock completed on ${NETWORK.name} through XLock, and withdrawn by its owner.\n\nUnlock: ${c.unlock}\n\n${record}`
  return `${what} locked on ${NETWORK.name} through XLock.\n\nUnlock: ${c.unlock}\n\n${record}`
}
/** Opens the composer with the text filled in. Nothing is posted until the person posts it, and no picture is attached. */
export const postOnX = (c: Certificate) => `https://x.com/intent/post?text=${encodeURIComponent(shareText(c))}`

export const fileName = (c: Certificate) => `XLock-${c.kind === 'burn' ? 'Burn' : 'Lock'}-${c.id}.png`

/** Raise when the artwork itself is redrawn. */
const ART = '1'
/** Changes whenever anything shown in the picture changes, so a preview is fetched again after an extension or a burn. */
export function versionOf(c: Certificate): string {
  let h = 0x811c9dc5
  for (const ch of [ART, c.kind, c.amount, c.unit, c.unlock, c.contract].join('\n')) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193)
  return (h >>> 0).toString(36)
}
export interface Head {
  title: string
  description: string
  url: string
  image: string
  alt: string
  index: boolean
}
export function headOf(c: Certificate): Head {
  const what = `${c.amount} ${c.unit}`
  const title = c.kind === 'burn' ? `${what} burned` : c.kind === 'completed' ? `${what}: lock completed` : c.kind === 'claimable' ? `${what}: unlock time reached` : `${what} locked until ${c.unlock}`
  return {
    title: `${title} · XLock`,
    description: `${c.title}, lock ${c.id} on ${NETWORK.name}. Read from the XLock contract; anyone can check the record.`,
    url: c.url,
    image: `${SITE_URL}/api/og/${c.id}.png?v=${versionOf(c)}`,
    alt: `${c.title} for lock ${c.id}: ${what}. ${c.line}.`,
    index: true,
  }
}
