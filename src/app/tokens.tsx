import { type Board } from '../chain/board'
import { groupTokens, pageOf, searchTokens } from '../lib/list'
import { Address, Note } from '../ui/common'
import type { ContractInfo } from '../ui/hooks'
import { amountText, BoardFrame, count, ListHead, ListSearch, PAGE_SIZE, Pages, TokensFailed, useBoard, useListQuery, useTokens, type BoardState } from './board-view'
import { Link } from './route'

/** Every token of the public locks: how many locks, and how much of it the contract still holds for them. */
export function Tokens({ contract, search }: { contract: ContractInfo; search: string }) {
  const board = useBoard(contract.live)
  return (
    <BoardFrame contract={contract} board={board} what="all tokens">
      {(data) => <List board={board} data={data} search={search} />}
    </BoardFrame>
  )
}

function List({ board, data, search }: { board: BoardState; data: Board; search: string }) {
  const { query, change, settle } = useListQuery('app/tokens', search)
  const all = groupTokens(data.locks)
  const near = pageOf(all, query.page, PAGE_SIZE).items
  const tokens = useTokens(all.map((t) => t.token), near.map((t) => t.token))
  const found = searchTokens(all, tokens.names, query.q)
  const shown = pageOf(found, query.page, PAGE_SIZE)
  return (
    <>
      <div class="list-tools">
        <ListSearch label="Search the tokens" hint="Symbol, name or address" value={query.q} onInput={(q) => change({ q })} onLeave={settle} />
        <p class="muted">Anyone can create a token with any name. Compare the address.</p>
      </div>
      <ListHead shown={shown} of={found.length} one="token" many="tokens" board={board} data={data} />
      {tokens.failed && <TokensFailed refresh={tokens.refresh} />}
      {query.q.trim() && !tokens.complete && !tokens.failed && <Note>Reading the token names. More tokens may match.</Note>}
      {shown.items.length ? (
        <>
          <div class="token-names" aria-hidden="true">
            <span>Token</span>
            <span>Locks</span>
            <span>Amount locked</span>
          </div>
          <ul class="tokens">
            {shown.items.map((t) => {
              const meta = tokens.names?.get(t.token)
              return (
                <li key={t.token} data-token={t.token}>
                  <div class="token-what">
                    <h2>{meta ? meta.symbol : <span class="skeleton" aria-label="Loading the symbol" />}</h2>
                    {meta?.name && <p class="muted">{meta.name}</p>}
                    <Address value={t.token} what="token address" />
                  </div>
                  <p class="token-locks">
                    <span class="token-label">Locks</span>
                    <span class="token-number num">{count.format(t.locks)}</span>
                    <span class="muted">{count.format(t.active)} active</span>
                  </p>
                  <p class="token-held">
                    <span class="token-label">Amount locked</span>
                    <span class="token-number num">{meta ? amountText(t.held, t.token, meta) : <span class="skeleton" aria-label="Loading the amount" />}</span>
                    <Link class="quiet" to={`app/explore?q=${t.token}`}>
                      See its locks<span class="sr">: {meta?.symbol ?? t.token}</span>
                    </Link>
                  </p>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <div class="empty">
          <h3>No token matches</h3>
          <p>Try a symbol, a name, or the start of a token address.</p>
          <button type="button" class="btn btn-solid" onClick={() => change({ q: '' })}>
            Show all tokens
          </button>
        </div>
      )}
      <Pages shown={shown} onPage={(page) => change({ page })} />
    </>
  )
}
