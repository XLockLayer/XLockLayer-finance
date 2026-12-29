import { useEffect, useState } from 'preact/hooks'
import { connect, disconnect, switchToXLayer } from '../chain/wallet'
import { NETWORK } from '../config/network'
import { notFound, storedLogo } from '../config/wallets'
import { shortAddress } from '../lib/format'
import { Address, Dialog, Note } from './common'
import { useWallet } from './hooks'
import { ExternalIcon } from './icons'

/** One dialog, opened from anywhere. The user picks the wallet. A page load only picks up a connection the wallet still grants. */
let opener: (() => void) | null = null
export const openWalletDialog = () => opener?.()

export function WalletButton() {
  const w = useWallet()
  const [open, setOpen] = useState(false)
  opener = () => setOpen(true)
  // Switching can be asked for anywhere on the page; what went wrong is always shown here.
  useEffect(() => {
    if (w.error) setOpen(true)
  }, [w.error])
  const label = w.status === 'connected' ? shortAddress(w.account!) : w.status === 'connecting' ? 'Connecting' : 'Connect wallet'
  return (
    <>
      <button type="button" class={`btn wallet-btn${w.wrongChain ? ' is-wrong' : ''}`} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span class="wallet-dot" aria-hidden="true" />
        <span class="wallet-long">{w.wrongChain ? 'Wrong network' : label}</span>
        <span class="wallet-short">{w.wrongChain ? 'Network' : w.status === 'connected' ? '…' + label.slice(-4) : 'Connect'}</span>
      </button>
      {open && <WalletDialog onClose={() => setOpen(false)} />}
    </>
  )
}

/** Wallet pictures are only ever plain images, so nothing inside one can run. */
function WalletLogo({ src }: { src?: string }) {
  const [broken, setBroken] = useState(false)
  return src && !broken ? <img src={src} alt="" width="32" height="32" onError={() => setBroken(true)} /> : <span class="wallet-blank" aria-hidden="true" />
}

function WalletDialog({ onClose }: { onClose: () => void }) {
  const w = useWallet()
  if (w.status === 'connected')
    return (
      <Dialog title="Wallet" onClose={onClose}>
        <p class="muted">{w.wallet!.name}</p>
        <p>
          <Address value={w.account!} full what="wallet address" />
        </p>
        {w.wrongChain ? (
          <>
            <Note tone="error">
              Your wallet is on chain {w.chainId}. XLock runs on {NETWORK.name} (chain {NETWORK.chainId}).
            </Note>
            <button type="button" class="btn btn-solid btn-block" disabled={w.switching} onClick={switchToXLayer}>
              {w.switching ? 'Check your wallet' : `Switch to ${NETWORK.name}`}
            </button>
          </>
        ) : (
          <p class="muted">
            Connected on {NETWORK.name}, chain {NETWORK.chainId}.
          </p>
        )}
        {w.error && <Note tone="error">{w.error}</Note>}
        <button
          type="button"
          class="btn btn-block"
          onClick={() => {
            disconnect()
            onClose()
          }}
        >
          Disconnect
        </button>
      </Dialog>
    )
  const missing = notFound(w.wallets)
  return (
    <Dialog title="Connect a wallet" onClose={onClose}>
      {w.wallets.length ? (
        <ul class="wallet-list">
          {w.wallets.map((x) => (
            <li key={x.id}>
              <button type="button" class="wallet-choice" disabled={w.status === 'connecting'} onClick={() => connect(x)}>
                <WalletLogo src={x.icon ?? storedLogo(x)} />
                <span>{x.name}</span>
                <span class="muted">{w.status === 'connecting' && w.wallet?.id === x.id ? 'Check your wallet' : 'Connect'}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Note>No wallet was found in this browser. Install one below and reload, or open this page inside your wallet app.</Note>
      )}
      {w.error && <Note tone="error">{w.error}</Note>}
      {missing.length > 0 && (
        <section class="wallet-more">
          <h3>{w.wallets.length ? 'Other wallets' : 'Wallets'} that work on {NETWORK.name}</h3>
          <ul class="wallet-list">
            {missing.map((k) => (
              <li key={k.id}>
                <a class="wallet-choice" href={k.install} target="_blank" rel="noopener noreferrer" aria-label={`Install ${k.name}, opens its website`}>
                  <WalletLogo src={k.logo} />
                  <span>{k.name}</span>
                  <span class="muted">Install</span>
                  <ExternalIcon />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p class="muted small">Connecting shares your address with this page. It does not move funds.</p>
    </Dialog>
  )
}
