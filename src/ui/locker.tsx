import { useEffect, useState } from 'preact/hooks'
import { readLockCount, readTokenIds, readUserIds } from '../chain/reads'
import { switchToXLayer } from '../chain/wallet'
import { checkAddress } from '../lib/validate'
import { Field, Note } from './common'
import { blockedLabel, useResource, useWallet, type ContractInfo } from './hooks'
import { LockList } from './records'
import { openWalletDialog } from './wallet'

export type Query = { by: 'lock' | 'wallet' | 'token'; value: string }

export function readQuery(): Query | null {
  const q = new URLSearchParams(location.search)
  for (const by of ['lock', 'wallet', 'token'] as const) {
    const value = q.get(by)
    if (value) return { by, value: value.slice(0, 80) }
  }
  return null
}

export function Unavailable({ contract, what }: { contract: ContractInfo; what: string }) {
  return (
    <div class="empty">
      <h3>{blockedLabel(contract.status)}</h3>
      <p>{what}</p>
      {contract.status === 'unreachable' && (
        <button type="button" class="btn" onClick={contract.retry}>
          Try again
        </button>
      )}
    </div>
  )
}

export function NeedWallet() {
  const w = useWallet()
  return (
    <div class="empty">
      <h3>{w.wrongChain ? 'Your wallet is on another network' : 'Connect your wallet'}</h3>
      <p>{w.wrongChain ? 'Switch to X Layer to list your locks.' : 'Your locks are listed by wallet address.'}</p>
      <button type="button" class="btn btn-solid" onClick={w.wrongChain ? switchToXLayer : openWalletDialog}>
        {w.wrongChain ? 'Switch to X Layer' : 'Connect wallet'}
      </button>
    </div>
  )
}

export const newestFirst = (ids: readonly bigint[]) => [...ids].reverse()

export function Mine({ contract, goLock }: { contract: ContractInfo; goLock: () => void }) {
  const w = useWallet()
  const account = w.status === 'connected' && !w.wrongChain ? w.account! : null
  const ids = useResource(contract.live && account ? `mine:${account}` : null, () => readUserIds(contract.live!, account!), 60_000)
  if (!contract.live) return <Unavailable contract={contract} what="Once the contract is live, the locks made by your connected wallet are listed here." />
  if (!account) return <NeedWallet />
  if (ids.failed)
    return (
      <Note tone="error">
        — Your locks could not be read.{' '}
        <button type="button" class="link-btn" onClick={ids.refresh}>
          Retry
        </button>
      </Note>
    )
  if (!ids.data) return <div class="record record-loading" aria-label="Loading your locks" />
  if (!ids.data.length)
    return (
      <div class="empty">
        <h3>No locks yet</h3>
        <p>This wallet has not locked anything with XLock.</p>
        <button type="button" class="btn" onClick={goLock}>
          Create a lock
        </button>
      </div>
    )
  return (
    <>
      {ids.stale && <Note>Showing the last data received. The network did not answer; retrying.</Note>}
      <LockList xlock={contract.live} ids={newestFirst(ids.data)} from={`mine:${account}`} />
    </>
  )
}

const BY = [
  { id: 'lock', label: 'Lock', placeholder: '0', hint: 'The number shown on a lock. The first lock is 0.' },
  { id: 'wallet', label: 'Wallet', placeholder: '0x', hint: 'Every lock made by this wallet address.' },
  { id: 'token', label: 'Token', placeholder: '0x', hint: 'Every lock of this token contract.' },
] as const

export function Lookup({ contract, query, onQuery }: { contract: ContractInfo; query: Query | null; onQuery: (q: Query | null) => void }) {
  const [by, setBy] = useState<Query['by']>(query?.by ?? 'lock')
  const [input, setInput] = useState(query?.value ?? '')
  const [error, setError] = useState('')
  useEffect(() => {
    if (query) {
      setBy(query.by)
      setInput(query.value)
    }
  }, [query?.by, query?.value])

  const parsed = query
    ? query.by === 'lock'
      ? /^\d{1,30}$/.test(query.value)
        ? { id: BigInt(query.value) }
        : null
      : (() => {
          const a = checkAddress(query.value)
          return a.ok ? { address: a.value } : null
        })()
    : null

  const found = useResource(
    contract.live && query && parsed ? `find:${query.by}:${query.value}` : null,
    async () => {
      const x = contract.live!
      if ('id' in parsed!) {
        const count = await readLockCount(x)
        return { ids: parsed!.id! < count ? [parsed!.id!] : [], count }
      }
      return { ids: newestFirst(await (query!.by === 'wallet' ? readUserIds : readTokenIds)(x, parsed!.address!)), count: null }
    },
    60_000,
  )

  const submit = (e: Event) => {
    e.preventDefault()
    const v = input.trim()
    if (by === 'lock') {
      if (!/^\d{1,30}$/.test(v)) return setError('Enter a lock ID, digits only.')
      onQuery({ by, value: v })
    } else {
      const a = checkAddress(v)
      if (!a.ok) return setError(a.error)
      onQuery({ by, value: a.value })
    }
    setError('')
  }

  const current = BY.find((b) => b.id === by)!
  return (
    <div class="lookup">
      <form onSubmit={submit} noValidate>
        <div class="segmented" role="radiogroup" aria-label="Search by">
          {BY.map((b) => (
            <label key={b.id} class={by === b.id ? 'is-on' : ''}>
              <input
                type="radio"
                name="by"
                checked={by === b.id}
                onChange={() => {
                  setBy(b.id)
                  setInput('')
                  setError('')
                  onQuery(null)
                }}
              />
              {b.label}
            </label>
          ))}
        </div>
        <Field label={by === 'lock' ? 'Lock ID' : by === 'wallet' ? 'Wallet address' : 'Token contract address'} error={error || undefined} hint={current.hint}>
          {(ids) => (
            <div class="search">
              <input {...ids} class={by === 'lock' ? 'num' : 'mono'} inputMode={by === 'lock' ? 'numeric' : 'text'} value={input} onInput={(e) => setInput(e.currentTarget.value)} placeholder={current.placeholder} autocomplete="off" spellcheck={false} autocapitalize="off" />
              <button type="submit" class="btn btn-solid" disabled={!contract.live}>
                {contract.live ? 'Look up' : blockedLabel(contract.status)}
              </button>
            </div>
          )}
        </Field>
      </form>
      {!contract.live ? (
        <Unavailable contract={contract} what="Once the contract is live, anyone can look up a lock here without connecting a wallet." />
      ) : !query ? (
        <div class="empty">
          <h3>Look up any lock</h3>
          <p>No wallet is needed. Results come straight from the contract.</p>
        </div>
      ) : !parsed ? (
        <Note tone="error">The value in the page address is not a valid {query.by === 'lock' ? 'lock ID' : 'address'}.</Note>
      ) : found.failed ? (
        <Note tone="error">
          — The contract could not be read.{' '}
          <button type="button" class="link-btn" onClick={found.refresh}>
            Retry
          </button>
        </Note>
      ) : !found.data ? (
        <div class="record record-loading" aria-label="Searching" />
      ) : !found.data.ids.length ? (
        <div class="empty">
          <h3>No locks found</h3>
          <p>
            {query.by === 'lock'
              ? found.data.count === 0n
                ? 'The contract holds no locks yet.'
                : `There is no lock ${query.value}. IDs run from 0 to ${found.data.count! - 1n}.`
              : `No lock is recorded for this ${query.by}.`}
          </p>
        </div>
      ) : (
        <LockList xlock={contract.live} ids={found.data.ids} from={`find:${query.by}:${query.value}`} />
      )}
    </div>
  )
}
