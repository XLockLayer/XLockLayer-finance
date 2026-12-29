import { AbiDecodingDataSizeTooSmallError, BaseError, ContractFunctionRevertedError, ContractFunctionZeroDataError, size } from 'viem'
import { getChainId, getCode, readContract } from 'viem/actions'
import { NETWORK } from '../config/network'
import { xlockAbi } from '../contract/abi'
import { DEAD_ADDRESS, MAX_FEE_WEI, MAX_LABEL_BYTES, MAX_LOCK_SECONDS } from '../contract/constants'
import { rpc } from './client'

export type Probe = 'live' | 'no-code' | 'incompatible' | 'wrong-chain'

/**
 * Before a stated address is used: right chain, code present, and the constants and reads of XLock answer.
 * This shows the contract is compatible; it cannot by itself show who deployed it.
 * Throws when the RPC cannot be reached.
 */
export async function probeContract(address: `0x${string}`): Promise<Probe> {
  if ((await getChainId(rpc)) !== NETWORK.chainId) return 'wrong-chain'
  const code = await getCode(rpc, { address })
  if (!code || size(code) === 0) return 'no-code'
  const read = <T extends string>(functionName: T) => readContract(rpc, { address, abi: xlockAbi, functionName } as never) as Promise<unknown>
  try {
    const [dead, maxFee, maxLabel, maxTime, count, fee, recipient] = await Promise.all(
      ['DEAD', 'MAX_FEE', 'MAX_LABEL_LENGTH', 'MAX_LOCK_DURATION', 'lockCount', 'lockFee', 'feeRecipient'].map(read),
    )
    const same =
      String(dead).toLowerCase() === DEAD_ADDRESS.toLowerCase() &&
      maxFee === MAX_FEE_WEI &&
      maxLabel === BigInt(MAX_LABEL_BYTES) &&
      maxTime === BigInt(MAX_LOCK_SECONDS) &&
      typeof count === 'bigint' &&
      typeof fee === 'bigint' &&
      fee <= MAX_FEE_WEI &&
      typeof recipient === 'string'
    return same ? 'live' : 'incompatible'
  } catch (e) {
    // A revert or an empty or unreadable answer means "not XLock"; a transport error is rethrown.
    const notAnAnswer = (x: unknown) =>
      x instanceof ContractFunctionRevertedError || x instanceof ContractFunctionZeroDataError || x instanceof AbiDecodingDataSizeTooSmallError
    if (e instanceof BaseError && e.walk(notAnAnswer)) return 'incompatible'
    throw e
  }
}
