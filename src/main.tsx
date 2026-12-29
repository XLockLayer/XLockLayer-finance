import { render } from 'preact'
import '@fontsource-variable/mona-sans/wdth.css'
import './styles/tokens.css'
import './styles/app.css'
import { appPage, appRoot, movedTo } from './app/pages'
import { getWallet } from './chain/wallet'
import { isDocsPath } from './docs/path'
import { isLeaving, reloadWhenStale } from './lib/reload'
import { proofPath } from './proof/path'
import { App } from './ui/app'

reloadWhenStale(() => getWallet().status !== 'disconnected')

const root = document.getElementById('root')!
const proof = proofPath(location.pathname)
const inApp = proof === null && appPage(location.pathname) !== null
// Links inside the application start at the root of the site, whichever page they are on.
if (inApp && !document.querySelector('base')) {
  const base = document.createElement('base')
  base.href = appRoot(location.pathname)
  document.head.prepend(base)
}
const view = inApp
  ? import('./app/shell').then(({ AppPage }) => <AppPage />)
  : proof !== null
    ? import('./proof/page').then(({ ProofPage }) => <ProofPage raw={proof} />)
    : isDocsPath(location.pathname)
      ? import('./docs/docs').then(({ DocsPage }) => <DocsPage />)
      : null
if (view)
  view.then(
    (page) => {
      root.textContent = ''
      render(page, root)
    },
    () => {
      if (isLeaving()) return
      const p = document.createElement('p')
      p.setAttribute('role', 'alert')
      p.className = 'load-failed'
      p.textContent = 'This page could not be loaded. Check your connection, then reload the page.'
      root.append(p)
    },
  )
else {
  // The locker used to be on this page. Shared links to a lock, and links to the locker, still arrive.
  const moved = movedTo(location.search, location.hash)
  if (moved) location.replace(new URL(moved, new URL('./', location.href)))
  else {
    root.textContent = ''
    render(<App />, root)
  }
}
