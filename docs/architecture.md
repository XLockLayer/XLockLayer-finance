# Architecture

XLock has three parts: a contract on X Layer, a website that reads and writes it from the browser, and a small
worker that posts new locks to Telegram. There is no database and no server that holds lock data: the contract
is the record.

```mermaid
flowchart LR
  user([Visitor and wallet])
  subgraph pages [Cloudflare Pages]
    site[Static site]
    fn[Pages Functions<br/>/proof/id and /api/og]
  end
  subgraph worker [Cloudflare Worker]
    notifier[Notifier<br/>cron every minute]
    kv[(KV: cursor and cache)]
  end
  rpc[X Layer RPC endpoints]
  contract[[XLock contract<br/>chain 196]]
  tg[Telegram Bot API]
  channel([Telegram channel])
  gecko[GeckoTerminal<br/>token logos]
  sourcify[Sourcify<br/>published source]

  user -->|loads pages| site
  user -->|opens a certificate| fn
  user -->|signs transactions in the wallet| rpc
  site -->|reads in the browser| rpc
  fn -->|reads one lock| rpc
  notifier -->|eth_call only| rpc
  rpc --- contract
  notifier <--> kv
  notifier -->|logo lookup| gecko
  notifier -->|new lock message| tg
  tg --> channel
  site -.->|link| sourcify
  sourcify -.->|source matched to the deployed bytecode| contract
```

A wallet sends its transactions through the network endpoint configured in the wallet itself.

## 1. Contract

[`contracts/src/XLock.sol`](../contracts/src/XLock.sol), deployed on X Layer (chain ID 196, gas token OKB) at
`0x86c888762623c3BC26441f8C8Eb943C56A5DDe33`. Compiled with solc 0.8.20, EVM `paris`, optimizer 200 runs.
It inherits OpenZeppelin 5.0.2 `Ownable` and `ReentrancyGuard` and moves tokens with `SafeERC20`. The contract
has no proxy and no upgrade function.

### Stored data

Each lock has an ID, counted from 0, and the fields `owner`, `token`, `amount`, `unlockTime`, `burned`,
`withdrawn` and `label`. The IDs are also indexed per wallet and per token.

### Functions

| Function | Who may call | What it does |
| --- | --- | --- |
| `lock(token, amount, unlockTime, label)` | anyone, with the fee and a token allowance | Makes a new lock and returns its ID |
| `unlock(lockId)` | the lock's owner, from `unlockTime` on | Sends the recorded amount back to the owner |
| `extendLock(lockId, newUnlockTime)` | the lock's owner | Moves the date later |
| `burn(lockId)` | the lock's owner, at any time | Sends the recorded amount to `0x000000000000000000000000000000000000dEaD` |
| `setLockFee(fee)` | contract owner | Changes the fee, at most `MAX_FEE` |
| `setFeeRecipient(address)` | contract owner | Changes who receives the fee |
| `transferOwnership`, `renounceOwnership` | contract owner | Hands over or gives up that role |

Views: `getLock`, `getLockStatus`, `getUserLocks`, `getTokenLocks`, `lockCount`, `lockFee`, `feeRecipient`,
`owner`, the public getters `locks`, `userLocks`, `tokenLocks`, and the constants `DEAD`, `MAX_FEE` (1 OKB),
`MAX_LOCK_DURATION` (36,500 days) and `MAX_LABEL_LENGTH` (256 bytes).

`getLock` of an ID that was never created returns an empty record and does not revert.

### Events

`LockCreated`, `Withdrawn`, `Burned`, `LockExtended`, `FeeRecipientUpdated`, `LockFeeUpdated`, and
`OwnershipTransferred` from `Ownable`.

### Locking

The token must first be approved for the contract. `lock` checks the fee, a non-zero token and amount, an
unlock time in the future and within 36,500 days, and the label length. It records the balance the contract
actually received, so a token that charges on transfer is stored at the smaller amount. Tokens whose balances
shrink by themselves are not supported.

### Unlocking, extending and burning

A lock can be settled once: withdrawn or burned. `unlock` needs the block time to have reached `unlockTime`.
`extendLock` accepts only a later date, which must also be in the future; it works on an expired lock that has
not been settled. `burn` works before and after the date. It transfers the tokens to the dead address and does
not call a burn function on the token. `lock`, `unlock` and `burn` are guarded against reentrancy.

### Status

`getLockStatus` answers `LOCKED`, `CLAIMABLE`, `UNLOCKED`, `BURNED` or `NOT_FOUND`.

### Fee

The fee is paid in OKB with `lock` only. The deployment default in the source is 0.001 OKB; the contract owner
can change it, so read the current value from `lockFee()`. The fee goes to `feeRecipient` in the same
transaction and anything above it is returned to the caller. If the recipient rejects the payment, `lock`
reverts.

### What the contract owner cannot do

There is no function for the contract owner to withdraw, move, burn, extend or pause anyone's lock, and no
rescue or sweep function. Tokens sent to the contract with a plain transfer make no lock and cannot be taken
out.

## 2. Website

The repository root. Preact and TypeScript, built with Vite, chain access with viem, QR codes with uqr, the
Mona Sans font. It is deployed as static files on Cloudflare Pages with three small Functions. It uses no
environment variables and no keys.

### Routes

