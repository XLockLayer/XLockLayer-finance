import { uniqueTokens, type Board } from '../chain/board'
import { pageOf, searchLocks, type StatusFilter } from '../lib/list'
import { Note } from '../ui/common'
import type { ContractInfo } from '../ui/hooks'
import { BoardFrame, ListHead, ListSearch, LockItem, PAGE_SIZE, Pages, TokensFailed, useBoard, useListQuery, useTokens, type BoardState } from './board-view'

const FILTERS: [StatusFilter | '', string][] = [
  ['', 'All'],
  ['locked', 'Locked'],
  ['claimable', 'Claimable'],
  ['withdrawn', 'Withdrawn'],
  ['burned', 'Burned'],
]

/** Every public lock, newest first. */
export function Explore({ contract, search }: { contract: ContractInfo; search: string }) {
  const board = useBoard(contract.live)
  return (
    <BoardFrame contract={contract} board={board} what="all locks">
      {(data) => <List board={board} data={data} search={search} />}
    </BoardFrame>
  )
}

function List({ board, data, search }: { board: BoardState; data: Board; search: string }) {
  const { query, change, settle } = useListQuery('app/explore', search)
  const all = uniqueTokens(data.locks)
  // Without names yet, this is the page that will be on screen, so its tokens are read first.
  const near = pageOf(searchLocks(data.locks, undefined, query), query.page, PAGE_SIZE).items
  const tokens = useTokens(all, uniqueTokens(near))
  const found = searchLocks(data.locks, tokens.names, query)
  const shown = pageOf(found, query.page, PAGE_SIZE)
  return (
    <>
      <div class="list-tools">
        <ListSearch label="Search the locks" hint="Lock ID, token, wallet or label" value={query.q} onInput={(q) => change({ q })} onLeave={settle} />
        <div class="segmented" role="radiogroup" aria-label="Status">
          {FILTERS.map(([id, name]) => (
            <label key={id} class={query.status === id ? 'is-on' : ''}>
              <input type="radio" name="status" checked={query.status === id} onChange={() => change({ status: id })} />
              {name}
            </label>
          ))}
        </div>
      </div>
      <ListHead shown={shown} of={found.length} one="lock" many="locks" board={board} data={data} />
      {tokens.failed && <TokensFailed refresh={tokens.refresh} />}
      {query.q.trim() && !tokens.complete && !tokens.failed && <Note>Reading the token names. More locks may match.</Note>}
      {shown.items.length ? (
        <ul class="latest with-owner">
          {shown.items.map((l) => (
            <LockItem key={l.id.toString()} lock={l} token={tokens.names?.get(l.token)} owner />
          ))}
        </ul>
      ) : (
        <div class="empty">
          <h3>No lock matches</h3>
          <p>Try a lock ID, a token symbol, a label, or the start of a token or wallet address.</p>
          <button type="button" class="btn btn-solid" onClick={() => change({ status: '', q: '' })}>
            Show all locks
          </button>
        </div>
      )}
      <Pages shown={shown} onPage={(page) => change({ page })} />
    </>
  )
}
