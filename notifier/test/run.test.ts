import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAbiParameters } from "viem";
import {
  buildMessage, cleanToken, decodeLock, describeToken, formatAmount, RPC_ENDPOINTS, run,
} from "../src/index.ts";
import { FAKE_TOKEN, makeLock, OWNER, setup, TOKEN } from "./mocks.ts";

const ids = (sent: { text: string }[]) => sent.map((m) => Number(/New Lock #(\d+)/.exec(m.text)![1]));

test("START_ID: locks 0 and 1 are never announced, cursor advances per send", async () => {
  const { env, state } = setup({ locks: 4 });
  assert.equal(await run(env), "sent 2, next 4/4");
  assert.deepEqual(ids(state.sent), [2, 3]);
  assert.equal(state.kv.get("next_id"), "4");
});

test("START_ID still applies if the cursor was reset below it", async () => {
  const { env, state } = setup({ locks: 3 });
  state.kv.set("next_id", "0");
  await run(env);
  assert.deepEqual(ids(state.sent), [2]);
});

test("empty run: nothing sent, cursor not written", async () => {
  const { env, state } = setup({ locks: 2 });
  assert.match(await run(env), /up to date/);
  assert.equal(state.sent.length, 0);
  assert.equal(state.kv.has("next_id"), false);
  assert.deepEqual(state.rpcMethods, ["eth_call"]); // lockCount only
});

test("new lock after an empty run is picked up", async () => {
  const { env, state } = setup({ locks: 2 });
  await run(env);
  state.locks.push(makeLock());
  assert.equal(await run(env), "sent 1, next 3/3");
});

test("Telegram failure keeps the same id for the next run", async () => {
  const { env, state } = setup({ locks: 5 });
  state.telegramStatus = [200, 500, 500]; // #2 ok; #3 photo and text fail
  assert.equal(await run(env), "sent 1, next 3/5");
  assert.equal(state.kv.get("next_id"), "3");
  assert.equal(await run(env), "sent 2, next 5/5");
  assert.deepEqual(ids(state.sent), [2, 3, 4]);
});

test("Telegram network error: cursor stays, token never logged", async (t) => {
  const { env, state } = setup({ locks: 3 });
  state.telegramThrows = true;
  const log = t.mock.method(console, "log", () => {});
  assert.equal(await run(env), "sent 0, next 2/3");
  assert.deepEqual(state.telegramMethods, ["sendPhoto"]); // no second send when the outcome is unknown
  assert.equal(state.kv.has("next_id"), false);
  assert.equal(JSON.stringify(log.mock.calls.map((c) => c.arguments)).includes(FAKE_TOKEN), false);
});

test("at most 15 alerts per run", async () => {
  const { env, state } = setup({ locks: 22 });
  assert.equal(await run(env), "sent 15, next 17/22");
  assert.equal(await run(env), "sent 5, next 22/22");
  assert.deepEqual(ids(state.sent), Array.from({ length: 20 }, (_, i) => i + 2));
});

test("every endpoint down: one warning, no throw, cursor stays", async (t) => {
  const { env, state, sleep } = setup({ locks: 3 });
  state.rpcDown = true;
  const warn = t.mock.method(console, "warn", () => {});
  assert.equal(await run(env, NOW, sleep), "skipped: rpc unavailable");
  assert.deepEqual(state.rpcUrls, RPC_ENDPOINTS);
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(state.kv.size, 0);
  assert.equal(state.telegramMethods.length, 0);
  // exponential backoff plus jitter between the four attempts
  assert.equal(state.sleeps.length, 3);
  state.sleeps.forEach((ms, i) => assert.ok(ms >= 250 * 2 ** i && ms < 250 * 2 ** i + 250, String(ms)));
});

test("retryable failures rotate to the next endpoint, which is then kept", async () => {
  const rpcError = (code: number, message: string) => () => Response.json({ error: { code, message } });
  const failures = [
    () => new Response("", { status: 429 }),
    () => new Response("", { status: 502 }),
    () => { throw new DOMException("t", "TimeoutError"); },
    rpcError(-32016, "over capacity"),
    rpcError(-32014, "x"),
    rpcError(-32000, "Too Many Requests"),
    rpcError(-32000, "rate limit exceeded"),
  ];
  for (const fail of failures) {
    const { env, state, sleep } = setup({ locks: 3 });
    state.rpcFail.set(RPC_ENDPOINTS[0]!, fail);
    assert.equal(await run(env, NOW, sleep), "sent 1, next 3/3");
    assert.equal(state.sleeps.length, 1);
    assert.equal(state.rpcUrls.filter((u) => u === RPC_ENDPOINTS[0]).length, 1);
    assert.ok(state.rpcUrls.slice(1).every((u) => u === RPC_ENDPOINTS[1]));
  }
});

test("Retry-After: the endpoint is left alone until it ends, also in later runs", async () => {
  const { env, state, sleep } = setup({ locks: 3 });
  state.rpcFail.set(RPC_ENDPOINTS[0]!, () => new Response("", { status: 429, headers: { "retry-after": "300" } }));
  await run(env, NOW, sleep);
  state.locks.push(makeLock());
  state.rpcFail.clear();
  state.rpcUrls.length = 0;
  await run(env, NOW + 60, sleep);
  assert.equal(state.rpcUrls.includes(RPC_ENDPOINTS[0]!), false);
  state.locks.push(makeLock());
  state.rpcUrls.length = 0;
  await run(env, NOW + 301, sleep);
  assert.equal(state.rpcUrls[0], RPC_ENDPOINTS[0]);
});

test("RPC dies after a send: that send is kept, the rest is retried", async () => {
  const { env, state, sleep } = setup({ locks: 4 });
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const res = await original(url, init);
    if (url.startsWith("https://api.telegram.org/")) state.rpcDown = true;
    return res;
  }) as typeof fetch;
  assert.equal(await run(env, NOW, sleep), "skipped: rpc unavailable");
  assert.equal(state.kv.get("next_id"), "3");
});

