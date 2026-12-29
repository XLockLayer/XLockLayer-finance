import { useEffect, useRef, useState } from 'preact/hooks'
import { readLocks, type LockRow } from '../chain/reads'
import { confirm, send, type TxOutcome, type TxPhase } from '../chain/tx'
import { switchToXLayer } from '../chain/wallet'
import { xlockAbi } from '../contract/abi'
import { DEAD_ADDRESS } from '../contract/constants'
import { explain } from '../contract/errors'
import { formatAmount, formatCountdown, formatDateTime, formatUtc } from '../lib/format'
import { checkUnlockTime, toLocalInput } from '../lib/validate'
import type { Certificate } from '../proof/certificate'
import { Plate } from '../proof/plate'
import { readCertificate } from '../proof/read'
import { Share } from '../proof/share'
import { Address, Dialog, Field, Note, Row, StatusMark } from './common'
import { useNow, useResource, useWallet } from './hooks'

export type Good = Extract<LockRow, { lock: unknown }>
type Action = 'extend' | 'withdraw' | 'burn'

export const amountOf = (r: Good, places?: number) =>
  r.token.decimals === null ? `${r.lock.amount.toString()} base units` : `${formatAmount(r.lock.amount, r.token.decimals, places)} ${r.token.symbol}`

/** A page of lock ids, newest first as given. */
export function LockList({ xlock, ids, from }: { xlock: `0x${string}`; ids: readonly bigint[]; from: string }) {
  const [count, setCount] = useState(10)
  const page = ids.slice(0, count)
  const rows = useResource(page.length ? `locks:${from}:${page.join(',')}` : null, () => readLocks(xlock, page), 60_000)
  const [kept, setKept] = useState<LockRow[]>([])
  useEffect(() => setKept([]), [from])
  useEffect(() => {
    if (rows.data) setKept(rows.data)
  }, [rows.data])
  const shown = rows.data ?? kept

  return (
    <div class="records">
      {rows.stale && <Note>Showing the last data received. The network did not answer; retrying.</Note>}
      {!shown.length && rows.failed && (
        <Note tone="error">
          — The locks could not be read.{' '}
          <button type="button" class="link-btn" onClick={rows.refresh}>
            Retry
          </button>
        </Note>
      )}
      {!shown.length && !rows.failed && <div class="record record-loading" aria-label="Loading locks" />}
      <ul>
        {shown.map((r) =>
          'error' in r ? (
            <li class="record" key={r.id.toString()}>
              <p>
                Lock #{r.id.toString()}: — could not be read.{' '}
                <button type="button" class="link-btn" onClick={rows.refresh}>
                  Retry
                </button>
              </p>
            </li>
          ) : (
            <Record key={r.id.toString()} row={r} xlock={xlock} onChanged={rows.refresh} />
          ),
        )}
      </ul>
      {ids.length > count && (
        <button type="button" class="btn more" onClick={() => setCount(count + 10)}>
          Show more ({ids.length - count} left)
        </button>
      )}
    </div>
  )
}

