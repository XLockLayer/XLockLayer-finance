/*
 * Wallets offered for installation when they are not found in the browser. A wallet is listed only if an official
 * source shows that it works with X Layer (chain ID 196), and only with its own install page.
 * Every wallet that announces itself is shown whether or not it is listed here.
 * Logos are unchanged official files; their origin is in public/wallets/SOURCES.txt.
 */
export interface KnownWallet {
  /** Reverse domain name the wallet announces (EIP-6963). */
  readonly id: string
  /** Names it may announce, lower case. Used only to avoid offering an installed wallet for installation. */
  readonly names: readonly string[]
  readonly name: string
  readonly logo: string
  readonly install: string
}

export const KNOWN_WALLETS: readonly KnownWallet[] = [
  { id: 'io.metamask', names: ['metamask'], name: 'MetaMask', logo: 'wallets/metamask.svg', install: 'https://metamask.com/download' },
  { id: 'com.okex.wallet', names: ['okx wallet'], name: 'OKX Wallet', logo: 'wallets/okx.png', install: 'https://chromewebstore.google.com/detail/okx-wallet/mcohilncbfahbmgdjkbpemcciiolgcge' },
  { id: 'io.rabby', names: ['rabby wallet', 'rabby'], name: 'Rabby Wallet', logo: 'wallets/rabby.png', install: 'https://rabby.io/' },
  { id: 'io.zerion.wallet', names: ['zerion', 'zerion wallet'], name: 'Zerion', logo: 'wallets/zerion.svg', install: 'https://zerion.io/download' },
]

interface Found {
  readonly id: string
  readonly name: string
}
const sameId = (k: KnownWallet, w: Found) => w.id === k.id || w.id.startsWith(k.id + '.')

/** The stored logo, for a listed wallet that announces itself without a picture. */
export const storedLogo = (w: Found) => KNOWN_WALLETS.find((k) => sameId(k, w))?.logo

/** Listed wallets that are not among the ones found. */
export const notFound = (found: readonly Found[]) => KNOWN_WALLETS.filter((k) => !found.some((w) => sameId(k, w) || k.names.includes(w.name.trim().toLowerCase())))