test("requests per run stay under 50 even in the worst case", async () => {
  const { env, state, sleep } = setup({ locks: 22 });
  state.locks.forEach((l, i) => {
    l.token = `0x${(i + 1).toString(16).padStart(40, "0")}`;
    state.tokens.set(l.token, { name: "T", symbol: "T", decimals: 18 });
  });
  state.refusePhoto = true;
  state.rpcFail.set(RPC_ENDPOINTS[0]!, () => new Response("", { status: 503 }));
  await run(env, NOW, sleep);
  assert.ok(state.fetches <= 45, String(state.fetches));
  assert.ok(Number(state.kv.get("next_id")) > 2);
});

test("lockCount going down is an error and moves nothing", async () => {
  const { env, state } = setup({ locks: 5 });
  await run(env);
  state.countOverride = 3n;
  await assert.rejects(run(env), /lockCount went down: now 3, seen 5/);
  assert.equal(state.kv.get("next_id"), "5");
  assert.equal(state.kv.get("last_count"), "5");
});

test("no eth_chainId calls", async () => {
  const { env, state } = setup({ locks: 4 });
  await run(env);
  assert.ok(state.rpcMethods.every((m) => m === "eth_call"));
});

test("lock not visible yet: stop and retry later", async () => {
  const { env, state } = setup({ locks: 3 });
  state.countOverride = 4n;
  assert.equal(await run(env), "sent 1, next 3/4");
});

test("unset placeholders are refused before any network call", async () => {
  const { env, state } = setup({ locks: 3, env: { TELEGRAM_CHAT_ID: "PASTE_CHAT_ID_HERE" } });
  await assert.rejects(run(env), /TELEGRAM_CHAT_ID is not set/);
  assert.equal(state.rpcMethods.length, 0);
});

