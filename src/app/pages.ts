/** The pages of the application. The build writes one document for each, with this title and description. */
export const PAGES = {
  '': { title: 'Dashboard', text: 'Locks on X Layer in numbers, and the latest ones, read from the XLock contract.' },
  create: { title: 'Create', text: 'Lock an ERC-20 token on X Layer until a date you set, or burn the tokens in one of your locks.' },
  'my-locks': { title: 'My Locks', text: 'The locks of your wallet: extend them, withdraw them after their date, or burn them.' },
  explore: { title: 'Explore', text: 'All locks on XLock with their status. Search by lock ID, token, wallet or label.' },
  tokens: { title: 'Tokens', text: 'Every token locked with XLock: how many locks it has, and how much of it the contract still holds.' },
  lookup: { title: 'Look up a lock', text: 'Read any XLock lock by its ID, by wallet or by token. No wallet is needed.' },
} as const
export type Page = keyof typeof PAGES

/** The page of an address below /app, 'missing' when there is none, null outside the application. Works below any base path. */
export function appPage(path: string): Page | 'missing' | null {
  const m = /\/app(?:\.html|\/(.*?)(?:\.html)?)?\/?$/.exec(path)
  if (!m) return null
  const name = m[1] ?? ''
  return Object.hasOwn(PAGES, name) ? (name as Page) : 'missing'
}

/** What is before /app in an address, with a slash at its end. */
export const appRoot = (path: string): string => path.replace(/app(?:\.html|\/.*)?\/?$/, '')

/** Where links to the former place of the locker, on the front page, lead now. */
export function movedTo(search: string, hash: string): string | null {
  const q = new URLSearchParams(search)
  for (const by of ['lock', 'wallet', 'token']) {
    const value = q.get(by)
    if (value) return 'app/lookup?' + new URLSearchParams({ [by]: value.slice(0, 80) })
  }
  return hash === '#locker' ? 'app/create' : null
}
