import { useEffect, useRef } from 'preact/hooks'
import { readLocks } from '../chain/reads'
import { NETWORK } from '../config/network'
import { explorerAddressUrl, SOURCIFY_URL } from '../config/registry'
import { formatCountdown } from '../lib/format'
import { Note, StatusMark } from '../ui/common'
import { SiteHeader, Socials } from '../ui/header'
import { useContractProbe, useNow, useResource } from '../ui/hooks'
import { CHECK_ID, CheckCard } from '../ui/onchain'
import { certify, parseId, type Certificate } from './certificate'
import { Blank, Plate } from './plate'
import { Share } from './share'

const Home = () => (
  <p class="cert-links">
    <a class="btn btn-solid" href="#locker">
      Look up a lock
    </a>
    <a class="btn" href="./">
      Go to XLock
    </a>
  </p>
)

function Live({ certificate: c, onDue }: { certificate: Certificate; onDue: () => void }) {
  const now = useNow(c.kind === 'lock')
  const left = c.unlockUnix - now
  const asked = useRef(0)
  // This clock only prompts another read. The contract decides when the state changes.
  useEffect(() => {
    if (c.kind === 'lock' && left <= 0 && now - asked.current > 8) {
      asked.current = now
      onDue()
    }
  }, [c.kind, left <= 0, now])
  const status = { lock: 'LOCKED', claimable: 'CLAIMABLE', burn: 'BURNED', completed: 'UNLOCKED' } as const
  return (
    <div class="proof-live">
      <StatusMark status={status[c.kind]} />
      <p class="proof-count num" role={c.kind === 'lock' ? 'timer' : undefined}>
        {c.kind === 'lock' ? (left > 0 ? formatCountdown(left) : 'Checking') : c.kind === 'claimable' ? 'Ready' : c.kind === 'burn' ? 'Gone for good' : 'Finished'}
      </p>
      <p class="muted">
        {c.kind === 'lock'
          ? left > 0
            ? `until the owner can withdraw. The time can be moved later, never earlier.`
            : 'The time has passed. Asking the contract.'
          : c.kind === 'claimable'
            ? 'The owner can withdraw the tokens. Until then they stay in the contract.'
            : c.kind === 'burn'
              ? 'The tokens were sent to an address no one holds a key for.'
              : 'The owner withdrew the tokens after the unlock time.'}
      </p>
    </div>
  )
}

export function ProofPage({ raw }: { raw: string }) {
  const contract = useContractProbe()
  const id = parseId(raw)
  const row = useResource(contract.live && id !== null ? `proof:${id}` : null, async () => (await readLocks(contract.live!, [id!]))[0]!, 30_000)
  const found = row.data && !('error' in row.data) ? certify(row.data, contract.live!) : null
  const unread = row.failed || (row.data && 'error' in row.data)

  let view
  if (id === null)
    view = (
      <Blank title="This is not a lock ID">
        <p>A certificate address ends in a lock ID: digits only, with no zero in front.</p>
        <Home />
      </Blank>
    )
  else if (contract.status === 'absent' || contract.status === 'unconfirmed')
    view = (
      <Blank title="Certificates are not available yet">
        <p>They are read from the XLock contract, which is not live yet. Until it is, no lock exists to show.</p>
        <Home />
      </Blank>
    )
  else if (contract.status === 'unreachable' || (unread && !found))
    view = (
      <Blank title={`Lock ${id} could not be read`}>
        <p>{NETWORK.name} did not answer. This says nothing about the lock itself.</p>
        <p class="cert-links">
          <button type="button" class="btn btn-solid" onClick={contract.live ? row.refresh : contract.retry}>
            Try again
          </button>
        </p>
      </Blank>
    )
  else if (contract.status !== 'live' && contract.status !== 'checking')
    view = (
      <Blank title="The contract could not be confirmed">
        <p>The configured address does not answer as the XLock contract, so nothing is shown.</p>
        <Home />
      </Blank>
    )
  else if (!row.data)
    view = (
      <Blank title={`Reading lock ${id}`} busy>
        <p>Asking the contract on {NETWORK.name}.</p>
      </Blank>
    )
  else if (!found)
    view = (
      <Blank title={`There is no lock ${id}`}>
        <p>The XLock contract has no lock with this ID. Check the number in the address.</p>
        <Home />
      </Blank>
    )
  else
    view = (
      <>
        <Plate certificate={found} key={found.kind} />
        <div class="proof-under">
          <div class="proof-now">
            <Live certificate={found} onDue={row.refresh} />
            {(found.tokenName || found.label) && (
              <dl class="proof-facts">
                {found.tokenName && (
                  <div>
                    <dt>Token name</dt>
                    <dd>{found.tokenName}</dd>
                  </div>
                )}
                {found.label && (
                  <div>
                    <dt>Label, written by the owner</dt>
                    <dd>{found.label}</dd>
                  </div>
                )}
              </dl>
            )}
          </div>
          <div class="proof-side">
            <div class="proof-share">
              <h2 class="proof-h">Share this certificate</h2>
              <Share certificate={found} />
            </div>
            <CheckCard
              rows={[
                { label: 'Lock contract', explorer: true, href: explorerAddressUrl(found.contract) },
                { label: 'Token', explorer: true, href: explorerAddressUrl(found.token) },
                { label: 'Lock owner', explorer: true, href: explorerAddressUrl(found.owner) },
                { label: 'Source code on Sourcify', note: 'exact match', href: SOURCIFY_URL },
              ]}
            >
              These figures are read from the {NETWORK.name} contract. Anyone can check them on the explorer.
            </CheckCard>
          </div>
        </div>
        {row.stale && <Note>Showing the last data received. The network did not answer; retrying.</Note>}
      </>
    )

  useEffect(() => {
    if (found) document.title = `${found.title}, lock ${found.id} · XLock`
  }, [found?.title, found?.id])
  // The card does not exist yet when the browser looks for the part named in the address.
  useEffect(() => {
    if (found && location.hash === '#' + CHECK_ID) document.getElementById(CHECK_ID)?.scrollIntoView()
  }, [!!found])

  return (
    <>
      <SiteHeader />
      <main class="proof wrap" id="top">
        {view}
      </main>
      <footer class="proof-foot wrap">
        <p class="disclaimer">Independent project, not affiliated with OKX or X Layer.</p>
        <a class="quiet" href="./#before">
          Read before you lock
        </a>
        <a class="quiet" href="./docs">
          Docs
        </a>
        <a class="quiet" href={found ? `./proof/${found.id}#${CHECK_ID}` : `./#${CHECK_ID}`}>
          Check on-chain
        </a>
        <Socials />
      </footer>
    </>
  )
}