| Address | Page |
| --- | --- |
| `/` | Front page: a 3D scene, how it works, and the terms |
| `/docs` | What the contract does and how to read a lock |
| `/proof/<id>` | Certificate of one lock: status, countdown, image download, QR code, sharing |
| `/app` | Dashboard: totals and latest locks |
| `/app/create` | Lock tokens; `?mode=burn` opens the burn side |
| `/app/my-locks` | Locks of the connected wallet: withdraw, extend, burn |
| `/app/explore` | All public locks with search and status filter |
| `/app/tokens` | Every locked token, with number of locks and amount still held |
| `/app/lookup` | Read locks by ID, wallet or token; no wallet needed |

There is no router library. `src/main.tsx` picks the page from the path and loads it on demand. The pages under
`/app` change with the history API, so the wallet stays connected. At build time `vite.config.ts` writes one
HTML document per page with its own title and description. Old links to the front page, such as `/?lock=4`,
redirect to the matching page.

### Configuration

| File | Holds |
| --- | --- |
| `src/config/registry.ts` | Contract address and the X, GitHub and Telegram links |
| `src/config/network.ts` | Chain, RPC endpoints, explorer, Multicall3 |
| `src/config/site.ts` | Canonical site address and the first lock ID shown in lists and totals |
| `src/config/wallets.ts` | Wallets offered for installation |

### Reading the chain

- A viem client with two endpoints in fallback order, `rpc.xlayer.tech` then `xlayerrpc.okx.com`, 10 second
  timeout, one retry each.
- Before the contract is used, the site checks the chain ID, that there is code at the address, and that its
  constants and reads answer like XLock (`src/chain/verify.ts`). If a check fails, actions stay disabled. This
  shows that the contract is compatible, not who deployed it.
- Reads are batched through Multicall3, or made four at a time if it is not there.
- Totals and lists come from `lockCount()` and `getLock(id)`: 250 locks a request, three requests at a time,
  at most the newest 5,000, kept in memory while the page is open. Burned and withdrawn locks are read once.
- Lists and totals start at lock `FIRST_PUBLIC_LOCK_ID` (2). Earlier locks can still be opened by ID.
- There is no indexer and no scan of past events. The only event read is `LockCreated` from the receipt of the
  user's own transaction.

### Wallet connection

Wallets are discovered with EIP-6963, with `window.ethereum` as a fallback. The site remembers the identifier of
the last wallet in `localStorage`, never an address, and after a reload asks only `eth_accounts` and
`eth_chainId`. If the wallet is on another chain, the site can ask it to switch to X Layer or add it.

Locking takes two transactions: an approval of the exact amount, then `lock`. A token that refuses to change a
non-zero allowance gets one extra reset step. Every transaction is simulated first, sent once, and its receipt
is awaited for up to 90 seconds; a timeout is reported as unknown, not as failed.

### Pages Functions

`public/_routes.json` sends only `/proof/*` and `/api/*` to the Functions. Their code is in `src/proof/`.

| Route | Answer |
| --- | --- |
| `/proof/<id>` | The front document with the title, description and social tags of that lock already in it |
| `/api/og/<id>.png` | A 1200 x 630 social picture drawn from the lock |
| any other `/api/*` | 404 as JSON |

Only `GET` and `HEAD` are accepted on the first two. A lock that does not exist gives 404; if the network does
not answer within 7 seconds the reply is 503 with `Retry-After`. A found lock is kept in the edge cache for 30
seconds.

### Security headers and CSP

Set in `public/_headers`:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Content-Security-Policy`: everything from the site itself by default. Scripts also from
  `static.cloudflareinsights.com`; connections only to the two RPC endpoints and `cloudflareinsights.com`;
  images also from `data:`; inline styles allowed; no plugins, no framing, forms only to the site.

The CSP allows Cloudflare Web Analytics, but the source does not add that script. If an endpoint changes in
`network.ts`, change `connect-src` too.

## 3. Notifier

[`notifier/`](../notifier/README.md) is a Cloudflare Worker with a cron trigger of one minute. Each run:

1. Checks its configuration and skips the run if Telegram asked it to wait.
2. Reads `lockCount()`. A count lower than one seen before stops the run.
3. Starts at the KV cursor `next_id`, never below `START_ID`.
4. For each new lock reads `getLock`, then the token's name, symbol and decimals through Multicall3.
5. Looks up a logo on GeckoTerminal, cached in KV (30 days if found, 1 day if not, with a pause after a rate
   limit).
6. Sends a photo with a caption, or a plain message, with a link to `/proof/<id>`.
7. Moves the cursor only after Telegram accepted the message.

RPC calls go to `RPC_URL` first, then `rpc.xlayer.tech`, `xlayerrpc.okx.com`, `xlayer.drpc.org` and
`xlayer-mainnet.rpc.sentio.xyz`, with a 5 second timeout, backoff and respect for `Retry-After`.

Sending rules: at most 15 messages a run; a request budget per run; on a 429 nothing is sent until the time
Telegram gives has passed; a photo falls back to text only when Telegram refused it, not when there was no
answer; token names are cleaned and escaped so that they cannot add lines or links; the bot token is never
logged.

## 4. Sourcify

The source of the deployed contract is published on Sourcify:
<https://repo.sourcify.dev/196/0x86c888762623c3BC26441f8C8Eb943C56A5DDe33>. Sourcify compiles the submitted
source and compares the result with the bytecode on chain. A match says which source produced the contract. It
says nothing about whether that source behaves as anyone expects. See
[how to check a lock](how-to-check-a-lock.md).
