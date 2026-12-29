/* The only file that knows about the network. */
export const NETWORK = {
  chainId: 196,
  chainIdHex: '0xc4',
  name: 'X Layer',
  currency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
  rpcUrls: ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'],
  /** Used for address links only, made in registry.ts. */
  explorer: { name: 'OKLink', url: 'https://www.oklink.com/x-layer', addressPath: '/address/' },
  /** Its code is checked over RPC before every first use; direct reads are the fallback. */
  multicall3: '0xcA11bde05977b3631167028862bE2a173976CA11',
} as const
