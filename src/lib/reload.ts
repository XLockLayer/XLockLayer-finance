/*
 * After a new version is published, a tab that is still open may ask for a part that no longer exists. Reloading once
 * gets the new version. A stamp in sessionStorage keeps this from repeating within a minute; without storage there is
 * no way to keep count, so nothing is reloaded.
 */
export const STAMP = 'xlock-reloaded-at'
export const QUIET_MS = 60_000

export interface Moment {
  now: number
  online: boolean
  /** A wallet is connected or connecting: a reload would drop it, perhaps in the middle of a transaction. */
  busy: boolean
}

export function mayReload(store: Pick<Storage, 'getItem' | 'setItem'>, { now, online, busy }: Moment): boolean {
  if (!online || busy) return false
  try {
    const last = Number(store.getItem(STAMP) ?? NaN)
    if (Math.abs(now - last) < QUIET_MS) return false
    store.setItem(STAMP, String(now))
    return store.getItem(STAMP) === String(now)
  } catch {
    return false
  }
}

let leaving = false
export const isLeaving = () => leaving

/** Vite reports every part that fails to load, those of packages included, through this one event. */
export function reloadWhenStale(busy: () => boolean) {
  window.addEventListener('vite:preloadError', () => {
    if (leaving) return
    let store: Storage
    try {
      store = window.sessionStorage
    } catch {
      return
    }
    if (!mayReload(store, { now: Date.now(), online: navigator.onLine, busy: busy() })) return
    leaving = true
    location.reload()
  })
}
