import { getAddress } from 'viem'
import { NETWORK } from '../config/network'
import { moveToXLayer, slowMessage, switchMessage } from './network-switch'

/** How long a wallet may stay silent before the user is told where to look. */
const SLOW_MS = 12_000
/** How long a page load waits for the wallet of last time to announce itself. */
const RETURN_MS = 1_000
/** Where the name (EIP-6963 rdns) of the last connected wallet is kept. Never an address. */
const LAST_WALLET = 'xlock.wallet'

export interface Eip1193 {
  request(args: { method: string; params?: unknown[] | object }): Promise<unknown>
  on?(event: string, fn: (...a: never[]) => void): void
  removeListener?(event: string, fn: (...a: never[]) => void): void
}
export interface FoundWallet {
  id: string
  name: string
  icon?: string
  provider: Eip1193
}

export interface WalletState {
  status: 'disconnected' | 'connecting' | 'connected'
  wallets: FoundWallet[]
  wallet: FoundWallet | null
  account: `0x${string}` | null
  chainId: number | null
  /** Changes whenever the account, chain or connection changes. Flows compare it to drop stale work. */
  epoch: number
  switching: boolean
  error: string
}

let state: WalletState = { status: 'disconnected', wallets: [], wallet: null, account: null, chainId: null, epoch: 0, switching: false, error: '' }
const listeners = new Set<() => void>()
const set = (patch: Partial<WalletState>) => {
  state = { ...state, ...patch }
  listeners.forEach((f) => f())
}
export const getWallet = () => state
export const subscribeWallet = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}

/** Storage may be blocked or full. Then the site works as before, without a memory. */
const lastWallet = {
  read: () => {
    try {
      return localStorage.getItem(LAST_WALLET)
    } catch {
      return null
    }
  },
  write: (id: string | null) => {
    try {
      if (id) localStorage.setItem(LAST_WALLET, id)
      else localStorage.removeItem(LAST_WALLET)
    } catch {}
  },
}

/** Discovery only: nothing here asks a wallet for accounts. */
export function discoverWallets() {
  const add = (w: FoundWallet) => {
    if (state.wallets.some((x) => x.provider === w.provider || x.id === w.id)) return
    set({ wallets: [...state.wallets.filter((x) => x.id !== 'injected'), w] })
  }
  window.addEventListener('eip6963:announceProvider', (e) => {
    const d = (e as CustomEvent).detail as { info: { rdns: string; name: string; icon?: string }; provider: Eip1193 }
    if (!d?.provider || !d.info) return
    const icon = d.info.icon?.startsWith('data:image/') ? d.info.icon : undefined
    add({ id: d.info.rdns, name: String(d.info.name).slice(0, 32), icon, provider: d.provider })
  })
  window.dispatchEvent(new Event('eip6963:requestProvider'))
  setTimeout(() => {
    const eth = (window as { ethereum?: Eip1193 }).ethereum
    if (eth && !state.wallets.length) set({ wallets: [{ id: 'injected', name: 'Browser wallet', provider: eth }] })
  }, 300)
}

let detach = () => {}
const bump = (patch: Partial<WalletState>) => set({ ...patch, epoch: state.epoch + 1 })

/** Counts connects and disconnects, so a silent return that is still waiting gives way to what the user did meanwhile. */
let turn = 0

/** The session is over, whoever ended it. The wallet is still remembered. */
function drop() {
  turn++
  detach()
  detach = () => {}
  bump({ status: 'disconnected', wallet: null, account: null, chainId: null, switching: false, error: '' })
}

/** The user disconnects here, so the next page load does not look for the wallet. */
export function disconnect() {
  lastWallet.write(null)
  drop()
}

/** Connected: keeps up with the wallet from here on. */
function begin(wallet: FoundWallet, account: string, chainId: number) {
  const onAccounts = (a: string[]) => (a[0] ? bump({ account: getAddress(a[0]) }) : drop())
  const onChain = (c: string) => bump({ chainId: Number(c), ...(Number(c) === NETWORK.chainId && { error: '' }) })
  const onGone = () => drop()
  wallet.provider.on?.('accountsChanged', onAccounts)
  wallet.provider.on?.('chainChanged', onChain)
  wallet.provider.on?.('disconnect', onGone)
  detach = () => {
    wallet.provider.removeListener?.('accountsChanged', onAccounts)
    wallet.provider.removeListener?.('chainChanged', onChain)
    wallet.provider.removeListener?.('disconnect', onGone)
  }
  bump({ status: 'connected', wallet, account: getAddress(account), chainId })
}

/** The wallet with this id, once it has announced itself, or null after a second. */
const found = (id: string) =>
  new Promise<FoundWallet | null>((done) => {
    const end = (w: FoundWallet | null) => {
      stop()
      clearTimeout(timer)
      done(w)
    }
    const look = () => {
      const w = state.wallets.find((x) => x.id === id)
      if (w) end(w)
    }
    const stop = subscribeWallet(look)
    const timer = setTimeout(() => end(null), RETURN_MS)
    look()
  })

/**
 * On a page load: picks up the connection the wallet still grants this site. Asks only what a wallet answers without
 * a window (eth_accounts, eth_chainId), and only the wallet used last time. Anything else than an account is silence.
 */
export async function restore() {
  const id = lastWallet.read()
  if (!id) return
  const mine = turn
  const wallet = await found(id)
  if (!wallet || turn !== mine) return
  try {
    const accounts = (await wallet.provider.request({ method: 'eth_accounts' })) as string[]
    if (!accounts?.[0] || turn !== mine) return
    const chain = Number(await wallet.provider.request({ method: 'eth_chainId' }))
    if (turn === mine) begin(wallet, accounts[0], chain)
  } catch {}
}

export async function connect(wallet: FoundWallet) {
  drop()
  set({ status: 'connecting', wallet, error: '' })
  try {
    const accounts = (await wallet.provider.request({ method: 'eth_requestAccounts' })) as string[]
    const chain = Number(await wallet.provider.request({ method: 'eth_chainId' }))
    if (state.wallet !== wallet) return
    if (!accounts?.[0]) throw new Error('no account')
    begin(wallet, accounts[0], chain)
    lastWallet.write(wallet.id)
  } catch (e) {
    if (state.wallet !== wallet) return
    const rejected = (e as { code?: number }).code === 4001
    bump({ status: 'disconnected', wallet: null, error: rejected ? 'Connection declined in your wallet.' : 'The wallet did not connect. Unlock it and try again.' })
  }
}

/** Only ever called from a button press. A failure always ends in a message, which opens the wallet dialog. */
export async function switchToXLayer() {
  const wallet = state.wallet
  if (!wallet || state.switching) return
  const current = () => state.wallet === wallet
  set({ error: '', switching: true })
  const slow = setTimeout(() => current() && state.switching && set({ error: slowMessage(wallet.name) }), SLOW_MS)
  const outcome = await moveToXLayer(wallet.provider)
  clearTimeout(slow)
  if (!current()) return
  set({ switching: false, error: switchMessage(outcome, wallet.name) })
  const chain = outcome.kind === 'done' ? NETWORK.chainId : outcome.kind === 'still-on' ? outcome.chainId : state.chainId
  if (chain && chain !== state.chainId) bump({ chainId: chain })
}
