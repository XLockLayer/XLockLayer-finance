# How to check a lock

You need the lock ID. No wallet and no transaction are needed.

Contract: `0x86c888762623c3BC26441f8C8Eb943C56A5DDe33` on X Layer (chain ID 196).

## On the site

Open `https://xlock.finance/proof/<id>`, or look up by ID, wallet or token at `https://xlock.finance/app/lookup`.
The next two sections check the same facts without relying on the site.

## On the block explorer

1. Open the contract on OKLink:
   <https://www.oklink.com/x-layer/address/0x86c888762623c3BC26441f8C8Eb943C56A5DDe33>
2. Compare the address character by character with the one above.
3. Find the view for reading the contract, and call:
   - `getLock(lockId)`: owner, token, amount, unlock time, burned, withdrawn, label.
   - `getLockStatus(lockId)`: `LOCKED`, `CLAIMABLE`, `UNLOCKED`, `BURNED` or `NOT_FOUND`.
   - `getUserLocks(wallet)` or `getTokenLocks(token)` to list the IDs of a wallet or of a token.

   If the explorer offers no such view, any tool that can call a contract through an X Layer RPC endpoint
   works, with the interface from [`contracts/src/XLock.sol`](../contracts/src/XLock.sol).
4. Read the values:
   - `amount` is in the token's smallest units. Divide by 10 to the power of the token's `decimals()`.
   - `unlockTime` is in seconds since 1 January 1970, UTC.
   - `token` is an address. Check it is the token you mean: anyone can create a token with any name.
5. The lock's history is in the contract's transactions and events: `LockCreated`, `LockExtended`, `Withdrawn`,
   `Burned`.

While the status is `LOCKED` or `CLAIMABLE`, the tokens are in the contract. A `LOCKED` lock can still be burned
by its owner, which sends the tokens to the dead address, not back to the owner.

## On Sourcify

This checks the code of the contract, not one lock.

1. Open <https://repo.sourcify.dev/196/0x86c888762623c3BC26441f8C8Eb943C56A5DDe33>.
2. Check the chain (196) and the address, and see which kind of match is reported. An exact match means the
   source, compiler settings and metadata reproduce the deployed bytecode.
3. Compare the published `XLock.sol` with [`contracts/src/XLock.sol`](../contracts/src/XLock.sol).
4. Check the settings in the published metadata: solc 0.8.20, EVM `paris`, optimizer on with 200 runs.

A match tells you which source the contract runs. Read that source to learn what it allows.
