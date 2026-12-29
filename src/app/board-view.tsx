import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { askAgain, BOARD_LIMIT, lastBoard, loadBoard, loadTokens, type Board } from '../chain/board'
import { readTokens, type LockRecordData, type TokenMeta } from '../chain/reads'
import { formatAmount, formatDateTime, formatUtc, shortAddress } from '../lib/format'
import { formatQuery, parseQuery, type ListQuery } from '../lib/list'
import { Note, StatusMark } from '../ui/common'
import { useResource, type ContractInfo } from '../ui/hooks'
import { SearchIcon } from '../ui/icons'
import { Unavailable } from '../ui/locker'
import { Link, navigate } from './route'

/* What Dashboard, Explore and Tokens share: the locks in memory, their tokens, and how both are shown. */

export const PAGE_SIZE = 20
export const count = new Intl.NumberFormat('en-US')

/** The lists and totals. What was read before is shown at once while it is read again. */
export function useBoard(xlock: `0x${string}` | null) {
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const r = useResource(xlock && `board:${xlock}`, () => loadBoard(xlock!, (done, of) => setProgress([done, of])), 60_000)
  const data = r.data ?? (xlock ? lastBoard() : null) ?? undefined
  return {
    data,
    progress,
    loading: r.loading,
    failed: r.failed && !data,
    stale: r.stale || (r.failed && !!data),
    refresh: () => {
      askAgain()
      r.refresh()
    },
  }
}
export type BoardState = ReturnType<typeof useBoard>

/** Symbols and decimals: first those on screen, then all, because the search looks at every name. */
export function useTokens(all: readonly `0x${string}`[], shown: readonly `0x${string}`[]) {
  const many = all.length > PAGE_SIZE
  const every = useResource(all.length ? `tokens:${all.length}:${all[0]}:${all.at(-1)}` : null, () => loadTokens(all))
  const now = useResource(many && !every.data && shown.length ? `shown:${shown.join()}` : null, () => readTokens(shown))
  return { names: every.data ?? now.data, complete: !!every.data, failed: every.failed, refresh: every.refresh }
}

/** Waiting, failed, empty or out of date, said the same way on every page. */
export function BoardFrame({ contract, board, what, silent, children }: { contract: ContractInfo; board: BoardState; what: string; /** the progress is said elsewhere on the page */ silent?: boolean; children: (data: Board) => ComponentChildren }) {
  if (!contract.live && contract.status !== 'checking') return <Unavailable contract={contract} what={`Once the contract can be read, ${what} are listed here.`} />
  const again = (
    <button type="button" class="link-btn" onClick={board.refresh}>
      Try again
    </button>
  )
  if (board.failed) return <Note tone="error">The locks could not be read from X Layer. {again}</Note>
  if (!board.data)
    return (
      <div class="waiting">
        <div class="record record-loading" aria-label={`Loading ${what}`} />
        {!silent && board.progress && board.progress[1] > 250 && (
          <p class="muted" role="status">
            Read {count.format(board.progress[0])} of {count.format(board.progress[1])} locks.
          </p>
        )}
      </div>
    )
  if (!board.data.locks.length)
    return (
      <div class="empty">
        <h3>No locks yet</h3>
        <p>The first public lock will be listed here.</p>
        <Link class="btn btn-solid" to="app/create">
          Create a lock
        </Link>
      </div>
    )
  return (
    <>
      {board.stale && <Note>Showing the last data received. The network did not answer. {again}</Note>}
      {children(board.data)}
    </>
  )
}

export const TokensFailed = ({ refresh }: { refresh: () => void }) => (
  <Note tone="error">
    The amounts could not be read from the token contracts.{' '}
    <button type="button" class="link-btn" onClick={refresh}>
      Try again
    </button>
  </Note>
)

export const amountText = (amount: bigint, address: string, token: TokenMeta | undefined) =>
  !token ? shortAddress(address) : token.decimals === null ? `${amount} base units of ${token.symbol}` : `${formatAmount(amount, token.decimals, 4)} ${token.symbol}`

