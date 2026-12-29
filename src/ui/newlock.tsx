import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { readFee, readNativeBalance, readTokenForLock, TokenError, type TokenMeta } from '../chain/reads'
import { approvalNeedsReset, approveAbi, confirm, readAllowance, requireContext, send, type TxOutcome, type TxPhase } from '../chain/tx'
import { switchToXLayer } from '../chain/wallet'
import { xlockAbi } from '../contract/abi'
import { MAX_LABEL_BYTES } from '../contract/constants'
import { explain } from '../contract/errors'
import { formatAmount, formatDateTime, formatUtc } from '../lib/format'
import { checkAddress, checkAmount, checkLabel, checkUnlockTime, labelBytes, toLocalInput } from '../lib/validate'
import type { Certificate } from '../proof/certificate'
import { Plate } from '../proof/plate'
import { readCertificate } from '../proof/read'
import { Share } from '../proof/share'
import { Address, Dialog, Field, Note, Row } from './common'
import { blockedLabel, useFee, useNow, useResource, useWallet, type ContractInfo } from './hooks'
import { Mark } from './icons'
import { openWalletDialog } from './wallet'

const PRESETS = [
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: '180 days', days: 180 },
  { label: '1 year', days: 365 },
]

const needOkb = (fee: bigint) => `You need ${formatAmount(fee, 18)} OKB for the fee, plus network gas.`

interface Review {
  account: `0x${string}`
  epoch: number
  xlock: `0x${string}`
  token: TokenMeta
  decimals: number
  amount: bigint
  unlockTime: number
  label: string
  fee: bigint
  allowance: bigint
  needsReset: boolean
}

