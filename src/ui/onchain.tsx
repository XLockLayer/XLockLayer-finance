import type { ComponentChildren } from 'preact'
import { NETWORK } from '../config/network'
import { ExternalIcon } from './icons'

export interface CheckRow {
  label: string
  /** a few muted words after the label */
  note?: string
  /** the row leads to the block explorer: said to screen readers, since only the label is shown */
  explorer?: boolean
  href: string
}

/** Where the footer link "Check on-chain" leads. */
export const CHECK_ID = 'check'

/** One small panel of links out of the site. A row is a label and an icon, and all of it is the link. */
export const CheckCard = ({ rows, children }: { rows: CheckRow[]; children?: ComponentChildren }) => (
  <section class="onchain" id={CHECK_ID} aria-labelledby="check-title">
    <h2 class="onchain-title" id="check-title">
      Check on-chain
    </h2>
    <ul>
      {rows.map((r) => (
        <li key={r.label}>
          <a class="onchain-row" href={r.href} target="_blank" rel="noopener noreferrer">
            <span>
              {r.label}
              {r.explorer && <span class="sr"> on {NETWORK.explorer.name}</span>}
              {r.note && <span class="onchain-note"> {r.note}</span>}
            </span>
            <ExternalIcon />
          </a>
        </li>
      ))}
    </ul>
    {children && <p class="onchain-line">{children}</p>}
  </section>
)