const NOW = 1_800_000_000; // 2027-01-15 08:00 UTC
const INFO = { name: "Test Token", symbol: "TEST", decimals: 18 };
const FORBIDDEN = /audited|\bsafe\b|secure|verified|open source|not a fork|trustless|vesting|\bfee\b|OKB/i;
const build = (lock = makeLock()) => buildMessage(2n, lock, INFO, "https://xlock.finance", NOW);

test("exact message text, sent as a photo caption", async () => {
  const { env, state } = setup({ locks: 3 });
  await run(env, NOW);
  assert.deepEqual(state.telegramMethods, ["sendPhoto"]);
  assert.equal(state.photos[0]!.photo, "https://img.mock/logo.png");
  assert.equal(state.photos[0]!.caption, [
    "🔒 <b>New Lock #2</b>",
    "",
    '<b>Token:</b> <a href="https://www.oklink.com/x-layer/token/' + TOKEN + '">Test Token (TEST)</a>',
    "<b>CA:</b> <code>" + TOKEN + "</code>",
    "<b>Locked:</b> 1,234.5 TEST",
    "<b>Unlocks:</b> 28 Dec 2027, 13:20 UTC · in 347d",
    '<b>Wallet:</b> <a href="https://www.oklink.com/x-layer/address/' + OWNER + '">0x1111…1111</a>',
    "",
    '<a href="https://xlock.finance/proof/2">View proof on XLock</a>',
    "Logo: GeckoTerminal",
  ].join("\n"));
  assert.doesNotMatch(state.photos[0]!.caption, FORBIDDEN);
});

test("the lock label never appears", () => {
  assert.equal(build(makeLock({ label: "SECRETLABEL" })).includes("SECRETLABEL"), false);
});

test("time left: days, under a day, past", () => {
  assert.match(build(makeLock({ unlockTime: BigInt(NOW + 3 * 86400 + 5) })), /· in 3d$/m);
  assert.match(build(makeLock({ unlockTime: BigInt(NOW + 3600) })), /· in &lt;1d$/m);
  assert.match(build(makeLock({ unlockTime: BigInt(NOW - 1) })), /· now$/m);
});

test("token name and symbol are escaped, capped and cannot inject links", async () => {
  const { env, state } = setup({ locks: 3 });
  state.tokens.set(TOKEN.toLowerCase(), {
    name: '</a><a href="https://evil.example">' + "N".repeat(300),
    symbol: "t.me/<b>" + "S".repeat(100),
    decimals: 18,
  });
  await run(env, NOW);
  const text = state.sent[0]!.text;
  assert.equal(text.match(/<a /g)!.length, 3); // token, wallet, proof
  assert.equal(text.includes('href="https://evil'), false);
  assert.match(text, /<b>Locked:<\/b> 1,234\.5 <code>t\.me\/&lt;b&gt;S{7}…<\/code>$/m);
  const visible = text.replace(/<[^>]+>/g, "").replace(/&(lt|gt|amp|quot);/g, "x");
  assert.equal(state.photos.length, 1);
  assert.ok(text.endsWith("\nLogo: GeckoTerminal"));
  assert.ok(Array.from(visible).length <= 1024, "fits a photo caption, credit included");
});

test("settled locks say so", () => {
  assert.ok(build(makeLock({ burned: true })).includes("already burned"));
  assert.ok(build(makeLock({ withdrawn: true })).includes("already withdrawn"));
});

for (const [what, token] of [
  ["reverts", { symbol: "TEST", decimals: 18 }],
  ["is empty", { name: "", symbol: "TEST", decimals: 18 }],
] as const) {
  test("token fallback: name() " + what + " uses the symbol", async (t) => {
    const { env, state } = setup({ locks: 3 });
    state.tokens.set(TOKEN.toLowerCase(), token);
    const log = t.mock.method(console, "log", () => {});
    await run(env, NOW);
    assert.match(state.sent[0]!.text, />TEST<\/a>$/m);
    assert.ok(log.mock.calls.some((c) => String(c.arguments[0]).includes("name() failed")));
  });
}

