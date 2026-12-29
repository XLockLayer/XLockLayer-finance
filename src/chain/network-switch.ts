import { NETWORK } from '../config/network'
import type { Eip1193 } from './wallet'

export type SwitchOutcome = { kind: 'done' | 'declined' | 'busy' | 'cannot-add' } | { kind: 'still-on'; chainId: number }

interface WalletError {
  code?: number
  message?: string
  data?: { originalError?: { code?: number } }
}
const codes = (e: unknown) => [(e as WalletError)?.code, (e as WalletError)?.data?.originalError?.code]
const declined = (e: unknown) => codes(e).includes(4001) || /user (rejected|denied|cancel)/i.test((e as WalletError)?.message ?? '')
const busy = (e: unknown) => codes(e).includes(-32002)

/**
 * Asks the wallet to move to X Layer, adding the network if the wallet does not have it. Wallets report an unknown
 * network in different ways, so any failure other than a refusal or an open request leads to one attempt to add it.
 * A wallet may also accept and then stay where it was: the chain is read back, and only X Layer counts as done.
 */
export async function moveToXLayer(p: Eip1193, pause = 250): Promise<SwitchOutcome> {
  try {
    await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: NETWORK.chainIdHex }] })
  } catch (e) {
    if (declined(e)) return { kind: 'declined' }
    if (busy(e)) return { kind: 'busy' }
    try {
      await p.request({
        method: 'wallet_addEthereumChain',
        params: [{ chainId: NETWORK.chainIdHex, chainName: NETWORK.name, nativeCurrency: NETWORK.currency, rpcUrls: [...NETWORK.rpcUrls], blockExplorerUrls: [NETWORK.explorer.url] }],
      })
    } catch (e) {
      return { kind: declined(e) ? 'declined' : busy(e) ? 'busy' : 'cannot-add' }
    }
  }
  let chainId = NaN
  for (let i = 0; i < 8; i++) {
    chainId = Number(await p.request({ method: 'eth_chainId' }).catch(() => NaN))
    if (chainId === NETWORK.chainId) return { kind: 'done' }
    await new Promise((r) => setTimeout(r, pause))
  }
  return { kind: 'still-on', chainId }
}

const on = `${NETWORK.name} (chain ${NETWORK.chainId})`

/** What to tell the user, or '' when it worked. */
export function switchMessage(o: SwitchOutcome, wallet: string): string {
  switch (o.kind) {
    case 'done':
      return ''
    case 'declined':
      return 'Network switch declined in your wallet.'
    case 'busy':
      return `${wallet} already has a request open. Open the wallet and answer it first.`
    case 'cannot-add':
      return `${wallet} could not add ${on}. It may not support this network. Add it in the wallet's settings, or disconnect and use another wallet.`
    case 'still-on':
      return `${wallet} did not switch${o.chainId ? ` and is still on chain ${o.chainId}` : ''}. It may not support ${on}. Select it in the wallet, or disconnect and use another wallet.`
  }
}

export const slowMessage = (wallet: string) => `${wallet} has not answered yet. Open the wallet and look for a request, or select ${on} there yourself.`
