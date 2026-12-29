import { readLocks, type LockRecordData } from '../chain/reads'
import { certify, type Certificate } from './certificate'

/** Reads one lock and makes its certificate, only if it is as expected. An endpoint may lag behind the receipt, so it asks a few times. */
export async function readCertificate(xlock: `0x${string}`, id: bigint, expected: (l: LockRecordData) => boolean): Promise<Certificate | null> {
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1500))
    const [row] = await readLocks(xlock, [id]).catch(() => [])
    if (row && !('error' in row) && expected(row.lock)) return certify(row, xlock)
  }
  return null
}
