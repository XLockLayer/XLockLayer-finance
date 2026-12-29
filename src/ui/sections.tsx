import { NETWORK } from '../config/network'
import { resolveContract } from '../config/register'
import { CONTRACT, explorerAddressUrl, SOURCIFY_URL } from '../config/registry'
import { MAX_FEE_WEI } from '../contract/constants'
import { formatAmount } from '../lib/format'
import { Scene } from './film'
import { Socials } from './header'
import { Mark } from './icons'
import { CHECK_ID, CheckCard, type CheckRow } from './onchain'

const contract = resolveContract(CONTRACT)
const ON_CHAIN: CheckRow[] = [
  ...(contract.kind === 'stated'
    ? [
        { label: `Contract on ${NETWORK.explorer.name}`, href: explorerAddressUrl(contract.address) },
        { label: 'Source code on Sourcify', note: 'exact match', href: SOURCIFY_URL },
      ]
    : []),
  { label: 'Look up a lock', href: 'app/explore' },
]

const State = ({ name, note, kind }: { name: string; note: string; kind: string }) => (
  <div class={`state state-${kind}`}>
    <p class="state-name">{name}</p>
    <p class="state-note">{note}</p>
  </div>
)
const Step = ({ by, className }: { by: string; className?: string }) => (
  <div class={`move ${className ?? ''}`}>
    <span>{by}</span>
  </div>
)

/** Everything a person should know before signing, set as a document rather than as a story. */
export function Terms() {
  return (
    <section class="terms" id="terms" aria-labelledby="terms-title">
      <div class="wrap">
        <h2 id="terms-title" class="title">
          What can happen to a lock
        </h2>
        <div class="lifecycle" role="img" aria-label="A lock starts as Locked. When the unlock time arrives it becomes Claimable, and the owner can withdraw it. The owner can burn a lock that is Locked or Claimable.">
          <State kind="locked" name="Locked" note="Until the date you set" />
          <Step by="time passes" />
          <State kind="claimable" name="Claimable" note="The owner may withdraw" />
          <Step by="withdraw" />
          <State kind="unlocked" name="Withdrawn" note="Back in the owner's wallet" />
          <Step by="or, at the owner's choice, burn" className="move-down" />
          <State kind="burned" name="Burned" note="Sent to the dead address" />
        </div>

        <div class="articles">
          <article>
            <h3>Token Locking</h3>
            <ul>
              <li>The contract records what it actually received and the time you chose.</li>
              <li>The unlock time can be up to 36,500 days ahead. It can be moved later, never earlier.</li>
              <li>Only the wallet that made a lock can withdraw it, and only after its unlock time. Nothing is sent back automatically.</li>
              <li>A lock cannot be transferred to another wallet.</li>
              <li>One protocol fee in OKB is charged for each new lock. Extending, withdrawing and burning carry none. OKB sent above the fee is returned in the same transaction.</li>
            </ul>
          </article>
          <article>
            <h3>Token Burning</h3>
            <ul>
              <li>Burning is something the owner does to a lock, from the moment it exists until it is withdrawn, including before the unlock time.</li>
              <li>It cannot be undone.</li>
              <li>Total supply falls only if the token itself treats a transfer to the dead address as destruction.</li>
              <li>To burn tokens you lock them first, so it takes three transactions: approve, lock (with the fee), burn.</li>
            </ul>
          </article>
          <article>
            <h3>Transparent</h3>
            <ul>
              <li>Every lock is a public record on X Layer. Anyone can read one by its ID, by wallet or by token, without connecting.</li>
              <li>
                The contract's administrator can change the lock fee, up to {formatAmount(MAX_FEE_WEI, 18)} OKB, and the address that receives it, and can hand over or give up that role.
              </li>
              <li>The contract has no function that lets the administrator move, pause or change a lock.</li>
            </ul>
          </article>
        </div>

        <div class="before" id="before">
          <h2 class="title">Before you lock</h2>
          <dl class="risks">
            <div>
              <dt>Burning is permanent</dt>
              <dd>No one can return tokens from the dead address.</dd>
            </div>
            <div>
              <dt>The contract decides</dt>
              <dd>Whether a lock can be withdrawn is set by the chain's time, not by this page or your clock.</dd>
            </div>
            <div>
              <dt>Tokens behave differently</dt>
              <dd>A token with a transfer fee is recorded at the amount received and may deliver less on the way out. Tokens whose balances shrink over time are not supported and a lock of them may be unable to pay out. Some tokens can block transfers.</dd>
            </div>
            <div>
              <dt>Names can be copied</dt>
              <dd>Anyone can create a token with any name. Compare the token address. A lock says nothing about the quality of a token or its team.</dd>
            </div>
            <div>
              <dt>Labels are public</dt>
              <dd>Anything typed as a label is stored on chain for good.</dd>
            </div>
            <div>
              <dt>No one can reverse a transaction</dt>
              <dd>XLock is a contract and this page. There is no support desk that can move funds.</dd>
            </div>
          </dl>
        </div>
        <CheckCard rows={ON_CHAIN} />
      </div>
    </section>
  )
}

export function Footer() {
  return (
    <footer class="footer">
      <Scene name="closing">
        <div class="wrap closing">
          <p class="tagline">LOCK · BURN · BUILD TRUST</p>
          <p class="wordmark">
            <b>XLock</b>.finance
          </p>
          <div class="closing-row">
            <Mark height={44} />
            <p class="disclaimer">Independent project, not affiliated with OKX or X Layer.</p>
            <a class="quiet" href="#before">
              Read before you lock
            </a>
            <a class="quiet" href="docs">
              Docs
            </a>
            <a class="quiet" href={'#' + CHECK_ID}>
              Check on-chain
            </a>
            <a class="quiet" href="#top">
              Back to the top
            </a>
            <Socials />
          </div>
        </div>
      </Scene>
    </footer>
  )
}
