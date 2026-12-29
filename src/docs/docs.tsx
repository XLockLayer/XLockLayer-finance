import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { NETWORK } from '../config/network'
import { explorerAddressUrl, SOURCIFY_URL } from '../config/registry'
import { DEAD_ADDRESS, MAX_FEE_WEI, MAX_LABEL_BYTES, MAX_LOCK_SECONDS, STATUSES, type LockStatus } from '../contract/constants'
import { formatAmount } from '../lib/format'
import { Address, CopyButton, Note, StatusMark } from '../ui/common'
import { SiteHeader, Socials } from '../ui/header'
import { CHECK_ID } from '../ui/onchain'
import { useContractProbe, useFee, type ContractInfo, type ContractStatus } from '../ui/hooks'
import './docs.css'

/*
 * Every statement here is backed by a line of contracts/src/XLock.sol, or, where it describes this website, by its source.
 */
const SECTIONS = [
  ['overview', 'Overview'],
  ['lock', 'Lock tokens'],
  ['unlock', 'Unlock'],
  ['extend', 'Extend a lock'],
  ['burn', 'Burn tokens'],
  ['statuses', 'Lock statuses'],
  ['proof', 'Look up and certificates'],
  ['fee', 'Fee'],
  ['contract', 'Contract and network'],
  ['faq', 'FAQ'],
] as const
type Id = (typeof SECTIONS)[number][0]

const MAX_DAYS = (MAX_LOCK_SECONDS / 86_400).toLocaleString('en-US')
const MAX_FEE = `${formatAmount(MAX_FEE_WEI, NETWORK.currency.decimals)} ${NETWORK.currency.symbol}`

const Section = ({ id, call, children }: { id: Id; call?: string; children: ComponentChildren }) => (
  <section id={id} aria-labelledby={id + '-title'} class="doc">
    <h2 id={id + '-title'}>{SECTIONS.find(([s]) => s === id)![1]}</h2>
    {call && <code class="doc-call mono">{call}</code>}
    {children}
  </section>
)

const Rows = ({ rows }: { rows: [string, ComponentChildren][] }) => (
  <dl class="doc-rows">
    {rows.map(([term, text]) => (
      <div key={term}>
        <dt>{term}</dt>
        <dd>{text}</dd>
      </div>
    ))}
  </dl>
)

const MEANING: Record<LockStatus, string> = {
  LOCKED: 'The unlock date has not been reached. The tokens are in the contract.',
  CLAIMABLE: 'The unlock date has been reached and the owner has not withdrawn yet. The tokens are still in the contract.',
  UNLOCKED: 'The owner has withdrawn the tokens. This is final.',
  BURNED: 'The owner has burned the tokens. This is final.',
  NOT_FOUND: 'No lock with this ID has been created.',
}

const CONTRACT_STATE: Record<Exclude<ContractStatus, 'live'>, string> = {
  absent: 'The contract is not live yet.',
  unconfirmed: 'The contract address is not confirmed yet.',
  invalid: 'The configured contract address is not valid.',
  checking: 'Checking the contract.',
  unreachable: `${NETWORK.name} did not answer, so the contract could not be checked.`,
  'no-code': 'No contract was found at the configured address.',
  incompatible: 'The contract at the configured address does not match XLock.',
  'wrong-chain': `The network endpoint is not serving ${NETWORK.name}.`,
}

function FeeNow({ contract }: { contract: ContractInfo }) {
  const fee = useFee(contract.live)
  if (fee.data !== undefined)
    return (
      <div class="doc-fee">
        <p class="doc-fee-value">
          {formatAmount(fee.data, NETWORK.currency.decimals)} {NETWORK.currency.symbol}
        </p>
        <p class="muted">{fee.stale ? 'The latest read failed. This is the last amount received.' : 'The lock fee now, read from the contract.'}</p>
      </div>
    )
  if (contract.status === 'unreachable' || fee.failed)
    return (
      <Note tone="error">
        The lock fee could not be read from {NETWORK.name}, so no amount is shown.{' '}
        <button type="button" class="link-btn" onClick={contract.live ? fee.refresh : contract.retry}>
          Try again
        </button>
      </Note>
    )
  if (contract.status !== 'live' && contract.status !== 'checking') return <Note tone="error">The lock fee is not shown. {CONTRACT_STATE[contract.status]}</Note>
  return (
    <p class="doc-fee muted" role="status">
      Reading the lock fee from the contract.
    </p>
  )
}

/** The section being read, for the list at the side. */
function useCurrent(): Id {
  const [current, set] = useState<Id>('overview')
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (top) set(top.target.id as Id)
      },
      { rootMargin: '-96px 0px -65% 0px' },
    )
    for (const [id] of SECTIONS) seen.observe(document.getElementById(id)!)
    return () => seen.disconnect()
  }, [])
  return current
}

