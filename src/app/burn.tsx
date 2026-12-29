import { useEffect, useState } from 'preact/hooks'
import { readLocks, readUserIds } from '../chain/reads'
import { DEAD_ADDRESS } from '../contract/constants'
import { formatDateTime } from '../lib/format'
import { Note, Row, StatusMark } from '../ui/common'
import { blockedLabel, useResource, useWallet, type ContractInfo } from '../ui/hooks'
import { Mark } from '../ui/icons'
import { NeedWallet, newestFirst, Unavailable } from '../ui/locker'
import { ActionDialog, amountOf, type Good } from '../ui/records'
import { Link } from './route'

const PAGE = 50

/**
 * The contract has one burn function, burn(lockId): it takes a lock that exists, not an amount from a wallet.
 * So this side chooses one of the wallet's locks and hands it to the same dialog that My Locks uses.
 */
export function Burn({ contract }: { contract: ContractInfo }) {
  const w = useWallet()
  const xlock = contract.live
  const account = w.status === 'connected' && !w.wrongChain ? w.account! : null
  const [show, setShow] = useState(PAGE)
  const found = useResource(
    xlock && account ? `burn:${account}:${show}` : null,
    async () => {
      const ids = newestFirst(await readUserIds(xlock!, account!))
      const rows = await readLocks(xlock!, ids.slice(0, show))
      return { left: ids.length - rows.length, unread: rows.filter((r) => 'error' in r).length, open: rows.filter((r): r is Good => 'lock' in r && (r.lock.status === 'LOCKED' || r.lock.status === 'CLAIMABLE')) }
    },
    60_000,
  )
  const [chosen, setChosen] = useState<bigint | null>(null)
  // The lock under way stays as it was chosen until its window closes, whatever a refresh brings.
  const [going, setGoing] = useState<Good | null>(null)
  useEffect(() => setChosen(null), [account])
  const row = found.data?.open.find((r) => r.id === chosen)

  const list = !xlock ? (
    <Unavailable contract={contract} what="Once the contract can be read, the locks you can burn are listed here." />
  ) : !account ? (
    <NeedWallet />
  ) : found.failed ? (
    <Note tone="error">
      Your locks could not be read.{' '}
      <button type="button" class="link-btn" onClick={found.refresh}>
        Try again
      </button>
    </Note>
  ) : !found.data ? (
    <div class="record record-loading" aria-label="Loading your locks" />
  ) : (
    <>
      {found.stale && <Note>Showing the last data received. The network did not answer; retrying.</Note>}
      {found.data.unread > 0 && (
        <Note tone="error">
          {found.data.unread} of your locks could not be read.{' '}
          <button type="button" class="link-btn" onClick={found.refresh}>
            Try again
          </button>
        </Note>
      )}
      {!found.data.open.length && !found.data.unread && (
        <div class="empty">
          <h3>No lock to burn</h3>
          <p>{found.data.left ? 'None of the locks read so far still holds tokens.' : 'This wallet has no lock that still holds tokens. Lock the tokens first, then burn that lock here.'}</p>
          <Link class="btn btn-solid" to="app/create">
            Lock tokens
          </Link>
        </div>
      )}
      {found.data.open.length > 0 && <div class="choices" role="radiogroup" aria-label="Your locks that still hold tokens">
        {found.data.open.map((r) => (
          <label key={r.id.toString()} class={chosen === r.id ? 'choice is-on' : 'choice'}>
            <input type="radio" name="burn-lock" checked={chosen === r.id} onChange={() => setChosen(r.id)} />
            <span class="choice-id num">#{r.id.toString()}</span>
            <span class="choice-what">
              <span class="num">{amountOf(r, 4)}</span>
              {r.lock.label && <span class="muted">{r.lock.label}</span>}
            </span>
            <StatusMark status={r.lock.status} />
          </label>
        ))}
      </div>}
      {found.data.left > 0 && (
        <button type="button" class="btn more" onClick={() => setShow(show + PAGE)}>
          Show older locks ({found.data.left} not read)
        </button>
      )}
    </>
  )

  return (
    <div class="newlock">
      <ol class="form-col numbered">
        <li>
          <h2 class="step-title">Know what this does</h2>
          <p class="step-text">
            The contract burns the tokens of a lock that already exists. It has no function that burns tokens straight from a wallet. Tokens you have not locked need three transactions: approve, lock (with the protocol fee), then burn.
          </p>
        </li>
        <li>
          <h2 class="step-title">Choose one of your locks</h2>
          <p class="step-text">Any lock of yours that still holds tokens, before or after its unlock time. The whole amount is burned, not a part of it.</p>
          {list}
        </li>
        <li>
          <h2 class="step-title">Review and confirm</h2>
          <p class="step-text">You see the lock once more and confirm that it cannot be undone. Then your wallet asks for one transaction.</p>
        </li>
      </ol>
      <div class="slip" aria-label="Burn summary">
        <div class="plate">
          <Mark height={420} />
          <h2 class="slip-head">Summary</h2>
          <p class="slip-title">{row ? `Lock #${row.id}` : 'No lock chosen'}</p>
          <p class="slip-sub">{row ? row.lock.label || row.token.name || row.token.symbol : 'Choose one of your locks'}</p>
          <p class="slip-amount num">{row ? amountOf(row, 8) : <span class="faint">0</span>}</p>
          <dl class="rows">
            <Row label="Unlock time">{row ? formatDateTime(row.lock.unlockTime) : <span class="faint">Not chosen</span>}</Row>
            <Row label="Sent to">
              <span class="mono break">{DEAD_ADDRESS}</span>
            </Row>
            <Row label="Protocol fee">None for a burn</Row>
            <Row label="Network gas">Paid in OKB, shown by your wallet</Row>
          </dl>
        </div>
        <button type="button" class="slip-key" disabled={!row || !account} onClick={() => row && setGoing(row)}>
          {!xlock ? blockedLabel(contract.status) : row ? `Review burn of lock #${row.id}` : 'Choose a lock first'}
        </button>
      </div>
      {going && xlock && (
        <ActionDialog
          action="burn"
          row={going}
          xlock={xlock}
          onClose={() => {
            setGoing(null)
            setChosen(null)
            found.refresh()
          }}
        />
      )}
    </div>
  )
}