function Record({ row, xlock, onChanged }: { row: Good; xlock: `0x${string}`; onChanged: () => void }) {
  const { lock, token } = row
  const w = useWallet()
  const live = lock.status === 'LOCKED'
  const now = useNow(live)
  const left = Number(lock.unlockTime) - now
  const asked = useRef(0)
  // The clock only prompts a fresh read; the contract decides what is claimable.
  useEffect(() => {
    if (live && left <= 0 && now - asked.current > 8) {
      asked.current = now
      onChanged()
    }
  }, [live, left <= 0, now])
  const [action, setAction] = useState<Action | null>(null)
  const mine = w.status === 'connected' && w.account === lock.owner
  const open = lock.status === 'LOCKED' || lock.status === 'CLAIMABLE'

  if (lock.status === 'NOT_FOUND') return <li class="record">No lock with ID {lock.id.toString()}.</li>
  return (
    <li class="record" data-lock={lock.id.toString()}>
      <div class="record-head">
        <span class="record-id num">#{lock.id.toString()}</span>
        <StatusMark status={lock.status} />
        {mine && <span class="tag">Yours</span>}
        <a class="quiet record-proof" href={`proof/${lock.id}`} aria-label={`Certificate of lock ${lock.id}`}>
          Certificate
        </a>
      </div>
      <div class="record-main">
        <p class="record-amount num">{amountOf(row, 8)}</p>
        {lock.label && <p class="record-label">{lock.label}</p>}
      </div>
      <dl class="rows record-rows">
        <Row label="Token">
          {token.symbol} <Address value={lock.token} what="token address" />
        </Row>
        <Row label="Owner">
          <Address value={lock.owner} what="owner address" />
        </Row>
        <Row label="Unlock time">
          <span title={formatUtc(lock.unlockTime)}>{formatDateTime(lock.unlockTime)}</span>
        </Row>
        <Row label={live ? 'Time left' : 'State'}>
          {live ? (
            left > 0 ? (
              <span class="num">{formatCountdown(left)}</span>
            ) : (
              'Checking with the contract'
            )
          ) : lock.status === 'CLAIMABLE' ? (
            'Ready for the owner to withdraw'
          ) : lock.status === 'BURNED' ? (
            'Sent to the dead address'
          ) : (
            'Returned to the owner'
          )}
        </Row>
      </dl>
      {mine && open && (
        <div class="record-actions">
          {w.wrongChain ? (
            <button type="button" class="btn" onClick={switchToXLayer}>
              Switch to X Layer to act
            </button>
          ) : (
            <>
              {lock.status === 'CLAIMABLE' && (
                <button type="button" class="btn btn-solid" onClick={() => setAction('withdraw')}>
                  Withdraw
                </button>
              )}
              <button type="button" class="btn" onClick={() => setAction('extend')}>
                Extend
              </button>
              <button type="button" class="btn btn-quiet" onClick={() => setAction('burn')}>
                Burn
              </button>
            </>
          )}
        </div>
      )}
      {action && (
        <ActionDialog
          action={action}
          row={row}
          xlock={xlock}
          onClose={() => {
            setAction(null)
            onChanged()
          }}
        />
      )}
    </li>
  )
}

const TITLES: Record<Action, string> = { extend: 'Extend lock', withdraw: 'Withdraw tokens', burn: 'Burn locked tokens' }
const DONE: Record<Action, string> = { extend: 'The unlock time was moved.', withdraw: 'The tokens were withdrawn to your wallet.', burn: 'The tokens were sent to the dead address.' }