const Contents = ({ current, onPick }: { current: Id; onPick?: () => void }) => (
  <ul>
    {SECTIONS.map(([id, name]) => (
      <li key={id}>
        <a href={'#' + id} aria-current={current === id ? 'location' : undefined} onClick={onPick}>
          {name}
        </a>
      </li>
    ))}
  </ul>
)

export function DocsPage() {
  const contract = useContractProbe()
  const current = useCurrent()
  const menu = useRef<HTMLDetailsElement>(null)
  // The sections do not exist yet when the browser looks for the one named in the address.
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
  }, [])

  return (
    <div class="docs-page paper on-light">
      <a class="skip" href="#overview">
        Skip to the text
      </a>
      <SiteHeader current="docs" />
      <main class="docs wrap" id="top">
        <div class="docs-head">
          <h1>XLock docs</h1>
          <p class="docs-lede">What the contract does, what it refuses, and how to read a lock yourself.</p>
        </div>

        <details class="docs-menu" ref={menu}>
          <summary>On this page</summary>
          <nav aria-label="On this page">
            <Contents current={current} onPick={() => (menu.current!.open = false)} />
          </nav>
        </details>
        <nav class="docs-side" aria-label="Sections">
          <Contents current={current} />
        </nav>

        <article class="docs-text">
          <Section id="overview">
            <p>XLock is a contract on X Layer. It holds ERC-20 tokens until an unlock date chosen by the wallet that locks them.</p>
            <p>Four functions act on locks: lock, unlock, extend and burn. Only the wallet that made a lock, its owner, can unlock, extend or burn it.</p>
            <p>Locked tokens leave the contract in two ways only: the owner withdraws them after the unlock date, or the owner burns them.</p>
            <p>Each lock gets a number, its lock ID, counted up from 0. The contract stores its owner, token, amount, unlock time and label, and whether it was withdrawn or burned.</p>
          </Section>

          <Section id="lock" call="lock(token, amount, unlockTime, label)">
            <ol class="doc-rows doc-steps">
              <li>
                <h3>Approve</h3>
                <p>The contract collects the tokens from your wallet, so the token must first allow it to. This site asks for approval of the exact amount, in a separate transaction.</p>
              </li>
              <li>
                <h3>Amount</h3>
                <p>It must be more than zero. The contract records the amount it actually receives, which can be less than you send if the token charges for transfers.</p>
              </li>
              <li>
                <h3>Unlock date</h3>
                <p>It must be in the future, and at most {MAX_DAYS} days ahead.</p>
              </li>
              <li>
                <h3>Label</h3>
                <p>Optional, up to {MAX_LABEL_BYTES} bytes. It is stored in the public record, and no function changes it later.</p>
              </li>
              <li>
                <h3>Fee</h3>
                <p>The lock fee is paid in OKB in the same transaction. Any OKB sent above the fee is returned in that transaction.</p>
              </li>
            </ol>
            <p>If any of these checks fails, the transaction is reverted and no lock is made.</p>
            <p>Every call makes a new lock with its own ID. No function adds tokens to an existing lock.</p>
          </Section>

          <Section id="unlock" call="unlock(lockId)">
            <p>From the unlock date on, the owner can withdraw. The contract sends the full recorded amount to the owner's wallet.</p>
            <p>Before that date the contract refuses, whoever asks. It compares the unlock date with the time of the block, not with your clock.</p>
            <p>Nothing is sent automatically: the owner has to make the transaction. There is no last date for it, and no lock fee.</p>
          </Section>

          <Section id="extend" call="extendLock(lockId, newUnlockTime)">
            <p>The owner can move the unlock date later, never earlier. The new date can be at most {MAX_DAYS} days ahead of the moment it is set.</p>
            <p>This also works after the unlock date, as long as the tokens have not been withdrawn or burned. The lock then goes from CLAIMABLE back to LOCKED.</p>
            <p>The owner, token, amount and label stay the same. Extending carries no lock fee.</p>
          </Section>

          <Section id="burn" call="burn(lockId)">
            <p>The owner can burn a lock at any time until it is withdrawn, including before the unlock date. The full recorded amount is sent to this address:</p>
            <p class="doc-address">
              <Address value={DEAD_ADDRESS} what="dead address" full />
            </p>
            <p>The contract has no function that brings burned tokens back, and a burned lock can no longer be unlocked or extended.</p>
            <p>Burning works on a lock, so tokens have to be locked first. The lock fee is paid for that lock; the burn itself carries none.</p>
            <p>The contract transfers the tokens to that address. It does not call a burn function on the token.</p>
          </Section>

          <Section id="statuses" call="getLockStatus(lockId)">
            <p>The contract answers with one of five words. This site shows UNLOCKED as "Withdrawn".</p>
            <dl class="doc-rows">
              {STATUSES.map((s) => (
                <div key={s}>
                  <dt>
                    <code class="mono">{s}</code>
                    <StatusMark status={s} />
                  </dt>
                  <dd>{MEANING[s]}</dd>
                </div>
              ))}
            </dl>
          </Section>

          <Section id="proof">
            <p>
              Anyone can read any lock from the contract. On this site you can <a href="./?lock=0#locker">look one up</a> by lock ID, by wallet or by token, without connecting a wallet.
            </p>
            <p>A wallet or token search lists every lock ever made by that wallet or of that token, including those withdrawn or burned.</p>
            <p>Every lock has its own page at /proof/ followed by its lock ID. It shows the token, the owner, the amount, the unlock time, the label and the status, as the contract answers now.</p>
            <p>The top of that page is a certificate. You can copy its link, share it, or download it as an image with a QR code that opens the page.</p>
            <p>A downloaded image shows the lock as it was when the image was made. Open the page to see the lock now.</p>
          </Section>

          <Section id="fee" call="lockFee()">
            <FeeNow contract={contract} />
            <p>The fee is charged once for each new lock. Unlocking, extending and burning carry none.</p>
            <p>The contract's administrator can change the fee, but never above {MAX_FEE}. The fee that counts is the one set when your lock transaction runs.</p>
            <p>The contract passes the fee to its fee recipient in the same transaction.</p>
          </Section>

          <Section id="contract">
            <h3>Contract address</h3>
            {contract.configured && (
              <p class="doc-address" data-address>
                <Address value={contract.configured} what="XLock contract address" full />
              </p>
            )}
            {contract.status !== 'live' && <Note>{CONTRACT_STATE[contract.status]}</Note>}
            <p>The two buttons copy the address and open it on {NETWORK.explorer.name}.</p>
            {contract.configured && (
              <div class="doc-links">
                <p>
                  <a class="quiet" href={explorerAddressUrl(contract.configured)} target="_blank" rel="noopener noreferrer">
                    Contract on {NETWORK.explorer.name}
                  </a>
                </p>
                <p>
                  <a class="quiet" href={SOURCIFY_URL} target="_blank" rel="noopener noreferrer">
                    Source code on Sourcify
                  </a>
                </p>
              </div>
            )}
            <p>Do not send tokens straight to this address. A plain transfer makes no lock, and the contract has no function that returns such tokens.</p>
            <h3>Add {NETWORK.name} to a wallet</h3>
            <p>When you connect a wallet that is on another network, this site can ask it to switch to {NETWORK.name}, and to add the network if it is missing. To add it by hand, enter these values:</p>
            <dl class="doc-rows doc-values">
              {(
                [
                  ['Network name', NETWORK.name],
                  ['Chain ID', String(NETWORK.chainId)],
                  ['RPC URL', NETWORK.rpcUrls[0]],
                  ['Currency symbol', NETWORK.currency.symbol],
                  ['Block explorer URL', NETWORK.explorer.url],
                ] as const
              ).map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    <span class="break">{value}</span>
                    <CopyButton text={value} what={name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())} />
                  </dd>
                </div>
              ))}
            </dl>
          </Section>

          <Section id="faq">
            <Rows
              rows={[
                ['Can I unlock early?', 'No. The contract checks the unlock date for every caller. Before that date the owner can only extend or burn the lock.'],
                ['What if I lose access to my wallet?', 'The tokens stay in the contract. Only the wallet that made the lock can withdraw them, and no function gives that right to another wallet, not even for the administrator.'],
                ['Can I transfer a lock?', 'No. The contract has no function that changes the owner of a lock.'],
                ['Can I withdraw part of a lock?', 'No. Unlocking sends the full recorded amount, once.'],
                ['What if I do not withdraw after the unlock date?', 'The lock stays CLAIMABLE and the tokens stay in the contract until you withdraw, extend or burn.'],
                ['Do tokens with a transfer fee work?', 'Yes. The contract records what it actually received. When it sends that amount out, the token may charge its fee again, so less may arrive.'],
                ['Which tokens are not supported?', 'Tokens whose balances can shrink after they are deposited.'],
                ['What can the administrator change?', `Two settings: the lock fee, up to ${MAX_FEE}, and the address that receives it. The administrator can also hand over that role or give it up.`],
                ['What can the administrator not do?', 'The contract gives the administrator no function to withdraw, move, burn, extend or pause a lock.'],
                ['Does a fee change affect my existing locks?', 'No. The fee is only charged when a lock is made.'],
              ]}
            />
          </Section>
        </article>
      </main>
      <footer class="proof-foot wrap">
        <p class="disclaimer">Independent project, not affiliated with OKX or X Layer.</p>
        <a class="quiet" href="#top">
          Back to the top
        </a>
        <a class="quiet" href="./#locker">
          Lock tokens
        </a>
        <a class="quiet" href="./docs" aria-current="page">
          Docs
        </a>
        <a class="quiet" href={'./#' + CHECK_ID}>
          Check on-chain
        </a>
        <Socials />
      </footer>
    </div>
  )
}
