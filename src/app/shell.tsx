import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { discoverWallets, restore } from '../chain/wallet'
import { Socials } from '../ui/header'
import { useContractProbe } from '../ui/hooks'
import { CloseIcon, ExploreIcon, FlameIcon, GridIcon, ListIcon, LockIcon, Mark, MenuIcon, PlusIcon, TokensIcon } from '../ui/icons'
import { Lookup, Mine, readQuery, type Query } from '../ui/locker'
import { NewLock } from '../ui/newlock'
import { WalletButton } from '../ui/wallet'
import { Burn } from './burn'
import { Dashboard } from './dashboard'
import { Explore } from './explore'
import { Find } from './find'
import { PAGES } from './pages'
import { Link, navigate, useRoute, type Route } from './route'
import { Tokens } from './tokens'
import './shell.css'

discoverWallets()
void restore()

const isBurn = (r: Route) => new URLSearchParams(r.search).get('mode') === 'burn'

const Brand = () => (
  <a class="brand" href="./" aria-label="XLock, front page">
    <Mark height={26} />
    <span>XLock</span>
  </a>
)

function Nav({ route, onGo }: { route: Route; onGo?: () => void }) {
  const item = (to: string, page: Route['page'], label: string, icon: ComponentChildren) => (
    <li>
      <Link to={to} onGo={onGo} aria-current={route.page === page ? 'page' : undefined}>
        {icon}
        {label}
      </Link>
    </li>
  )
  const product = (to: string, burn: boolean, label: string, icon: ComponentChildren) => (
    <li>
      <Link to={to} onGo={onGo} aria-current={route.page === 'create' && isBurn(route) === burn ? 'true' : undefined}>
        {icon}
        {label}
      </Link>
    </li>
  )
  return (
    <nav class="side-nav" aria-label="App">
      <ul>
        {item('app', '', 'Dashboard', <GridIcon />)}
        {item('app/create', 'create', 'Create', <PlusIcon />)}
        {item('app/my-locks', 'my-locks', 'My Locks', <ListIcon />)}
        {item('app/explore', 'explore', 'Explore', <ExploreIcon />)}
        {item('app/tokens', 'tokens', 'Tokens', <TokensIcon />)}
      </ul>
      <p class="side-label" id={onGo ? 'products-m' : 'products'}>
        Products
      </p>
      <ul aria-labelledby={onGo ? 'products-m' : 'products'}>
        {product('app/create', false, 'Token Locks', <LockIcon />)}
        {product('app/create?mode=burn', true, 'Token Burning', <FlameIcon />)}
      </ul>
    </nav>
  )
}

/** The same menu on phones. A modal dialog, so focus stays inside and Escape closes it. */
function Drawer({ route, onClose }: { route: Route; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      class="drawer"
      id="app-menu"
      aria-label="Menu"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div class="drawer-in">
        <div class="drawer-head">
          <Brand />
          <button type="button" class="icon-btn" aria-label="Close menu" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <Nav route={route} onGo={onClose} />
        <Socials />
      </div>
    </dialog>
  )
}

function Create({ route, lock, burn }: { route: Route; lock: ComponentChildren; burn: ComponentChildren }) {
  const mode = isBurn(route) ? 'burn' : 'lock'
  return (
    <>
      <div class="segmented" role="radiogroup" aria-label="What to create">
        {(
          [
            ['lock', 'Lock'],
            ['burn', 'Burn'],
          ] as const
        ).map(([id, label]) => (
          <label key={id} class={mode === id ? 'is-on' : ''}>
            <input type="radio" name="mode" checked={mode === id} onChange={() => navigate(id === 'burn' ? 'app/create?mode=burn' : 'app/create', true)} />
            {label}
          </label>
        ))}
      </div>
      <div hidden={mode !== 'lock'}>{lock}</div>
      {mode === 'burn' && burn}
    </>
  )
}

export function AppPage() {
  const contract = useContractProbe()
  const route = useRoute()
  const { page } = route
  const [menu, setMenu] = useState(false)
  const [query, setQuery] = useState<Query | null>(readQuery)
  const heading = useRef<HTMLHeadingElement>(null)
  const title = page === 'missing' ? 'No such page' : PAGES[page].title

  const first = useRef(true)
  useEffect(() => {
    document.title = `${title} · XLock`
    if (first.current) first.current = false
    else {
      window.scrollTo({ top: 0, behavior: 'instant' })
      heading.current?.focus({ preventScroll: true })
    }
  }, [page])
  useEffect(() => setQuery(page === 'lookup' ? readQuery() : null), [page, route.search])

  // The form is made on the first visit and then stays, so typed values and a transaction under way survive a page change.
  const visited = useRef(false)
  if (page === 'create') visited.current = true

  return (
    <div class="app">
      <a class="skip" href={location.pathname + location.search + '#main'}>
        Skip to the page
      </a>
      <div class="side">
        <Brand />
        <Nav route={route} />
      </div>
      <div class="app-body">
        <header class="app-top">
          <button type="button" class="icon-btn app-menu" aria-label="Open menu" aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(true)}>
            <MenuIcon />
          </button>
          <Brand />
          <Find contract={contract} className="for-wide" />
          <div class="app-tools">
            <Socials />
            <WalletButton />
          </div>
        </header>
        <Find contract={contract} className="for-narrow" />
        <main id="main" class="app-main on-light" tabIndex={-1} data-contract={contract.status} data-page={page}>
          <div class="app-wrap">
            <h1 ref={heading} tabIndex={-1}>
              {title}
            </h1>
            {page === '' && <Dashboard contract={contract} />}
            {visited.current && (
              <div hidden={page !== 'create'}>
                <Create
                  route={route}
                  lock={<NewLock contract={contract} onViewLock={(id) => navigate(`app/lookup?lock=${id}`)} />}
                  burn={page === 'create' && <Burn contract={contract} />}
                />
              </div>
            )}
            {page === 'my-locks' && <Mine contract={contract} goLock={() => navigate('app/create')} />}
            {page === 'explore' && <Explore contract={contract} search={route.search} />}
            {page === 'tokens' && <Tokens contract={contract} search={route.search} />}
            {page === 'lookup' && (
              <Lookup
                contract={contract}
                query={query}
                onQuery={(q) => {
                  navigate('app/lookup' + (q ? '?' + new URLSearchParams({ [q.by]: q.value }) : ''), true)
                  setQuery(q)
                }}
              />
            )}
            {page === 'missing' && (
              <div class="empty">
                <p>There is nothing at this address.</p>
                <Link class="btn btn-solid" to="app">
                  Go to the dashboard
                </Link>
              </div>
            )}
          </div>
          <footer class="app-foot">
            <p>Independent project, not affiliated with OKX or X Layer.</p>
            <a class="quiet" href="docs">
              Docs
            </a>
            <a class="quiet" href="./#before">
              Read before you lock
            </a>
          </footer>
        </main>
      </div>
      {menu && <Drawer route={route} onClose={() => setMenu(false)} />}
    </div>
  )
}
