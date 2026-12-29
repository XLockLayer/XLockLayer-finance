/*
 * THE ONE PLACE for external facts. Edit a record, run `npm run build`, redeploy dist/.
 *
 *   state: 'stated'       value is confirmed and may be used
 *          'absent'       nothing exists yet; value must be ''
 *          'unconfirmed'  something is known but not confirmed; shown as inert
 *
 * CONTRACT.value is the checksummed XLock address on X Layer (chain ID 196).
 * The link records hold the full URL.
 */
import { NETWORK } from './network'

export type RegisterState = 'stated' | 'absent' | 'unconfirmed'

export interface Register {
  readonly state: RegisterState
  readonly value: string
}

export const CONTRACT: Register = { state: 'stated', value: '0x86c888762623c3BC26441f8C8Eb943C56A5DDe33' }

/** The page of an address on the block explorer. */
export const explorerAddressUrl = (address: string) => NETWORK.explorer.url + NETWORK.explorer.addressPath + address

/** The published source code of the contract above. Of use only while CONTRACT is 'stated'. */
export const SOURCIFY_URL = `https://repo.sourcify.dev/${NETWORK.chainId}/${CONTRACT.value}`

export const X_ACCOUNT: Register = { state: 'stated', value: 'https://x.com/XLockLayer' }

export const GITHUB_ACCOUNT: Register = { state: 'stated', value: 'https://github.com/XLockLayer/XLockLayer-finance' }

export const TELEGRAM_ACCOUNT: Register = { state: 'stated', value: 'https://t.me/XLockLayer' }
