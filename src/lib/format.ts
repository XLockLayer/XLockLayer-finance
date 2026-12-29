import { formatUnits } from 'viem'

const group = (int: string) => int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** Exact decimal text from a bigint. No floating point. `places` shortens and marks the cut with an ellipsis. */
export function formatAmount(value: bigint, decimals: number, places?: number): string {
  const [int = '0', frac = ''] = formatUnits(value, decimals).split('.')
  if (places === undefined || frac.length <= places) return group(int) + (frac ? '.' + frac : '')
  const cut = frac.slice(0, places)
  if (int === '0' && /^0*$/.test(cut)) return '<0.' + '0'.repeat(places - 1) + '1'
  return group(int) + '.' + cut + '…'
}

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`

export function formatDateTime(unix: bigint | number): string {
  const n = Number(unix)
  if (!Number.isFinite(n) || n > 8_640_000_000_000) return 'Out of range'
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(n * 1000)
}

export function formatUtc(unix: bigint | number): string {
  const n = Number(unix)
  if (!Number.isFinite(n) || n > 8_640_000_000_000) return 'Out of range'
  return new Date(n * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
}

export function formatCountdown(seconds: number): string {
  if (seconds <= 0) return '0s'
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  if (d >= 1) return `${group(String(d))}d ${h}h ${m}m`
  return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`
}

/** Token names and labels are written by strangers: drop control and direction characters, cap the length. */
export function cleanText(input: unknown, max = 40): string {
  if (typeof input !== 'string') return ''
  const s = input.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '').trim()
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}
