import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { appPage, type Page } from './pages'

/*
 * Pages of the application change without loading a new document, so a connected wallet stays connected.
 * Every link is relative to the <base> of the document, which is the root of the site.
 */
export interface Route {
  page: Page | 'missing'
  search: string
}
const read = (): Route => ({ page: appPage(location.pathname) ?? 'missing', search: location.search })
let route = read()
let shown = location.href
const listeners = new Set<() => void>()
const update = () => {
  shown = location.href
  const next = read()
  if (next.page === route.page && next.search === route.search) return
  route = next
  listeners.forEach((f) => f())
}

export function navigate(to: string, replace = false) {
  history[replace ? 'replaceState' : 'pushState'](null, '', new URL(to, document.baseURI))
  update()
}

window.addEventListener('popstate', () => {
  const dialog = document.querySelector('dialog[open]')
  if (!dialog) return update()
  // Back closes an open window, or does nothing while a transaction is under way. It never leaves the page behind it.
  history.pushState(null, '', shown)
  dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
})

export function useRoute(): Route {
  const [r, set] = useState(route)
  useEffect(() => {
    const f = () => set(route)
    f()
    listeners.add(f)
    return () => void listeners.delete(f)
  }, [])
  return r
}

export function Link({ to, onGo, children, ...rest }: { to: string; onGo?: () => void; class?: string; children: ComponentChildren; 'aria-current'?: 'page' | 'true' | undefined }) {
  return (
    <a
      {...rest}
      href={to}
      onClick={(e) => {
        if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        onGo?.()
        navigate(to)
      }}
    >
      {children}
    </a>
  )
}