export function NewLock({ contract, onViewLock }: { contract: ContractInfo; onViewLock: (id: bigint) => void }) {
  const w = useWallet()
  const now = useNow()
  const [tokenInput, setToken] = useState('')
  const [amountInput, setAmount] = useState('')
  const [when, setWhen] = useState('')
  const [label, setLabel] = useState('')
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [review, setReview] = useState<Review | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [problem, setProblem] = useState('')
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }))

  const address = checkAddress(tokenInput)
  const account = w.status === 'connected' && !w.wrongChain ? w.account! : undefined
  const token = useResource(
    address.ok ? `token:${address.value}:${account ?? ''}:${contract.live ?? ''}` : null,
    async () => {
      try {
        return { ...(await readTokenForLock(address.ok ? address.value : '0x0', account, contract.live ?? undefined)), problem: '' }
      } catch (e) {
        if (e instanceof TokenError) return { meta: null, balance: null, allowance: null, problem: e.message }
        throw e
      }
    },
    60_000,
  )
  const fee = useFee(contract.live)
  // Read again whenever the account or the network changes.
  const okb = useResource(account && contract.live ? `okb:${account}:${w.epoch}` : null, () => readNativeBalance(account!), 60_000)
  const meta = token.data?.meta ?? null
  const decimals = meta?.decimals ?? null
  const amount = decimals === null ? null : checkAmount(amountInput, decimals)
  const unlock = checkUnlockTime(when, now)
  const labelCheck = checkLabel(label)
  const balance = token.data?.balance ?? null
  const over = amount?.ok && balance !== null && amount.value > balance

  const errors = {
    token: !touched.token && !tokenInput ? '' : !address.ok ? address.error : (token.data?.problem ?? (token.failed ? 'The token could not be read. Retrying.' : '')),
    amount: !touched.amount ? '' : !amountInput ? 'Enter an amount.' : amount && !amount.ok ? amount.error : over ? 'This is more than your balance.' : '',
    when: !touched.when ? '' : !unlock.ok ? unlock.error : '',
    label: !labelCheck.ok ? labelCheck.error : '',
  }

  // The same comparison as in openReview, shown as soon as the form is complete.
  const complete = address.ok && amount?.ok && unlock.ok && labelCheck.ok && !over
  const short = complete && fee.data !== undefined && okb.data !== undefined && okb.data < fee.data ? needOkb(fee.data) : ''
  // Once the balance or the form has changed, what a click said about it no longer counts.
  useEffect(() => setProblem((p) => (fee.data !== undefined && p === needOkb(fee.data) ? '' : p)), [okb.data, complete])

  async function openReview() {
    setTouched({ token: true, amount: true, when: true })
    setProblem('')
    if (!contract.live || !account || !address.ok || !meta || decimals === null || !amount?.ok || !unlock.ok || !labelCheck.ok || over) return
    setPreparing(true)
    const epoch = w.epoch
    try {
      await requireContext(account, epoch)
      const [fresh, current, native] = await Promise.all([readTokenForLock(address.value, account, contract.live), readFee(contract.live), readNativeBalance(account)])
      if (fresh.balance! < amount.value) return setProblem('Your token balance is now lower than the amount.')
      if (native < current) {
        okb.refresh()
        return setProblem(needOkb(current))
      }
      const needsReset = fresh.allowance! < amount.value && (await approvalNeedsReset(address.value, account, contract.live, amount.value))
      await requireContext(account, epoch)
      setReview({ account, epoch, xlock: contract.live, token: fresh.meta, decimals, amount: amount.value, unlockTime: unlock.value, label, fee: current, allowance: fresh.allowance!, needsReset })
    } catch (e) {
      setProblem((e as Error).constructor.name === 'Stop' ? (e as Error).message : explain(e).message)
    } finally {
      setPreparing(false)
    }
  }

  const action = !contract.live
    ? { text: blockedLabel(contract.status), run: undefined }
    : w.status !== 'connected'
      ? { text: 'Connect wallet', run: openWalletDialog }
      : w.wrongChain
        ? { text: 'Switch to X Layer', run: switchToXLayer }
        : { text: preparing ? 'Checking' : 'Review lock', run: preparing ? undefined : openReview }

  const symbol = meta?.symbol
  return (
    <form
      class="newlock"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        action.run?.()
      }}
    >
      <ol class="form-col numbered">
        <li>
          <Field
            label="Token contract address"
            error={errors.token || undefined}
            hint={meta ? `${meta.name || symbol} (${symbol}), ${decimals} decimals` : address.ok && token.loading ? 'Reading the token' : 'The ERC-20 token on X Layer you want to lock.'}
          >
            {(ids) => (
              <input {...ids} class="mono" value={tokenInput} onInput={(e) => setToken(e.currentTarget.value)} onBlur={() => tokenInput && touch('token')} placeholder="0x" autocomplete="off" spellcheck={false} autocapitalize="off" />
            )}
          </Field>
        </li>
        <li>
          <Field
            label="Amount"
            className="field-amount"
            error={errors.amount || undefined}
            hint={balance !== null && decimals !== null ? `Balance ${formatAmount(balance, decimals)} ${symbol}` : account ? 'Your balance appears once the token is read.' : 'Connect a wallet to see your balance.'}
            extra={
              balance !== null && decimals !== null && balance > 0n ? (
                <button type="button" class="link-btn" onClick={() => setAmount(formatAmount(balance, decimals).replace(/,/g, ''))}>
                  Use balance
                </button>
              ) : null
            }
          >
            {(ids) => <input {...ids} class="num" inputMode="decimal" value={amountInput} onInput={(e) => setAmount(e.currentTarget.value)} onBlur={() => amountInput && touch('amount')} placeholder="0.0" autocomplete="off" />}
          </Field>
        </li>
        <li>
          <Field label="Unlock date and time" error={errors.when || undefined} hint={unlock.ok ? `${formatUtc(unlock.value)}. You can move it later, never earlier.` : 'Your local time. Up to 36,500 days ahead.'}>
            {(ids) => <input {...ids} type="datetime-local" value={when} min={toLocalInput(now + 300)} onInput={(e) => setWhen(e.currentTarget.value)} onBlur={() => when && touch('when')} />}
          </Field>
          <div class="chips" role="group" aria-label="Set unlock time from now">
            {PRESETS.map((p) => (
              <button
                type="button"
                class="chip"
                key={p.days}
                onClick={() => {
                  setWhen(toLocalInput(Math.floor(Date.now() / 1000) + p.days * 86400))
                  touch('when')
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </li>
        <li>
          <Field label="Label (optional)" error={errors.label || undefined} hint={`Stored publicly on chain. ${labelBytes(label)} of ${MAX_LABEL_BYTES} bytes.`}>
            {(ids) => <input {...ids} value={label} onInput={(e) => setLabel(e.currentTarget.value)} placeholder="Team tokens" autocomplete="off" />}
          </Field>
        </li>
      </ol>

      <div class="slip" aria-label="Lock summary">
        <div class="plate">
          <Mark height={420} />
          <h2 class="slip-head">Summary</h2>
          <p class="slip-title">{label || 'New lock'}</p>
          <p class="slip-sub">{meta ? meta.name || symbol : 'No token chosen'}</p>
          <p class="slip-amount num">{amount?.ok ? formatAmount(amount.value, decimals!, 8) : <span class="faint">0</span>}</p>
          <p class="slip-sub">{symbol ?? 'Token'}</p>
          <dl class="rows">
          <Row label="Unlocks">{unlock.ok ? formatDateTime(unlock.value) : <span class="faint">Not set</span>}</Row>
          <Row label="Protocol fee">
            {!contract.live ? (
              <span class="faint">{contract.status === 'absent' || contract.status === 'unconfirmed' ? 'Set by the contract once live' : 'Unavailable'}</span>
            ) : fee.data !== undefined ? (
              <span class="num">
                {formatAmount(fee.data, 18)} OKB{fee.stale ? ' (last known)' : ''}
              </span>
            ) : fee.failed ? (
              <span>
                Unavailable.{' '}
                <button type="button" class="link-btn" onClick={fee.refresh}>
                  Retry
                </button>
              </span>
            ) : (
              <span class="skeleton" />
            )}
          </Row>
          <Row label="Network gas">Paid in OKB, shown by your wallet</Row>
          </dl>
        </div>
        <button type="submit" class="slip-key" disabled={!action.run}>
          {action.text}
        </button>
        {short && <Note tone="error">{short}</Note>}
        {problem && problem !== short && <Note tone="error">{problem}</Note>}
      </div>

      {review && (
        <ReviewDialog
          review={review}
          onUpdate={setReview}
          onClose={(created) => {
            setReview(null)
            token.refresh()
            okb.refresh()
            if (created !== undefined) {
              setAmount('')
              setWhen('')
              setLabel('')
              setTouched({})
              onViewLock(created)
            }
          }}
        />
      )}
    </form>
  )
}

type FlowState =
  | { at: 'idle'; notice?: string; error?: string }
  | { at: TxPhase; hash?: `0x${string}` }
  | { at: 'unconfirmed'; hash: `0x${string}`; kind: 'approve' | 'lock' }
  | { at: 'done'; hash: `0x${string}`; lockId?: bigint; certificate: Certificate | null }

const PHASE_TEXT: Record<TxPhase, string> = { checking: 'Checking the transaction', wallet: 'Confirm in your wallet', submitted: 'Submitted. Waiting for the receipt' }

function ReviewDialog({ review: r, onUpdate, onClose }: { review: Review; onUpdate: (r: Review) => void; onClose: (createdId?: bigint) => void }) {
  const [flow, setFlow] = useState<FlowState>({ at: 'idle' })
  const busy = useRef(false)
  const needsApproval = r.allowance < r.amount
  const steps = useMemo(() => {
    const s: ('reset' | 'approve' | 'lock')[] = []
    if (r.needsReset) s.push('reset')
    if (needsApproval || r.needsReset) s.push('approve')
    s.push('lock')
    return s
  }, []) // the plan is fixed when the dialog opens
  const step = r.needsReset && r.allowance > 0n ? 'reset' : needsApproval ? 'approve' : 'lock'
  const inFlight = flow.at === 'checking' || flow.at === 'wallet' || flow.at === 'submitted'
  const amountText = `${formatAmount(r.amount, r.decimals)} ${r.token.symbol}`
  const onPhase = (at: TxPhase, hash?: `0x${string}`) => setFlow({ at, hash })
  const fail = (o: TxOutcome, kind: 'approve' | 'lock') => {
    if (o.status === 'failed') setFlow(o.failure.kind === 'rejected' ? { at: 'idle', notice: o.failure.message } : { at: 'idle', error: o.failure.message })
    else if (o.status === 'reverted') setFlow({ at: 'idle', error: `The transaction was included but reverted, so nothing changed apart from gas. Hash ${o.hash}` })
    else if (o.status === 'unconfirmed') setFlow({ at: 'unconfirmed', hash: o.hash, kind })
  }

  async function approve(value: bigint) {
    const o = await send({ account: r.account, epoch: r.epoch, address: r.token.address, abi: approveAbi as never, functionName: 'approve', args: [r.xlock, value], onPhase })
    if (o.status !== 'success') return fail(o, 'approve')
    const allowance = await readAllowance(r.token.address, r.account, r.xlock)
    onUpdate({ ...r, allowance, needsReset: value === 0n ? false : r.needsReset })
    setFlow(
      value === 0n
        ? { at: 'idle', notice: 'Previous approval cleared. Now approve the amount.' }
        : allowance >= r.amount
          ? { at: 'idle', notice: 'Approval confirmed. You can lock now.' }
          : { at: 'idle', error: 'The approval confirmed, but the allowance is still too low. Approve again.' },
    )
  }

  async function lockNow() {
    onPhase('checking')
    let fee: bigint
    let allowance: bigint
    try {
      await requireContext(r.account, r.epoch)
      const [current, fresh] = await Promise.all([readFee(r.xlock), readTokenForLock(r.token.address, r.account, r.xlock)])
      fee = current
      allowance = fresh.allowance!
      if (current !== r.fee) {
        onUpdate({ ...r, fee: current })
        return setFlow({ at: 'idle', error: `The protocol fee changed from ${formatAmount(r.fee, 18)} to ${formatAmount(current, 18)} OKB. Check the new figure, then press again.` })
      }
      if (fresh.balance! < r.amount) return setFlow({ at: 'idle', error: 'Your token balance is now lower than the amount.' })
      if (r.unlockTime <= Date.now() / 1000 + 30) return setFlow({ at: 'idle', error: 'The unlock time is now too close. Close this window and choose a later time.' })
    } catch (e) {
      return setFlow({ at: 'idle', error: (e as Error).constructor.name === 'Stop' ? (e as Error).message : explain(e).message })
    }
    if (allowance < r.amount) {
      onUpdate({ ...r, allowance })
      return setFlow({ at: 'idle', error: 'The approval is no longer large enough. Approve again.' })
    }
    const o = await send({ account: r.account, epoch: r.epoch, address: r.xlock, abi: xlockAbi as never, functionName: 'lock', args: [r.token.address, r.amount, BigInt(r.unlockTime), r.label], value: fee, onPhase })
    if (o.status !== 'success') return fail(o, 'lock')
    await finish(o.hash, o.lockId)
  }

  /** The ID is the one in the receipt of this transaction. The certificate waits until the contract itself reports that lock as this wallet's. */
  async function finish(hash: `0x${string}`, lockId?: bigint) {
    const certificate = lockId === undefined ? null : await readCertificate(r.xlock, lockId, (l) => l.owner === r.account && l.token === r.token.address)
    setFlow({ at: 'done', hash, lockId, certificate })
  }

  const run = async () => {
    if (busy.current) return
    busy.current = true
    try {
      if (step === 'reset') await approve(0n)
      else if (step === 'approve') await approve(r.amount)
      else await lockNow()
    } catch (e) {
      setFlow({ at: 'idle', error: explain(e).message })
    } finally {
      busy.current = false
    }
  }

  async function recheck() {
    if (flow.at !== 'unconfirmed') return
    const { hash, kind } = flow
    const o = await confirm(hash, r.xlock, true)
    if (o.status === 'unconfirmed') return
    if (o.status !== 'success') return fail(o, kind)
    if (kind === 'lock') await finish(o.hash, o.lockId)
    else {
      onUpdate({ ...r, allowance: await readAllowance(r.token.address, r.account, r.xlock) })
      setFlow({ at: 'idle', notice: 'Approval confirmed.' })
    }
  }

  if (flow.at === 'done')
    return (
      <Dialog title="Lock created" onClose={() => onClose(flow.lockId)}>
        <Note tone="done">
          {flow.lockId !== undefined ? `Lock #${flow.lockId} now holds your ${r.token.symbol}.` : 'The transaction succeeded. Find the new lock under My locks.'}
        </Note>
        {flow.certificate && (
          <>
            <Plate certificate={flow.certificate} brief heading="h3" />
            <Share certificate={flow.certificate} brief />
          </>
        )}
        <dl class="rows">
          <Row label="Transaction hash">
            <Address value={flow.hash} what="transaction hash" link={false} />
          </Row>
        </dl>
        <button type="button" class="btn btn-solid btn-block" onClick={() => onClose(flow.lockId)}>
          {flow.lockId !== undefined ? 'View the lock' : 'Close'}
        </button>
      </Dialog>
    )

  const stepText = { reset: 'Clear old approval', approve: `Approve ${r.token.symbol}`, lock: 'Lock tokens' }
  const current = steps.indexOf(step)
  return (
    <Dialog title="Review lock" onClose={() => onClose()} locked={inFlight}>
      <dl class="rows">
        <Row label="Token">
          {r.token.name || r.token.symbol} <Address value={r.token.address} what="token address" />
        </Row>
        <Row label="Amount">
          <strong class="num">{amountText}</strong>
        </Row>
        <Row label="Unlocks">
          {formatDateTime(r.unlockTime)}
          <br />
          <span class="muted">{formatUtc(r.unlockTime)}</span>
        </Row>
        {r.label && <Row label="Label">{r.label}</Row>}
        <Row label="Protocol fee">
          <strong class="num">{formatAmount(r.fee, 18)} OKB</strong>
        </Row>
        <Row label="Network gas">Extra, set by your wallet</Row>
        <Row label="XLock contract">
          <Address value={r.xlock} what="XLock contract address" />
        </Row>
      </dl>
      <p class="muted small">
        The contract records what it actually receives. Only this wallet can withdraw, after the unlock time, or burn the tokens at any time before that. Check the token address: anyone can create a token with any name.
      </p>
      <ol class="steps">
        {steps.map((s, i) => (
          <li key={s} class={i < current ? 'is-done' : i === current ? 'is-current' : ''} aria-current={i === current ? 'step' : undefined}>
            {stepText[s]}
            {i < current && <span class="sr"> (done)</span>}
          </li>
        ))}
      </ol>
      {step === 'approve' && <p class="muted small">The approval is for exactly {amountText}. It is a separate transaction and moves no tokens.</p>}
      {step === 'reset' && <p class="muted small">This token does not allow changing an existing approval, so it is set to zero first.</p>}
      {flow.at === 'idle' && flow.notice && <Note>{flow.notice}</Note>}
      {flow.at === 'idle' && flow.error && <Note tone="error">{flow.error}</Note>}
      {flow.at === 'unconfirmed' ? (
        <>
          <Note>
            Sent, but no receipt yet. Do not send it again. Hash <Address value={flow.hash} what="transaction hash" link={false} />
          </Note>
          <button type="button" class="btn btn-solid btn-block" onClick={recheck}>
            Check again
          </button>
        </>
      ) : (
        <button type="button" class="btn btn-solid btn-block" onClick={run} disabled={inFlight}>
          {inFlight ? PHASE_TEXT[flow.at as TxPhase] : stepText[step]}
        </button>
      )}
      {flow.at === 'wallet' && (
        <button type="button" class="link-btn" onClick={() => onClose()}>
          Stop waiting. If you already confirmed in the wallet, check My locks before trying again.
        </button>
      )}
    </Dialog>
  )
}
