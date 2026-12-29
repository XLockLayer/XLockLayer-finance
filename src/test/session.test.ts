import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const A = '0x1111111111111111111111111111111111111111'
const B = '0x2222222222222222222222222222222222222222'
const SILENT = ['eth_accounts', 'eth_chainId']

/** A wallet that already knows the site (accounts) or does not (none). Records everything it is asked. */
function mock(accounts: string[], chain = 196) {
  const on: Record<string, ((a: never) => void)[]> = {}
  const asked: string[] = []
  return {
    asked,
    listeners: () => Object.values(on).flat().length,
    emit: (event: string, value?: unknown) => (on[event] ?? []).slice().forEach((f) => f(value as never)),
    provider: {
      async request({ method }: { method: string }): Promise<unknown> {
        asked.push(method)
        if (method === 'eth_accounts') return accounts
        if (method === 'eth_requestAccounts') return accounts.length ? accounts : [A]
        if (method === 'eth_chainId') return '0x' + chain.toString(16)
        throw new Error('not expected: ' + method)
      },
      on: (event: string, f: (a: never) => void) => void (on[event] ??= []).push(f),
      removeListener: (event: string, f: (a: never) => void) => void (on[event] = (on[event] ?? []).filter((x) => x !== f)),
    },
  }
}

let store: Record<string, string>
/** One page load: a fresh module, wallets that announce when asked or `late` ms after that. */
async function load(wallets: Record<string, ReturnType<typeof mock>>, late = 0) {
  vi.resetModules()
  const page = new EventTarget()
  vi.stubGlobal('window', page)
  const announce = () => {
    for (const [rdns, w] of Object.entries(wallets)) page.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { rdns, name: rdns }, provider: w.provider } }))
  }
  page.addEventListener('eip6963:requestProvider', () => void (late ? setTimeout(announce, late) : announce()))
  const m = await import('../chain/wallet')
  m.discoverWallets()
  const back = m.restore()
  return { ...m, done: async (ms = 1100) => (await vi.advanceTimersByTimeAsync(ms), back) }
}

// The first import reads the libraries from disk: not part of what a test measures.
beforeAll(() => import('../chain/wallet').then(() => undefined), 60_000)
beforeEach(() => {
  vi.useFakeTimers()
  store = {}
  vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v), removeItem: (k: string) => void delete store[k] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the wallet connection after a page load', () => {
  it('comes back when the wallet still grants it, without any request that opens a window', async () => {
    store['xlock.wallet'] = 'w.one'
    const one = mock([A]), two = mock([B])
    const s = await load({ 'w.two': two, 'w.one': one })
    await s.done()
    expect(s.getWallet()).toMatchObject({ status: 'connected', account: A, chainId: 196, error: '' })
    expect(s.getWallet().wallet?.id).toBe('w.one')
    expect(one.asked).toEqual(SILENT)
    expect(two.asked).toEqual([])
  })
  it('stays disconnected when the wallet no longer grants it', async () => {
    store['xlock.wallet'] = 'w.one'
    const one = mock([])
    const s = await load({ 'w.one': one })
    await s.done()
    expect(s.getWallet()).toMatchObject({ status: 'disconnected', account: null, error: '' })
    expect(one.asked).toEqual(['eth_accounts'])
  })
  it('asks no wallet anything when none was used before', async () => {
    const one = mock([A])
    const s = await load({ 'w.one': one })
    await s.done()
    expect(s.getWallet().status).toBe('disconnected')
    expect(one.asked).toEqual([])
  })
  it('waits for a wallet that announces late, about a second and no longer', async () => {
    store['xlock.wallet'] = 'w.one'
    const s = await load({ 'w.one': mock([A]) }, 800)
    expect(s.getWallet().status).toBe('disconnected')
    await s.done()
    expect(s.getWallet().status).toBe('connected')
    const slow = mock([A])
    const t = await load({ 'w.one': slow }, 1500)
    await t.done(2000)
    expect(t.getWallet().status).toBe('disconnected')
    expect(slow.asked).toEqual([])
  })
  it('keeps a wrong network as it is and asks for no switch', async () => {
    store['xlock.wallet'] = 'w.one'
    const one = mock([A], 1)
    const s = await load({ 'w.one': one })
    await s.done()
    expect(s.getWallet()).toMatchObject({ status: 'connected', chainId: 1 })
    expect(one.asked).toEqual(SILENT)
  })
  it('follows the wallet afterwards: account, network, disconnect', async () => {
    store['xlock.wallet'] = 'w.one'
    const one = mock([A])
    const s = await load({ 'w.one': one })
    await s.done()
    const { epoch } = s.getWallet()
    one.emit('accountsChanged', [B])
    expect(s.getWallet()).toMatchObject({ account: B, epoch: epoch + 1 })
    one.emit('chainChanged', '0x1')
    expect(s.getWallet()).toMatchObject({ chainId: 1, epoch: epoch + 2 })
    one.emit('disconnect')
    expect(s.getWallet()).toMatchObject({ status: 'disconnected', account: null })
    expect(one.listeners()).toBe(0)
    expect(store['xlock.wallet']).toBe('w.one')
  })
  it('is remembered on connect and forgotten on Disconnect, not when the wallet locks', async () => {
    const one = mock([A])
    const s = await load({ 'w.one': one })
    await s.done()
    await s.connect(s.getWallet().wallets[0]!)
    expect(store['xlock.wallet']).toBe('w.one')
    one.emit('accountsChanged', [])
    expect(s.getWallet().status).toBe('disconnected')
    expect(store['xlock.wallet']).toBe('w.one')
    await s.connect(s.getWallet().wallets[0]!)
    s.disconnect()
    expect(store['xlock.wallet']).toBeUndefined()
    const again = await load({ 'w.one': one })
    await again.done()
    expect(again.getWallet().status).toBe('disconnected')
  })
  it.each(['eth_accounts', 'eth_chainId'])('gives way to what the user does while it waits for %s', async (held) => {
    store['xlock.wallet'] = 'w.one'
    const one = mock([A]), two = mock([B])
    let answer = (_: unknown) => {}
    const ask = one.provider.request
    one.provider.request = (q) => (q.method === held ? new Promise((r) => (answer = r)) : ask(q))
    const s = await load({ 'w.one': one, 'w.two': two })
    await vi.advanceTimersByTimeAsync(10)
    await s.connect(s.getWallet().wallets[1]!)
    answer(held === 'eth_accounts' ? [A] : '0xc4')
    await s.done()
    expect(s.getWallet()).toMatchObject({ status: 'connected', account: B })
    expect(store['xlock.wallet']).toBe('w.two')
  })
  it('works without storage, and with a wallet that fails', async () => {
    const no = () => {
      throw new Error('blocked')
    }
    vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no })
    const s = await load({ 'w.one': mock([A]) })
    await s.done()
    await s.connect(s.getWallet().wallets[0]!)
    expect(s.getWallet().status).toBe('connected')
    s.disconnect()
    expect(s.getWallet().status).toBe('disconnected')
    vi.stubGlobal('localStorage', { getItem: () => 'w.one', setItem: no, removeItem: no })
    const bad = mock([A])
    bad.provider.request = no as never
    const t = await load({ 'w.one': bad })
    await t.done()
    expect(t.getWallet()).toMatchObject({ status: 'disconnected', error: '' })
  })
})
