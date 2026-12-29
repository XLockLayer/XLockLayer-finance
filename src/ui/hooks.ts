import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { probeContract, type Probe } from '../chain/verify'
import { readFee } from '../chain/reads'
import { getWallet, subscribeWallet, type WalletState } from '../chain/wallet'
import { resolveContract } from '../config/register'
import { CONTRACT } from '../config/registry'
import { NETWORK } from '../config/network'

export function useWallet(): WalletState & { wrongChain: boolean } {
  const [s, set] = useState(getWallet)
  useEffect(() => {
    set(getWallet())
    return subscribeWallet(() => set(getWallet()))
  }, [])
  return { ...s, wrongChain: s.status === 'connected' && s.chainId !== NETWORK.chainId }
}

export interface Resource<T> {
  data: T | undefined
  /** key the data belongs to */
  loading: boolean
  failed: boolean
  /** data is kept from an earlier successful read and the latest read failed */
  stale: boolean
  error: unknown
  refresh: () => void
}

/**
 * Read with: stale-response protection, last-known-good data, exponential backoff (2 s to 60 s),
 * periodic refresh, pause while the tab is hidden and refresh when it returns.
 * `key === null` means "do not read".
 */
export function useResource<T>(key: string | null, load: () => Promise<T>, everyMs = 0): Resource<T> {
  const [s, set] = useState<{ key: string | null; data?: T; error?: unknown; loading: boolean }>({ key: null, loading: false })
  const [nonce, setNonce] = useState(0)
  const loader = useRef(load)
  loader.current = load

  useEffect(() => {
    if (key === null) {
      set({ key: null, loading: false })
      return
    }
    let dead = false
    let timer = 0
    let fails = 0
    let running = false
    const schedule = (ms: number) => {
      clearTimeout(timer)
      if (ms > 0) timer = window.setTimeout(run, ms)
    }
    async function run() {
      if (dead || running || document.hidden) return
      running = true
      set((p) => ({ ...(p.key === key ? p : { key }), loading: true }))
      try {
        const data = await loader.current()
        if (dead) return
        fails = 0
        set({ key, data, loading: false })
        schedule(everyMs)
      } catch (error) {
        if (dead) return
        fails++
        set((p) => ({ key, data: p.key === key ? p.data : undefined, error, loading: false }))
        if (fails <= 6 || everyMs) schedule(Math.min(60_000, 1000 * 2 ** fails))
      } finally {
        running = false
      }
    }
    const onVisible = () => !document.hidden && run()
    document.addEventListener('visibilitychange', onVisible)
    run()
    return () => {
      dead = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [key, nonce, everyMs])

  const mine = s.key === key
  return {
    data: mine ? s.data : undefined,
    error: mine ? s.error : undefined,
    loading: key !== null && (!mine || s.loading),
    failed: mine && s.error !== undefined && s.data === undefined,
    stale: mine && s.error !== undefined && s.data !== undefined,
    refresh: useCallback(() => setNonce((n) => n + 1), []),
  }
}

export type ContractStatus = 'absent' | 'unconfirmed' | 'invalid' | 'checking' | 'unreachable' | Probe

export interface ContractInfo {
  status: ContractStatus
  /** Set only when reads and writes are allowed. */
  live: `0x${string}` | null
  /** The configured address, shown even while it cannot be used. */
  configured: `0x${string}` | null
  retry: () => void
}

const entry = resolveContract(CONTRACT)

/** Called once, at the top of the app. */
export function useContractProbe(): ContractInfo {
  const address = entry.kind === 'stated' ? entry.address : null
  const probe = useResource(address, () => probeContract(address!))
  let status: ContractStatus
  if (entry.kind === 'absent' || entry.kind === 'unconfirmed') status = entry.kind
  else if (entry.kind === 'invalid') status = 'invalid'
  else status = probe.data ?? (probe.failed ? 'unreachable' : 'checking')
  return { status, live: status === 'live' ? address : null, configured: address, retry: probe.refresh }
}

export const blockedLabel = (s: ContractStatus): string =>
  s === 'absent' || s === 'unconfirmed' ? 'Contract not live yet' : s === 'checking' ? 'Checking contract' : s === 'unreachable' ? 'Network unavailable' : 'Contract unavailable'

export const useFee = (xlock: `0x${string}` | null) => useResource(xlock && `fee:${xlock}`, () => readFee(xlock!), 60_000)

export function useNow(active = true) {
  const [now, set] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => set(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(t)
  }, [active])
  return now
}
