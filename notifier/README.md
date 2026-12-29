# XLock notifier

A Cloudflare Worker that checks X Layer (chain 196) every minute and posts new XLock locks to a Telegram
channel: <https://t.me/XLockLayer>.

It only reads the chain (`eth_call`). It needs no wallet. Its `fetch` handler answers 404 to every request and
`workers_dev` is off.

## Behaviour

- Cursor: KV key `next_id`. It moves one lock at a time, only after Telegram accepts the message.
- At most 15 messages per run. IDs below `START_ID` are never announced.
- Burns, withdrawals and extensions are not announced. A lock already settled when it is first seen is
  announced with a status line.
- If `lockCount` drops below what was seen before, the run stops with `run error:` in the logs.
- RPC: `RPC_URL` first, then the public X Layer fallbacks listed in `src/index.ts`, with backoff. If all fail,
  the run logs `rpc unavailable` and is skipped.
- A run makes at most about 45 outgoing requests; what does not fit goes to the next run.
- On a Telegram 429 nothing is sent until `retry_after` has passed.
- A refused send logs Telegram's error and, at most once per 10 minutes, `telegram diag` lines. The bot token
  is never logged, only its shape.
- KV is eventually consistent, so a duplicate message is possible but unlikely.

## Message and logo

When the token has a logo, the message is a photo with the text as its caption, ending in "Logo: GeckoTerminal".
Without a logo, or if Telegram refuses the photo, the same text goes as a plain message.

Logos come from the GeckoTerminal public API (no key) and are cached in KV per token: 30 days, or 1 day when
there is none. After a 429 from GeckoTerminal, lookups pause (15 minutes unless it asks otherwise, at least one
minute). Its keyless API is limited to a few calls a minute, is not recommended by GeckoTerminal for
production, and requires attribution: <https://docs.coingecko.com/docs/keyless-public-api>

## Configuration

| Name | Kind | Purpose |
| --- | --- | --- |
| `STATE` | KV namespace binding | Cursor, pauses and logo cache |
| `TELEGRAM_CHAT_ID` | variable | Channel the messages go to |
| `CONTRACT_ADDRESS` | variable | XLock contract |
| `SITE_URL` | variable | Base address of the certificate links |
| `START_ID` | variable | First lock ID that may be announced |
| `RPC_URL` | variable | Endpoint tried first |
| `TELEGRAM_BOT_TOKEN` | **secret** | Token of the bot. Set with `wrangler secret put`, never in a file |

`wrangler.toml` holds two placeholders, `PASTE_KV_ID_HERE` and `PASTE_CHAT_ID_HERE`. Replace them before
deploying.

## Test (no network)

```sh
npm install
npm run typecheck
npm test
npm run local
```

`npm run local` runs the scheduled handler against in-memory mocks and prints the messages.

## Deploy

Create a bot with BotFather and add it as an administrator of the channel. Then, from this folder:

1. `npm install`
2. `npx wrangler login`
3. `npx wrangler kv namespace create STATE` (answer n if it offers to edit the config), then put the printed
   id in `wrangler.toml`.
4. Put the chat id in `wrangler.toml`.
5. `npx wrangler secret put TELEGRAM_BOT_TOKEN` (answer y if it asks to create the Worker).
6. `npx wrangler deploy`
7. `npx wrangler tail` shows the logs.

## Maintenance

To look a token's logo up again:

```sh
npx wrangler kv key delete "logo:<token address in lower case>" --binding STATE --remote
```

To reset the cursor, only after changing `CONTRACT_ADDRESS` or to recover from a "lockCount went down" error:

```sh
npx wrangler kv key delete next_id --binding STATE --remote
npx wrangler kv key delete last_count --binding STATE --remote
```

Deleting `next_id` announces every lock from `START_ID` again.