export function ActionDialog({ action, row, xlock, onClose }: { action: Action; row: Good; xlock: `0x${string}`; onClose: () => void }) {
  const { lock } = row
  const w = useWallet()
  const start = useRef({ account: w.account!, epoch: w.epoch }).current
  const now = useNow()
  const [when, setWhen] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [phase, setPhase] = useState<TxPhase | null>(null)
  const [outcome, setOutcome] = useState<TxOutcome | null>(null)
  const [certificate, setCertificate] = useState<Certificate | null>(null)
  const busy = useRef(false)
  const check = checkUnlockTime(when, now, Number(lock.unlockTime))
  const ready = action === 'extend' ? check.ok : action === 'burn' ? agreed : true

  async function run() {
    if (busy.current || !ready) return
    busy.current = true
    setOutcome(null)
    try {
      // Check the current owner and status again before asking for a signature.
      const [fresh] = await readLocks(xlock, [lock.id])
      if (!fresh || 'error' in fresh) return setOutcome({ status: 'failed', failure: { kind: 'network', message: 'The lock could not be read. Try again.' } })
      const s = fresh.lock.status
      const allowed = fresh.lock.owner === start.account && (action === 'withdraw' ? s === 'CLAIMABLE' : s === 'LOCKED' || s === 'CLAIMABLE')
      if (!allowed) return setOutcome({ status: 'failed', failure: { kind: 'revert', message: 'The contract no longer allows this for your wallet. Close and look at the lock again.' } })
      const call =
        action === 'extend'
          ? { functionName: 'extendLock', args: [lock.id, BigInt(check.ok ? check.value : 0)] }
          : { functionName: action === 'withdraw' ? 'unlock' : 'burn', args: [lock.id] }
      setOutcome(await send({ account: start.account, epoch: start.epoch, address: xlock, abi: xlockAbi as never, ...call, onPhase: setPhase }))
    } catch (e) {
      setOutcome({ status: 'failed', failure: explain(e) })
    } finally {
      busy.current = false
      setPhase(null)
    }
  }

  const done = outcome?.status === 'success'
  // Shown only once the receipt has arrived and the contract itself reports the lock as burned.
  useEffect(() => {
    if (done && action === 'burn') void readCertificate(xlock, lock.id, (l) => l.burned).then(setCertificate)
  }, [done])
  return (
    <Dialog title={TITLES[action]} onClose={onClose} locked={phase !== null}>
      {/* The burn certificate repeats these particulars, so they make room for it. */}
      <dl class="rows" hidden={!!certificate}>
        <Row label="Lock ID">#{lock.id.toString()}</Row>
        <Row label="Token">
          {row.token.symbol} <Address value={lock.token} what="token address" />
        </Row>
        <Row label="Amount">
          <strong class="num">{amountOf(row)}</strong>
        </Row>
        <Row label={action === 'extend' ? 'Unlocks now' : 'Unlock time'}>{formatDateTime(lock.unlockTime)}</Row>
      </dl>
      {done ? (
        <>
          <Note tone="done">{DONE[action]}</Note>
          {certificate ? (
            <>
              <Plate certificate={certificate} brief heading="h3" />
              <Share certificate={certificate} brief />
            </>
          ) : (
            <a class="btn btn-block" href={`proof/${lock.id}`}>
              Open certificate
            </a>
          )}
          <button type="button" class="btn btn-solid btn-block" onClick={onClose}>
            Close
          </button>
        </>
      ) : (
        <>
          {action === 'extend' && (
            <Field label="New unlock time" error={when && !check.ok ? check.error : undefined} hint={check.ok ? `${formatUtc(check.value)}. It cannot be moved earlier afterwards.` : 'Must be later than the current unlock time. No protocol fee.'}>
              {(ids) => <input {...ids} type="datetime-local" value={when} min={toLocalInput(Math.max(now, Number(lock.unlockTime)) + 300)} onInput={(e) => setWhen(e.currentTarget.value)} />}
            </Field>
          )}
          {action === 'withdraw' && <p class="muted">The contract returns the recorded amount to your wallet. A token that charges a transfer fee delivers less. No protocol fee; network gas applies.</p>}
          {action === 'burn' && (
            <>
              <div class="burn-warning">
                <p>
                  <strong>This cannot be undone.</strong>
                </p>
                <p>
                  The contract sends {amountOf(row)} from lock #{lock.id.toString()} to the address <span class="mono break">{DEAD_ADDRESS}</span>. No one holds a key for that address. The token's total supply only changes if the token itself treats that address that way, and a token that charges a transfer fee delivers less.
                </p>
              </div>
              <label class="check">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.currentTarget.checked)} disabled={phase !== null} />
                <span>I understand the tokens in lock #{lock.id.toString()} are gone for good.</span>
              </label>
            </>
          )}
          {outcome?.status === 'failed' && <Note tone={outcome.failure.kind === 'rejected' ? undefined : 'error'}>{outcome.failure.message}</Note>}
          {outcome?.status === 'reverted' && <Note tone="error">The transaction reverted, so the lock is unchanged. Gas was still paid.</Note>}
          {outcome?.status === 'unconfirmed' ? (
            <>
              <Note>
                Sent, but no receipt yet. Do not send it again. Hash <Address value={outcome.hash} what="transaction hash" link={false} />
              </Note>
              <button type="button" class="btn btn-solid btn-block" onClick={async () => setOutcome(await confirm(outcome.hash, xlock, true))}>
                Check again
              </button>
            </>
          ) : (
            <button type="button" class="btn btn-solid btn-block" disabled={!ready || phase !== null} onClick={run}>
              {phase === 'checking' ? 'Checking the transaction' : phase === 'wallet' ? 'Confirm in your wallet' : phase === 'submitted' ? 'Submitted. Waiting for the receipt' : action === 'burn' ? `Burn lock #${lock.id}` : action === 'extend' ? 'Extend lock' : 'Withdraw'}
            </button>
          )}
        </>
      )}
    </Dialog>
  )
}
