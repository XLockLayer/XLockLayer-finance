import type { ComponentChildren } from 'preact'
import { BOARD_LIMIT, uniqueTokens, type Board } from '../chain/board'
import { FIRST_PUBLIC_LOCK_ID } from '../config/site'
import type { ContractInfo } from '../ui/hooks'
import { FlameIcon, LockIcon, SearchIcon } from '../ui/icons'
import { BoardFrame, count, LockItem, TokensFailed, useBoard, useTokens, type BoardState } from './board-view'
import { Link } from './route'

const LATEST = 6

function Counts({ contract, board }: { contract: ContractInfo; board: BoardState }) {
  const { data } = board
  const value = (n: number | undefined) =>
    n !== undefined ? count.format(n) : contract.live && !board.failed ? <span class="skeleton" aria-label="Loading" /> : contract.status === 'checking' ? <span class="skeleton" aria-label="Loading" /> : '—'
  const cells: [string, string, number | undefined][] = [
    ['Total locks', 'Every lock made, burned and withdrawn ones included', data?.total],
    ['Active locks', 'Tokens still in the contract', data?.stats.active],
    ['Unlocking in 30 days', 'Locked now, with a date in that time', data?.stats.soon],
    ['Total burns', 'Locks burned by their owner', data?.stats.burns],
    ['Unique tokens', 'Different token contracts', data?.stats.tokens],
  ]
  return (
    <section class="counts" aria-label="Totals">
      <dl>
        {cells.map(([name, note, n]) => (
          <div key={name} data-count={name}>
            <dt>{name}</dt>
            <dd class="counts-value">{value(n)}</dd>
            <dd class="counts-note">{note}</dd>
          </div>
        ))}
      </dl>
      <div class="counts-foot">
        <p role="status">
          {data
            ? `Read from the contract at ${new Date(data.readAt).toLocaleTimeString('en-GB')}. Counted from lock #${FIRST_PUBLIC_LOCK_ID} on.`
            : board.failed
              ? 'Nothing to show yet.'
              : !contract.live
                ? contract.status === 'checking'
                  ? 'Checking the contract.'
                  : 'No totals without the contract.'
                : board.progress
                  ? `Read ${count.format(board.progress[0])} of ${count.format(board.progress[1])} locks.`
                  : 'Reading the contract.'}
          {data && data.total > data.locks.length && ` All figures but the total cover the newest ${count.format(BOARD_LIMIT)} locks.`}
        </p>
        {data && (
          <button type="button" class="link-btn" onClick={board.refresh} disabled={board.loading}>
            {board.loading ? 'Reading' : 'Refresh'}
          </button>
        )}
      </div>
    </section>
  )
}

const Act = ({ to, title, icon, children }: { to: string; title: string; icon: ComponentChildren; children: string }) => (
  <Link class="act" to={to}>
    {icon}
    <span class="act-title">{title}</span>
    <span class="act-text">{children}</span>
  </Link>
)

function Latest({ data }: { data: Board }) {
  const locks = data.locks.slice(0, LATEST)
  const tokens = useTokens(uniqueTokens(locks), [])
  return (
    <>
      {tokens.failed && <TokensFailed refresh={tokens.refresh} />}
      <ul class="latest">
        {locks.map((l) => (
          <LockItem key={l.id.toString()} lock={l} token={tokens.names?.get(l.token)} />
        ))}
      </ul>
    </>
  )
}

export function Dashboard({ contract }: { contract: ContractInfo }) {
  const board = useBoard(contract.live)
  return (
    <>
      <Counts contract={contract} board={board} />
      <section class="acts" aria-label="Start here">
        <Act to="app/create" title="Lock tokens" icon={<LockIcon />}>
          Hold an ERC-20 token in the contract until a date you set.
        </Act>
        <Act to="app/create?mode=burn" title="Burn tokens" icon={<FlameIcon />}>
          Burn the tokens in one of your locks. There is no way back.
        </Act>
        <Act to="app/lookup" title="Look up a lock" icon={<SearchIcon />}>
          By lock ID, wallet or token. No wallet is needed.
        </Act>
      </section>
      <section class="latest-part" aria-labelledby="latest-title">
        <div class="latest-top">
          <h2 id="latest-title">Latest locks</h2>
          {!!board.data?.locks.length && (
            <Link class="quiet" to="app/explore">
              See all locks
            </Link>
          )}
        </div>
        <BoardFrame contract={contract} board={board} what="the latest locks" silent>
          {(data) => <Latest data={data} />}
        </BoardFrame>
      </section>
    </>
  )
}