/** A lock in a list. Leads to its proof page. */
export function LockItem({ lock, token, owner }: { lock: LockRecordData; token: TokenMeta | undefined; owner?: boolean }) {
  return (
    <li>
      <a href={`proof/${lock.id}`} data-lock={lock.id.toString()}>
        <span class="latest-id num">#{lock.id.toString()}</span>
        <span class="latest-what">
          <span class="num">{amountText(lock.amount, lock.token, token)}</span>
          {lock.label && <span class="latest-label">{lock.label}</span>}
        </span>
        {owner && (
          <span class="latest-owner">
            <span class="latest-by">Owner </span>
            <span class="mono" title={lock.owner}>
              {shortAddress(lock.owner)}
            </span>
          </span>
        )}
        <StatusMark status={lock.status} />
        <span class="latest-when">
          <span class="sr">Unlock time </span>
          <span title={formatUtc(lock.unlockTime)}>{formatDateTime(lock.unlockTime)}</span>
        </span>
      </a>
    </li>
  )
}

/** Search, filter and page live in the address, so a list can be linked to and Back works. Typing writes it once it rests. */
export function useListQuery(path: string, search: string) {
  const [query, setQuery] = useState(() => parseQuery(search))
  const wrote = useRef(search)
  const timer = useRef(0)
  const waiting = useRef<(() => void) | null>(null)
  /** Writes what was typed last without waiting, before a click leads away from the page. */
  const settle = () => waiting.current?.()
  const drop = () => {
    clearTimeout(timer.current)
    waiting.current = null
  }
  useEffect(() => {
    if (search === wrote.current) return
    drop()
    wrote.current = search
    setQuery(parseQuery(search))
  }, [search])
  useEffect(() => drop, [])
  const change = (patch: Partial<ListQuery>) => {
    const next = { ...query, page: 1, ...patch }
    setQuery(next)
    drop()
    const write = () => {
      drop()
      wrote.current = formatQuery(next)
      navigate(path + wrote.current, !('page' in patch))
    }
    if ('q' in patch) {
      waiting.current = write
      timer.current = window.setTimeout(write, 300)
    } else write()
  }
  return { query, change, settle }
}

export function ListSearch({ label, hint, value, onInput, onLeave }: { label: string; hint: string; value: string; onInput: (q: string) => void; onLeave: () => void }) {
  return (
    <div class="list-search">
      <label for="list-q">{label}</label>
      <div>
        <SearchIcon />
        <input id="list-q" type="search" value={value} maxLength={80} placeholder={hint} onInput={(e) => onInput(e.currentTarget.value)} onBlur={onLeave} autocomplete="off" autocapitalize="off" spellcheck={false} enterkeyhint="search" />
      </div>
    </div>
  )
}

interface Shown {
  page: number
  pages: number
  from: number
  to: number
}
/** Above a list: what is shown of how much, and when it was read. After turning a page the focus comes here. */
export function ListHead({ shown, of, one, many, board, data }: { shown: Shown; of: number; one: string; many: string; board: BoardState; data: Board }) {
  const line = useRef<HTMLParagraphElement>(null)
  const before = useRef(shown.page)
  useEffect(() => {
    if (before.current === shown.page) return
    before.current = shown.page
    if (!document.activeElement?.closest('.pages') && document.activeElement !== document.body) return
    line.current?.focus({ preventScroll: true })
    line.current?.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [shown.page])
  return (
    <div class="list-head">
      <p ref={line} tabIndex={-1} role="status">
        {of ? `${count.format(shown.from)} to ${count.format(shown.to)} of ${count.format(of)} ${of === 1 ? one : many}` : `No ${many} found`}
        {data.total > data.locks.length && `, from the newest ${count.format(BOARD_LIMIT)} of ${count.format(data.total)} locks`}
      </p>
      <p class="muted">Read at {new Date(data.readAt).toLocaleTimeString('en-GB')}</p>
      <button type="button" class="link-btn" onClick={board.refresh} disabled={board.loading}>
        {board.loading ? 'Reading' : 'Refresh'}
      </button>
    </div>
  )
}

export function Pages({ shown, onPage }: { shown: Shown; onPage: (page: number) => void }) {
  if (shown.pages < 2) return null
  return (
    <nav class="pages" aria-label="Pages">
      <button type="button" class="btn" disabled={shown.page === 1} onClick={() => onPage(shown.page - 1)}>
        Previous
      </button>
      <p>
        Page {count.format(shown.page)} of {count.format(shown.pages)}
      </p>
      <button type="button" class="btn" disabled={shown.page === shown.pages} onClick={() => onPage(shown.page + 1)}>
        Next
      </button>
    </nav>
  )
}
