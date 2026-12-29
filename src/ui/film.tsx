import type { ComponentChildren } from 'preact'
import type { Chapter } from '../film/script'
import { DEAD_ADDRESS } from '../contract/constants'

/** A stretch of the page that owns a composition. The text holds still while the picture moves behind it. */
export const Scene = ({ name, label, id, children }: { name: Chapter; label?: string; id?: string; children?: ComponentChildren }) => (
  <section class={`scene scene-${name}`} data-chapter={name} id={id} aria-labelledby={label}>
    <div class="hold">{children}</div>
  </section>
)

/** Each line rises from behind an edge as its scene arrives, and goes back when the page scrolls back. */
export const Lines = ({ text }: { text: string[] }) => (
  <>
    {text.map((t, i) => (
      <span class="line" key={t} style={{ '--i': i }}>
        <span>{t} </span>
      </span>
    ))}
  </>
)

/** What each part of the assembly stands for: the lock ID and the fields of a lock record in the contract. */
const RECORD: [string, string][] = [
  ['Lock ID', 'Counted up from 0'],
  ['Owner', 'The only wallet that can withdraw'],
  ['Token', 'Its address, not its name'],
  ['Amount', 'What the contract actually received'],
  ['Label', 'Optional, and public'],
  ['Withdrawn', 'Yes or no'],
  ['Burned', 'Yes or no'],
  ['Unlock time', 'Moves later, never earlier'],
]

export function Film() {
  return (
    <>
      <Scene name="arrival" label="hero-title">
        <div class="wrap arrival">
          <h1 id="hero-title">
            Lock tokens until <span class="nowrap">the date</span> <span class="nowrap">you set.</span>
          </h1>
          <div class="arrival-row">
            <p class="lede">XLock is a contract on X Layer that holds <span class="nowrap">ERC-20</span> tokens. Nobody can withdraw them before your date, and after it only your wallet can.</p>
            <div class="hero-actions">
              <a class="btn btn-solid btn-lg" href="app/create">
                Lock tokens
              </a>
              <a class="btn btn-lg" href="app/lookup">
                Look up a lock
              </a>
            </div>
          </div>
        </div>
      </Scene>

      <Scene name="material" label="material-title" id="how">
        <div class="wrap material">
          <h2 id="material-title" class="display">
            <Lines text={['Nobody', 'withdraws', 'early.']} />
          </h2>
          <p class="lede">Not the wallet that made the lock. Not XLock. The contract has no function that lets its administrator move, pause or change a lock.</p>
        </div>
      </Scene>

      <Scene name="record" label="record-title">
        <div class="wrap record-scene">
          <h2 id="record-title" class="title">
            <Lines text={['Eight parts.', 'One public record.']} />
          </h2>
          <p class="lede">This is everything the contract keeps about a lock. Anyone can read it without connecting a wallet.</p>
          <dl class="parts">
            {RECORD.map(([name, note], i) => (
              <div key={name} data-part={i} class={[0, 1, 3, 5].includes(i) ? 'is-left' : ''}>
                <dt>{name}</dt>
                <dd>{note}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Scene>

      <Scene name="commit" label="commit-title">
        <div class="wrap commit">
          <h2 id="commit-title" class="sr">
            Token Locking
          </h2>
          <ol class="moves">
            <li>
              <h3 class="display">Approve.</h3>
              <p>You approve the exact amount. No tokens move yet.</p>
            </li>
            <li>
              <h3 class="display">Lock.</h3>
              <p>A second transaction moves them into the contract and pays one protocol fee in OKB.</p>
            </li>
            <li>
              <h3 class="display">Wait.</h3>
              <p>You can move the date later, never earlier. Once it passes, you withdraw to the same wallet.</p>
            </li>
          </ol>
        </div>
      </Scene>

      <Scene name="burn" label="burn-title">
        <div class="wrap burn">
          <h2 id="burn-title" class="display">
            <Lines text={['Or burn it,', 'for good.']} />
          </h2>
          <div class="burn-row">
            <p class="lede">The owner can burn a lock at any time before withdrawing it. The contract then sends the tokens to an address no one holds a key for. There is no way back.</p>
            <p class="burn-address">
              <span>Dead address</span>
              <span class="mono break">{DEAD_ADDRESS}</span>
            </p>
          </div>
        </div>
      </Scene>

      {/* The picture passes through the empty keyhole into the paper of the terms. */}
      <div class="scene scene-portal" data-chapter="portal" aria-hidden="true" />
    </>
  )
}