for (const [what, token] of [
  ["reverts", { decimals: 18 }],
  ["returns garbage", { rawSymbol: "0x1234", decimals: 18 }],
  ["is empty", { symbol: "", decimals: 18 }],
  ["has control characters", { symbol: "AB\nCD", decimals: 18 }],
] as const) {
  test("token fallback: symbol() " + what + " uses the short address", async (t) => {
    const { env, state } = setup({ locks: 3 });
    state.tokens.set(TOKEN.toLowerCase(), { name: "Test Token", ...token });
    const log = t.mock.method(console, "log", () => {});
    await run(env, NOW);
    assert.match(state.sent[0]!.text, />Test Token \(0x2222…2222\)<\/a>$/m);
    assert.match(state.sent[0]!.text, /<b>Locked:<\/b> 1,234\.5 0x2222…2222$/m);
    assert.ok(log.mock.calls.some((c) => String(c.arguments[0]).includes("symbol() failed")));
  });
}

test("token fallback: name and symbol unreadable shows the address once, raw amount", async (t) => {
  for (const token of [{}, { decimals: 255 }]) {
    const { env, state } = setup({ locks: 3 });
    state.tokens.set(TOKEN.toLowerCase(), token);
    const log = t.mock.method(console, "log", () => {});
    await run(env, NOW);
    assert.match(state.sent[0]!.text, />0x2222…2222<\/a>$/m);
    assert.match(state.sent[0]!.text, /1234500000000000000000 base units 0x2222…2222$/m);
    assert.ok(log.mock.calls.some((c) => String(c.arguments[0]).includes("decimals() failed")));
  }
});

test("logo is looked up once per token and cached across runs", async () => {
  const { env, state } = setup({ locks: 4 });
  await run(env, NOW);
  state.locks.push(makeLock());
  await run(env, NOW);
  assert.equal(state.logoCalls, 1);
  assert.equal(state.photos.length, 3);
  assert.equal(state.kv.get("logo:" + TOKEN), "https://img.mock/logo.png");
});

for (const [what, logo, status] of [
  ["no image", null, 200],
  ["placeholder image", "missing.png", 200],
  ["http image", "http://img.mock/a.png", 200],
  ["javascript url", "javascript:alert(1)", 200],
  ["token not listed", null, 404],
] as const) {
  test("no usable logo (" + what + "): same text as a plain message, result cached", async () => {
    const { env, state } = setup({ locks: 3 });
    state.logo = logo;
    state.logoStatus = status;
    await run(env, NOW);
    assert.deepEqual(state.telegramMethods, ["sendMessage"]);
    assert.equal(state.sent[0]!.text, build());
    assert.doesNotMatch(state.sent[0]!.text, /GeckoTerminal/);
    assert.equal(state.sent[0]!.link_preview_options!.url, "https://xlock.finance/proof/2");
    assert.equal(state.kv.get("logo:" + TOKEN), "");
  });
}

test("logo lookup timeout or server error: alert still goes out, nothing cached", async () => {
  for (const fail of ["timeout", "500"]) {
    const { env, state } = setup({ locks: 3 });
    if (fail === "timeout") state.logoThrows = true;
    else state.logoStatus = 500;
    assert.equal(await run(env, NOW), "sent 1, next 3/3");
    assert.deepEqual(state.telegramMethods, ["sendMessage"]);
    assert.equal(state.kv.has("logo:" + TOKEN), false);
  }
});

test("Telegram refuses the photo: same alert sent as text, without the logo credit", async () => {
  const { env, state } = setup({ locks: 3 });
  state.refusePhoto = true;
  assert.equal(await run(env, NOW), "sent 1, next 3/3");
  assert.deepEqual(state.telegramMethods, ["sendPhoto", "getMe", "getChat", "getChatMember", "sendMessage"]);
  assert.equal(state.sent[0]!.text, build());
});

