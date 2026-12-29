# XLock

**Lock · Burn · Build Trust**

XLock is a token locking and burning app on X Layer (chain ID 196, gas token OKB). A wallet locks ERC-20 tokens
until a date it chooses. It can move that date later, withdraw after it, or burn the locked tokens. Anyone can
read a lock and open its certificate page.

Independent project, not affiliated with OKX or X Layer.

| | |
| --- | --- |
| Site | <https://xlock.finance> |
| Contract | `0x86c888762623c3BC26441f8C8Eb943C56A5DDe33` (X Layer) |
| Sourcify | <https://repo.sourcify.dev/196/0x86c888762623c3BC26441f8C8Eb943C56A5DDe33> |
| X | <https://x.com/XLockLayer> |
| Telegram | <https://t.me/XLockLayer> |

## Architecture

| Part | Folder | What it is |
| --- | --- | --- |
| Contract | [`contracts/`](contracts/) | `XLock.sol`: the locks, the fee, unlocking, extending, burning |
| Website | repository root | Preact and viem on Cloudflare Pages; reads the chain from the browser |
| Notifier | [`notifier/`](notifier/) | Cloudflare Worker that posts new locks to Telegram every minute |

More in [docs/architecture.md](docs/architecture.md). See also
[how to check a lock](docs/how-to-check-a-lock.md) and the [folder map](docs/structure.md).

## Requirements

Node.js 22.12 or newer (built with Node.js 24). To install all three parts at once:

```sh
npm run install:all
```

## Website

```sh
npm install
npm run dev      # local development server
npm test         # unit tests
npm run build    # type check, then build into dist/
```

The site is `dist/` plus the Pages Functions in `functions/`. No environment variables or keys are used. Publish
from the repository root so that both are picked up:

```sh
npx wrangler pages deploy dist --project-name=<your project> --branch=production
```

The contract address and links are in [`src/config/registry.ts`](src/config/registry.ts). The address needs its
exact checksum capitals. If you change the RPC endpoints in [`src/config/network.ts`](src/config/network.ts),
change `connect-src` in [`public/_headers`](public/_headers) too.

## Contract

```sh
cd contracts
npm install
npm test
```

See [contracts/README.md](contracts/README.md).

## Notifier

```sh
cd notifier
npm install
npm run typecheck
npm test
```

Variables, the secret it needs and deployment are in [notifier/README.md](notifier/README.md).

## Known limitations

- Wallet flows are tested against a mock wallet, not a wallet extension on X Layer.
- The layout was checked in Chromium. Safari, Firefox and physical phones were not checked.
- The site reads current contract state only; it shows no transaction history.
- The IDs of one wallet's or token's locks are read in one call, so a very long list could exceed an
  endpoint's limits.
- Totals cover at most the newest 5,000 locks.
- Token names and symbols are chosen by whoever created the token. Check the address.

A certificate is a view of on-chain data. It is not a guarantee, and it says nothing about the quality of a
token.

## License

MIT. See [LICENSE](LICENSE).
