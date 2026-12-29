import { describe, expect, it } from 'vitest'
import { moveToXLayer, slowMessage, switchMessage } from '../chain/network-switch'
import { KNOWN_WALLETS, notFound, storedLogo } from '../config/wallets'

type Answer = () => unknown
/** A wallet with scripted answers; records what it was asked. */
function wallet(chains: number[], onSwitch: Answer, onAdd: Answer = () => null) {
  const asked: string[] = []
  let i = 0
  return {
    asked,
    async request({ method }: { method: string }) {
      asked.push(method)
      if (method === 'wallet_switchEthereumChain') return onSwitch()
      if (method === 'wallet_addEthereumChain') return onAdd()
      return '0x' + chains[Math.min(i++, chains.length - 1)]!.toString(16)
    },
  }
}
const fail = (code: number, message = '') => () => {
  throw Object.assign(new Error(message), { code })
}
const ADD = 'wallet_addEthereumChain'

describe('moving a wallet to X Layer', () => {
  it('is done only when the wallet reports chain 196', async () => {
    const w = wallet([196], () => null)
    expect(await moveToXLayer(w, 0)).toEqual({ kind: 'done' })
    expect(w.asked).not.toContain(ADD)
  })
  it('waits for a wallet that reports the new chain a little later', async () => {
    expect(await moveToXLayer(wallet([1, 1, 196], () => null), 0)).toEqual({ kind: 'done' })
  })
  it('notices a wallet that accepts and stays where it was', async () => {
    const o = await moveToXLayer(wallet([8453], () => null), 0)
    expect(o).toEqual({ kind: 'still-on', chainId: 8453 })
    expect(switchMessage(o, 'Sample')).toContain('still on chain 8453')
  })
  it.each([4902, -32603, 4200, -32601])('adds the network after error %i', async (code) => {
    const w = wallet([196], fail(code))
    expect(await moveToXLayer(w, 0)).toEqual({ kind: 'done' })
    expect(w.asked).toContain(ADD)
  })
  it('says so when the wallet cannot add the network', async () => {
    const o = await moveToXLayer(wallet([1], fail(4902), fail(-32601, 'not supported')), 0)
    expect(o).toEqual({ kind: 'cannot-add' })
    expect(switchMessage(o, 'Sample')).toMatch(/Sample could not add X Layer \(chain 196\)/)
  })
  it('does not ask again after a refusal or while a request is open', async () => {
    for (const [code, kind] of [[4001, 'declined'], [-32002, 'busy']] as const) {
      const w = wallet([1], fail(code))
      expect(await moveToXLayer(w, 0)).toEqual({ kind })
      expect(w.asked).not.toContain(ADD)
      expect(await moveToXLayer(wallet([1], fail(4902), fail(code)), 0)).toEqual({ kind })
    }
  })
  it('has words for every failure and none for success', () => {
    expect(switchMessage({ kind: 'done' }, 'Sample')).toBe('')
    for (const o of [{ kind: 'declined' }, { kind: 'busy' }, { kind: 'cannot-add' }, { kind: 'still-on', chainId: NaN }] as const) expect(switchMessage(o, 'Sample')).toMatch(/wallet/)
    expect(switchMessage({ kind: 'still-on', chainId: NaN }, 'Sample')).not.toContain('NaN')
    expect(slowMessage('Sample')).toContain('chain 196')
  })
})

describe('listed wallets', () => {
  const names = (found: { id: string; name: string }[]) => notFound(found).map((k) => k.name)
  it('are the four confirmed for X Layer', () => expect(names([])).toEqual(['MetaMask', 'OKX Wallet', 'Rabby Wallet', 'Zerion']))
  it('are not offered once found, by id or by name', () => {
    expect(names([{ id: 'io.metamask', name: 'MetaMask' }, { id: 'other.id', name: 'OKX Wallet' }])).toEqual(['Rabby Wallet', 'Zerion'])
    expect(names([{ id: 'io.metamask.mobile', name: 'x' }])).not.toContain('MetaMask')
    expect(names([{ id: 'io.metamaskfake', name: 'x' }])).toContain('MetaMask')
  })
  it('lend their logo by id only', () => {
    expect(storedLogo({ id: 'io.rabby', name: 'x' })).toBe('wallets/rabby.png')
    expect(storedLogo({ id: 'other.id', name: 'MetaMask' })).toBeUndefined()
  })
  it('install from https pages, logos from this site', () => {
    for (const k of KNOWN_WALLETS) {
      expect(new URL(k.install).protocol).toBe('https:')
      expect(k.logo).toMatch(/^wallets\/[a-z]+\.(svg|png)$/)
    }
  })
})