test("photo and text both refused: cursor does not move", async () => {
  const { env, state } = setup({ locks: 3 });
  state.refusePhoto = true;
  state.telegramStatus = [400];
  assert.equal(await run(env, NOW), "sent 0, next 2/3");
  assert.equal(state.kv.has("next_id"), false);
});

test("logo cache: 30 days when found, 1 day when there is none", async () => {
  for (const [logo, ttl] of [["https://img.mock/logo.png", 30 * 86400], [null, 86400]] as const) {
    const { env, state } = setup({ locks: 3 });
    state.logo = logo;
    const ttls: (number | undefined)[] = [];
    const put = env.STATE.put.bind(env.STATE);
    env.STATE.put = (async (k: string, v: string, o?: { expirationTtl?: number }) => {
      if (k.startsWith("logo:")) ttls.push(o?.expirationTtl);
      await put(k, v);
    }) as typeof env.STATE.put;
    await run(env, NOW);
    assert.deepEqual(ttls, [ttl]);
  }
});

for (const [retryAfter, pause] of [[undefined, 900], [5, 60], [1200, 1200]] as const) {
  test("GeckoTerminal 429 with Retry-After " + retryAfter + ": no lookups for " + pause + "s", async () => {
    const { env, state } = setup({ locks: 3 });
    state.logoStatus = 429;
    state.logoRetryAfter = retryAfter;
    await run(env, NOW);
    assert.equal(state.kv.get("logo_cooldown"), String(NOW + pause));
    state.logoStatus = 200;
    state.locks.push(makeLock());
    await run(env, NOW + pause - 1);
    assert.equal(state.logoCalls, 1);
    assert.deepEqual(state.telegramMethods, ["sendMessage", "sendMessage"]);
    assert.doesNotMatch(state.sent[1]!.text, /GeckoTerminal/);
    state.locks.push(makeLock());
    await run(env, NOW + pause);
    assert.equal(state.logoCalls, 2);
    assert.equal(state.photos.length, 1);
  });
}

test("cleanToken removes what pasting adds", () => {
  const dirty = [
    FAKE_TOKEN, "  " + FAKE_TOKEN + "\r\n", "\uFEFF" + FAKE_TOKEN, '"' + FAKE_TOKEN + '"',
    "'" + FAKE_TOKEN + "'\n", "bot" + FAKE_TOKEN, '\uFEFF "bot' + FAKE_TOKEN + '" \r\n',
  ];
  for (const raw of dirty) assert.equal(cleanToken(raw), FAKE_TOKEN, JSON.stringify(raw));
  assert.equal(cleanToken("botfather"), "botfather");
  assert.equal(cleanToken(undefined), "");
});

test("describeToken reports shape only", () => {
  assert.deepEqual(describeToken('\uFEFF"bot' + FAKE_TOKEN + '" '), {
    type: "string", rawLength: FAKE_TOKEN.length + 7, cleanLength: FAKE_TOKEN.length, shapeOk: true,
    hasBOM: true, hasSpace: true, hasQuote: true, startsWithBot: true,
  });
  const clean = describeToken(FAKE_TOKEN);
  assert.deepEqual(
    [clean.shapeOk, clean.hasBOM, clean.hasSpace, clean.hasQuote, clean.startsWithBot],
    [true, false, false, false, false],
  );
  assert.equal(describeToken("123:short").shapeOk, false);
  assert.equal(describeToken(undefined).type, "undefined");
});

test("a pasted token with BOM, quotes, bot and CRLF still sends to the right URL", async () => {
  const { env, state } = setup({ locks: 3, env: { TELEGRAM_BOT_TOKEN: '\uFEFF"bot' + FAKE_TOKEN + '"\r\n' } });
  await run(env, NOW);
  assert.deepEqual(state.telegramUrls, ["https://api.telegram.org/bot" + FAKE_TOKEN + "/sendPhoto"]);
});

