/* Compile-time constants copied from contracts/src/XLock.sol. No fee value belongs here. */
export const MAX_FEE_WEI = 10n ** 18n // MAX_FEE = 1 ether
export const MAX_LOCK_SECONDS = 36_500 * 86_400 // MAX_LOCK_DURATION = 36500 days
export const MAX_LABEL_BYTES = 256 // MAX_LABEL_LENGTH
export const DEAD_ADDRESS = '0x000000000000000000000000000000000000dEaD' // DEAD
export const STATUSES = ['LOCKED', 'CLAIMABLE', 'UNLOCKED', 'BURNED', 'NOT_FOUND'] as const // strings returned by getLockStatus
export type LockStatus = (typeof STATUSES)[number]
