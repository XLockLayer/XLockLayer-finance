import { useEffect, useState } from 'preact/hooks'
import { resolveLink, type LinkEntry } from '../config/register'
import { GITHUB_ACCOUNT, TELEGRAM_ACCOUNT, X_ACCOUNT } from '../config/registry'
import { CloseIcon, GitHubIcon, Mark, MenuIcon, TelegramIcon, XIcon } from './icons'

const x = resolveLink(X_ACCOUNT, 'x')
const github = resolveLink(GITHUB_ACCOUNT, 'github')
const telegram = resolveLink(TELEGRAM_ACCOUNT, 'telegram')

/** Icon only. Inert and named until the account is stated in the registry. */
function Social({ link, name, children }: { link: LinkEntry | null; name: string; children: preact.ComponentChildren }) {
  return link ? (
    <a class="social" href={link.url} target="_blank" rel="noopener noreferrer" aria-label={`XLock on ${name}`} data-social={name}>
      {children}
    </a>
  ) : (
    <span class="social is-inert" role="link" aria-disabled="true" aria-label={`${name}: not available yet`} title={`${name}: not available yet`} data-social={name}>
      {children}
    </span>
  )
}

/** The accounts of the project, the same three wherever they appear. */
export const Socials = () => (
  <div class="socials">
    <Social link={x} name="X">
      <XIcon />
    </Social>
    <Social link={github} name="GitHub">
      <GitHubIcon />
    </Social>
    <Social link={telegram} name="Telegram">
      <TelegramIcon />
    </Social>
  </div>
)

/** The header of the pages next to the front page: certificates and docs. */
export const SiteHeader = ({ current }: { current?: 'docs' }) => (
  <header class="header proof-header">
    <div class="wrap header-row">
      <a class="brand" href="./" aria-label="XLock, home">
        <Mark height={26} />
        <span>XLock</span>
      </a>
      <nav class="nav" aria-label="Main">
        <a href="./#locker">Lock tokens</a>
        <a href="./#how">How it works</a>
        <a href="./docs" aria-current={current === 'docs' ? 'page' : undefined}>
          Docs
        </a>
      </nav>
      <div class="header-tools">
        <Socials />
      </div>
    </div>
  </header>
)

export function Header() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        document.getElementById('menu-btn')?.focus()
      }
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])

  const items = (
    <>
      <a href="app/create">Lock tokens</a>
      <a href="app/my-locks">My locks</a>
      <a href="app/lookup">Look up</a>
      <a href="#how" onClick={() => setOpen(false)}>
        How it works
      </a>
      <a href="docs">Docs</a>
    </>
  )

  return (
    <header class={open ? 'header is-open' : 'header'}>
      <div class="wrap header-row">
        <a class="brand" href="#top" aria-label="XLock, top of page">
          <Mark height={26} />
          <span>XLock</span>
        </a>
        <nav class="nav" aria-label="Main">
          {items}
        </nav>
        <div class="header-tools">
          <a class="btn btn-solid open-app" href="app">
            Open app
          </a>
          <Socials />
          <button type="button" id="menu-btn" class="social menu-btn" aria-expanded={open} aria-controls="menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>
      {open && (
        <nav class="sheet" id="menu" aria-label="Menu">
          <div class="wrap">
            {items}
            <Socials />
          </div>
        </nav>
      )}
    </header>
  )
}
