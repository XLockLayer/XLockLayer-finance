import { describe, expect, it } from 'vitest'
import { appPage, appRoot, movedTo } from '../app/pages'
import { countLocks, publicIds, SOON_SECONDS, statusAt } from '../lib/stats'

describe('addresses of the application', () => {
  it('finds each page, below any base path', () => {
    expect(['/app', '/app/', '/app.html', '/sub/path/app'].map(appPage)).toEqual(['', '', '', ''])
    expect(['/app/create', '/app/create/', '/app/create.html', '/x/app/my-locks', '/app/lookup'].map(appPage)).toEqual(['create', 'create', 'create', 'my-locks', 'lookup'])
  })
  it('knows what is not a page and what is not the application', () => {
    expect(['/app/none', '/app/create/more', '/app/toString', '/app/constructor'].map(appPage)).toEqual(['missing', 'missing', 'missing', 'missing'])
    expect(['/', '/docs', '/proof/1', '/apple', '/my-app', '/index.html'].map(appPage)).toEqual([null, null, null, null, null, null])
  })
  it('finds the root of the site', () => {
    expect(['/app', '/app/create', '/app/x/y', '/sub/path/app/create', '/app.html', '/app/'].map(appRoot)).toEqual(['/', '/', '/', '/sub/path/', '/', '/'])
  })
  it('sends old links to the locker where it is now', () => {
    expect(movedTo('?lock=4', '#locker')).toBe('app/lookup?lock=4')
    expect(movedTo('?wallet=0xab', '')).toBe('app/lookup?wallet=0xab')
    expect(movedTo('?token=a%26b', '')).toBe('app/lookup?token=a%26b')
    expect(movedTo('', '#locker')).toBe('app/create')
    expect(movedTo('?utm_source=x', '#how')).toBeNull()
  })
})

const NOW = 1_800_000_000
const lock = (o: object = {}) => ({ token: '0xAA', unlockTime: BigInt(NOW + 100), burned: false, withdrawn: false, ...o })

describe('totals', () => {
  it('follows getLockStatus, the exact second included', () => {
    expect(statusAt(lock(), NOW)).toBe('LOCKED')
    expect(statusAt(lock({ unlockTime: BigInt(NOW) }), NOW)).toBe('CLAIMABLE')
    expect(statusAt(lock({ unlockTime: BigInt(NOW + 1) }), NOW)).toBe('LOCKED')
    expect(statusAt(lock({ burned: true, unlockTime: 1n }), NOW)).toBe('BURNED')
    expect(statusAt(lock({ withdrawn: true, unlockTime: 1n }), NOW)).toBe('UNLOCKED')
  })
  it('counts each lock where it belongs', () => {
    const all = [
      lock(),
      lock({ token: '0xaa', unlockTime: BigInt(NOW - 5) }),
      lock({ token: '0xBB', unlockTime: BigInt(NOW + SOON_SECONDS) }),
      lock({ token: '0xBB', unlockTime: BigInt(NOW + SOON_SECONDS + 1) }),
      lock({ token: '0xCC', burned: true }),
      lock({ token: '0xCC', withdrawn: true }),
    ]
    expect(countLocks(all, NOW)).toEqual({ active: 4, soon: 2, burns: 1, tokens: 3 })
    expect(countLocks([], NOW)).toEqual({ active: 0, soon: 0, burns: 0, tokens: 0 })
  })
  it('lists newest first, without the locks before the first public one, up to the limit', () => {
    expect(publicIds(6n, 2, 100)).toEqual([5n, 4n, 3n, 2n])
    expect(publicIds(2n, 2, 100)).toEqual([])
    expect(publicIds(0n, 2, 100)).toEqual([])
    expect(publicIds(10n, 2, 3)).toEqual([9n, 8n, 7n])
  })
})