function captureLogs(t: import("node:test").TestContext) {
  const lines: string[] = [];
  for (const level of ["log", "warn", "error"] as const) {
    t.mock.method(console, level, (...args: unknown[]) => void lines.push(args.join(" ")));
  }
  return lines;
}

test("refused send: diagnostics once per 10 minutes, token never logged", async (t) => {
  const { env, state } = setup({ locks: 3 });
  const lines = captureLogs(t);
  state.logo = null;
  state.description = "Unauthorized";
  state.telegramStatus = [401, 401, 401];
  await run(env, NOW);
  assert.deepEqual(state.telegramMethods, ["sendMessage", "getMe", "getChat", "getChatMember"]);
  const all = lines.join("\n");
  assert.match(all, /sendMessage failed: error_code=401 description=Unauthorized/);
  assert.match(all, /diag getMe: ok=true username=xlock_bot/);
  assert.match(all, /diag getChat: ok=true type=channel username=xlock/);
  assert.match(all, /status=administrator can_post_messages=true/);
  assert.equal(all.includes(FAKE_TOKEN), false);
  assert.equal(all.includes("api.telegram.org"), false);
  await run(env, NOW + 599);
  assert.equal(state.telegramMethods.filter((m) => m === "getMe").length, 1);
  await run(env, NOW + 600);
  assert.equal(state.telegramMethods.filter((m) => m === "getMe").length, 2);
  assert.equal(state.kv.has("next_id"), false);
});

test("diagnostics log the failures of getMe and getChat, and skip getChatMember", async (t) => {
  const { env, state } = setup({ locks: 3 });
  const lines = captureLogs(t);
  state.logo = null;
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (!url.startsWith("https://api.telegram.org/")) return original(url, init);
    state.telegramMethods.push(url.split("/").pop()!);
    return Response.json({ ok: false, error_code: 404, description: "Not Found" }, { status: 404 });
  }) as typeof fetch;
  await run(env, NOW);
  assert.deepEqual(state.telegramMethods, ["sendMessage", "getMe", "getChat"]);
  assert.match(lines.join("\n"), /getMe: ok=false error_code=404 description=Not Found/);
  assert.match(lines.join("\n"), /getChatMember: skipped/);
});

test("Telegram 429: wait retry_after, no text fallback, no diagnostics, cursor stays", async () => {
  const { env, state } = setup({ locks: 3 });
  state.telegramStatus = [429];
  state.retryAfter = 120;
  assert.equal(await run(env, NOW), "sent 0, next 2/3");
  assert.deepEqual(state.telegramMethods, ["sendPhoto"]);
  assert.equal(state.kv.has("next_id"), false);
  assert.match(await run(env, NOW + 119), /waiting for Telegram rate limit, 1s left/);
  assert.equal(state.telegramMethods.length, 1);
  assert.equal(await run(env, NOW + 120), "sent 1, next 3/3");
});

test("amount formatting", () => {
  assert.equal(formatAmount(1_000_000n, 6), "1");
  assert.equal(formatAmount(1_234_567_891n, 6), "1,234.5678");
  assert.equal(formatAmount(5n, 0), "5");
  assert.equal(formatAmount(1n, 18), "0.000000000000000001");
});

// Layout written by hand from XLock.sol's struct, independent of the ABI string in src.
test("getLock return layout matches XLock.sol", () => {
  const data = encodeAbiParameters(
    [{
      type: "tuple",
      components: [
        { type: "address" }, { type: "address" }, { type: "uint256" }, { type: "uint256" },
        { type: "bool" }, { type: "bool" }, { type: "string" },
      ],
    }],
    [["0x1111111111111111111111111111111111111111", TOKEN, 7n, 9n, false, true, "hi"]],
  );
  const l = decodeLock(data);
  assert.deepEqual([l.token, l.amount, l.unlockTime, l.burned, l.withdrawn, l.label], [TOKEN, 7n, 9n, false, true, "hi"]);
});
