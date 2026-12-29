import { createClient, defineChain, fallback, http } from 'viem'
import { NETWORK } from '../config/network'

export const xLayer = defineChain({
  id: NETWORK.chainId,
  name: NETWORK.name,
  nativeCurrency: NETWORK.currency,
  rpcUrls: { default: { http: [...NETWORK.rpcUrls] } },
  blockExplorers: { default: { name: NETWORK.explorer.name, url: NETWORK.explorer.url } },
})

/** Bare client: actions are imported one by one, so no event-log reader is ever bundled. */
export const rpc = createClient({
  chain: xLayer,
  transport: fallback(NETWORK.rpcUrls.map((u) => http(u, { timeout: 10_000, retryCount: 1 }))),
  pollingInterval: 2_000,
})
