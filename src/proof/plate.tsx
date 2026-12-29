import { NETWORK } from '../config/network'
import { Mark } from '../ui/icons'
import type { Certificate } from './certificate'
import { qr } from './qr'
import './proof.css'

/** Advance widths of the figures 0 to 9 in the wide, light cut, in ems, measured from the font. */
const FIGURES = [0.743, 0.323, 0.611, 0.656, 0.712, 0.667, 0.68, 0.595, 0.668, 0.68]
/** Width of a number in ems, with a little to spare, so it is set smaller before it would ever need a second line. */
const ems = (text: string) => ([...text].reduce((n, c) => n + (FIGURES[Number(c)] ?? 0.163), 0) * 1.04).toFixed(2)
/** A number too long even for the smallest size may only break after a comma. */
const Figure = ({ text }: { text: string }) => (
  <>
    {text.split(/(?<=,)/).map((part, i) => (
      <span class="cert-group" key={i}>
        {part}
      </span>
    ))}
  </>
)

const Steel = ({ dark }: { dark: boolean }) => <img class="cert-steel" src={`certificate/steel-${dark ? 'dark' : 'light'}.webp`} alt="" />

export function Code({ url }: { url: string }) {
  const code = qr(url)
  return (
    <svg class="cert-code" viewBox={`-4 -4 ${code.size + 8} ${code.size + 8}`} role="img" aria-label={`QR code that opens ${url}`} shape-rendering="crispEdges">
      <path d={code.path} fill="currentColor" />
    </svg>
  )
}

/**
 * The certificate. Above, the lock as an object, in the state the contract reports. Below, a brushed plate with the
 * particulars engraved in it. `brief` leaves the particulars out, for a dialog that has already shown them.
 */
export function Plate({ certificate: c, brief, heading: H = 'h1' }: { certificate: Certificate; brief?: boolean; heading?: 'h1' | 'h3' }) {
  return (
    <article class={`cert cert-${c.kind}${brief ? ' is-brief' : ''}`} data-certificate={c.id} data-kind={c.kind}>
      <div class="cert-body">
        <div class="cert-studio">
          <img class="cert-art cert-art-wide" src={`certificate/${c.kind}.webp`} width="2400" height="800" alt="" loading="lazy" />
          <img class="cert-art cert-art-tall" src={`certificate/${c.kind}-tall.webp`} width="900" height="780" alt="" loading="lazy" />
          <p class="cert-brand">
            <Mark height={28} />
            <span>XLock</span>
          </p>
          <H class="cert-title">{c.title}</H>
          <div class="cert-figure">
            <p class="cert-amount" style={{ '--em': ems(c.amount) }}>
              <Figure text={c.amount} />
            </p>
            <p class="cert-unit">{c.unit}</p>
            <p class="cert-line">{c.line}</p>
          </div>
        </div>
        <div class="cert-band">
          <Steel dark={c.kind === 'burn'} />
          <div class="cert-serial">
            <span class="cert-name">Lock</span>
            <span class="cert-id" style={{ '--em': ems(c.id) }}>
              {c.id}
            </span>
            <span>
              {NETWORK.name}, chain {NETWORK.chainId}
            </span>
          </div>
          {!brief && (
            <>
              <dl class="cert-rows">
                {[
                  ['Token', c.token],
                  ['Owner', c.owner],
                  ['Contract', c.contract],
                  ['Unlock', c.unlock],
                  ['Record', c.url.replace('https://', '')],
                ].map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <Code url={c.url} />
            </>
          )}
        </div>
      </div>
    </article>
  )
}

/** The same object with nothing engraved on it: used while reading, and when there is nothing to certify. */
export function Blank({ title, children, busy }: { title: string; children?: preact.ComponentChildren; busy?: boolean }) {
  return (
    <section class={`cert cert-none${busy ? ' is-busy' : ''}`} aria-busy={busy}>
      <div class="cert-body">
        <div class="cert-studio">
          <img class="cert-art cert-art-wide" src="certificate/burn.webp" width="2400" height="800" alt="" loading="lazy" />
          <img class="cert-art cert-art-tall" src="certificate/burn-tall.webp" width="900" height="780" alt="" loading="lazy" />
          <p class="cert-brand">
            <Mark height={28} />
            <span>XLock</span>
          </p>
          <div class="cert-figure" role={busy ? 'status' : undefined}>
            <h1 class="cert-message">{title}</h1>
          </div>
        </div>
        <div class="cert-band">
          <Steel dark />
          <div class="cert-note">{children}</div>
        </div>
      </div>
    </section>
  )
}
