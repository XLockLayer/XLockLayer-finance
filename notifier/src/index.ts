import {
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  isAddress,
  parseAbi,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";

export interface Env {
  STATE: KVNamespace;
  TELEGRAM_CHAT_ID: string;
  CONTRACT_ADDRESS: string;
  SITE_URL: string;
  START_ID: string;
  RPC_URL: string;
  TELEGRAM_BOT_TOKEN: string;
}

export const MULTICALL3: Address = "0xcA11bde05977b3631167028862bE2a173976CA11";
export const MAX_PER_RUN = 15;
export const KV_NEXT_ID = "next_id";
export const KV_LAST_COUNT = "last_count";
const EXPLORER_URL = "https://www.oklink.com/x-layer";
const NAME_MAX = 64;
const SYMBOL_MAX = 16;
// Keyless and free. IP-limited to a few calls a minute, so results are cached per token.
const LOGO_API = "https://api.geckoterminal.com/api/v2/networks/x-layer/tokens/";
const LOGO_TIMEOUT_MS = 3000;
const LOGO_FOUND_TTL = 30 * 86400;
const LOGO_NONE_TTL = 86400;
const LOGO_COOLDOWN_DEFAULT = 900;
export const KV_LOGO_COOLDOWN = "logo_cooldown";
// Credit required by GeckoTerminal's terms; only added when its logo is shown.
const LOGO_CREDIT = "Logo: GeckoTerminal";
const DECIMALS_MAX = 36;

// X Layer mainnet (chain 196) endpoints, tried in order after RPC_URL.
export const RPC_ENDPOINTS = [
  "https://rpc.xlayer.tech",
  "https://xlayerrpc.okx.com",
  "https://xlayer.drpc.org",
  "https://xlayer-mainnet.rpc.sentio.xyz",
];
const RPC_TIMEOUT_MS = 5000;
const BACKOFF_MS = 250;
export const KV_RPC_BLOCKED = "rpc_blocked";

export const KV_TG_RETRY_AT = "tg_retry_at";
export const KV_DIAG_AT = "diag_at";
const DIAG_EVERY = 600;

// Workers allow 50 outgoing requests per run on the free plan. No new lock is started unless
// LOCK_RESERVE still fits, and RPC retries stop at the budget.
const SUBREQUEST_BUDGET = 40;
const LOCK_RESERVE = 8;

// Struct field order is the ABI. Source: contracts/src/XLock.sol, `struct Lock`.
export const LOCKER_ABI = parseAbi([
  "struct Lock { address owner; address token; uint256 amount; uint256 unlockTime; bool burned; bool withdrawn; string label; }",
  "function lockCount() view returns (uint256)",
  "function getLock(uint256 lockId) view returns (Lock)",
]);
export const ERC20_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
]);
export const MULTICALL_ABI = parseAbi([
  "struct Call3 { address target; bool allowFailure; bytes callData; }",
  "struct Result { bool success; bytes returnData; }",
  "function aggregate3(Call3[] calls) payable returns (Result[] returnData)",
]);

export interface LockRecord {
  owner: Address;
  token: Address;
  amount: bigint;
  unlockTime: bigint;
  burned: boolean;
  withdrawn: boolean;
  label: string;
}

/** null means the call failed or returned something unusable. */
export interface TokenInfo {
  name: string | null;
  symbol: string | null;
  decimals: number | null;
}

export type Sleep = (ms: number) => Promise<unknown>;
const realSleep: Sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** What one run shares between its network calls. */
interface Net {
  nowSec: number;
  sleep: Sleep;
  token: string; // cleaned bot token, never logged
  fetches: number;
  rpcStart: number; // the endpoint that answered last is tried first
  rpcBlocked: Record<string, number>; // url -> unix time its Retry-After ends
}

/** Retry-After as seconds: a number or an HTTP date. 0 if there is none. */
function retryAfterSec(res: Response): number {
  const value = res.headers.get("retry-after");
  if (!value) return 0;
  const seconds = /^\d+$/.test(value.trim()) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return seconds > 0 ? Math.min(seconds, 3600) : 0;
}

export class RpcUnavailable extends Error {}

async function ethCall(env: Env, net: Net, to: Address, data: Hex): Promise<Hex> {
  const urls = [...new Set([env.RPC_URL, ...RPC_ENDPOINTS])].filter((u) => u && !u.startsWith("PASTE_"));
  const problems: string[] = [];
  let wait = 0;
  const first = net.rpcStart;

  for (let i = 0; i < urls.length; i++) {
    const index = (first + i) % urls.length;
    const url = urls[index]!;
    const host = new URL(url).host;
    if ((net.rpcBlocked[url] ?? 0) > net.nowSec) {
      problems.push(`${host}: waiting for Retry-After`);
      continue;
    }
    if (net.fetches >= SUBREQUEST_BUDGET) {
      problems.push("request budget for this run used up");
      break;
    }
    if (wait) await net.sleep(wait);

    let retryable = false;
    let after = 0;
    try {
      net.fetches += 1;
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
        signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
      });
      after = retryAfterSec(res);
      if (!res.ok) {
        retryable = res.status === 429 || res.status >= 500;
        problems.push(`${host}: http ${res.status}`);
      } else {
        const json = (await res.json()) as { result?: unknown; error?: { code?: number; message?: string } };
        if (json.error) {
          const message = String(json.error.message ?? "");
          retryable = json.error.code === -32016 || json.error.code === -32014 || /rate limit|too many/i.test(message);
          problems.push(`${host}: rpc error ${json.error.code} ${message.slice(0, 80)}`);
        } else if (typeof json.result === "string" && json.result.startsWith("0x")) {
          net.rpcStart = index;
          return json.result as Hex;
        } else {
          problems.push(`${host}: missing result`);
        }
      }
    } catch (e) {
      retryable = true; // timeout or network error
      problems.push(`${host}: ${e instanceof Error ? e.name : "error"}`);
    }

    if (after) {
      net.rpcBlocked[url] = net.nowSec + after;
      // Longer than the cron interval, so later runs have to know too.
      if (after > 60) await env.STATE.put(KV_RPC_BLOCKED, JSON.stringify(net.rpcBlocked), { expirationTtl: after });
    }
    wait = retryable ? BACKOFF_MS * 2 ** i + Math.floor(Math.random() * BACKOFF_MS) : 0;
  }
  throw new RpcUnavailable(problems.join("; "));
}

async function readLockCount(env: Env, net: Net, contract: Address): Promise<bigint> {
  const data = await ethCall(env, net, contract, encodeFunctionData({ abi: LOCKER_ABI, functionName: "lockCount" }));
  return decodeFunctionResult({ abi: LOCKER_ABI, functionName: "lockCount", data });
}

export function decodeLock(data: Hex): LockRecord {
  return decodeFunctionResult({ abi: LOCKER_ABI, functionName: "getLock", data });
}

async function readLock(env: Env, net: Net, contract: Address, id: bigint): Promise<LockRecord> {
  const data = await ethCall(
    env,
    net,
    contract,
    encodeFunctionData({ abi: LOCKER_ABI, functionName: "getLock", args: [id] }),
  );
  return decodeLock(data);
}

// Characters that could fake a new line or reorder the text on screen.
const UNPRINTABLE = /[\u0000-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/g;

export function cleanText(s: string, max: number): string {
  const flat = s.replace(UNPRINTABLE, " ").replace(/\s+/g, " ").trim();
  const chars = Array.from(flat); // by code point, so emoji are never split
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : flat;
}

/** name() or symbol() return data, cleaned and capped. null if it is unusable. */
export function parseText(data: Hex, max: number): string | null {
  try {
    // name() and symbol() share the same return encoding.
    const text = decodeFunctionResult({ abi: ERC20_ABI, functionName: "symbol", data }).trim();
    // Control characters or invalid UTF-8 mean this is not real token text.
    if (!text || text.includes("\uFFFD") || text.search(UNPRINTABLE) !== -1) return null;
    return cleanText(text, max) || null;
  } catch {
    return null; // the caller logs it
  }
}

export function parseDecimals(data: Hex): number | null {
  if (data.length !== 66) return null;
  const n = BigInt(data);
  return n <= BigInt(DECIMALS_MAX) ? Number(n) : null;
}

/** RPC failures throw. A token that reverts or answers nonsense gives null and is logged. */
async function readToken(env: Env, net: Net, token: Address): Promise<TokenInfo> {
  const calls = (["name", "symbol", "decimals"] as const).map((functionName) => ({
    target: token,
    allowFailure: true,
    callData: encodeFunctionData({ abi: ERC20_ABI, functionName }),
  }));
  // One batch of three calls.
  const data = await ethCall(
    env,
    net,
    MULTICALL3,
    encodeFunctionData({ abi: MULTICALL_ABI, functionName: "aggregate3", args: [calls] }),
  );
  const [nam, sym, dec] = decodeFunctionResult({ abi: MULTICALL_ABI, functionName: "aggregate3", data });
  const name = nam?.success ? parseText(nam.returnData, NAME_MAX) : null;
  const symbol = sym?.success ? parseText(sym.returnData, SYMBOL_MAX) : null;
  const decimals = dec?.success ? parseDecimals(dec.returnData) : null;
  if (name === null) console.log(`token ${token}: name() failed or unusable, using symbol`);
  if (symbol === null) console.log(`token ${token}: symbol() failed or unusable, using short address`);
  if (decimals === null) console.log(`token ${token}: decimals() failed or unusable, showing raw amount`);
  return { name, symbol, decimals };
}

function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500 || value.includes("missing.png")) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

/** Never throws: without a logo the alert goes out as text. */
async function findLogo(env: Env, net: Net, token: Address): Promise<string | null> {
  const key = `logo:${token.toLowerCase()}`;
  try {
    const cached = await env.STATE.get(key);
    if (cached !== null) return httpsUrl(cached);
    if (net.nowSec < Number((await env.STATE.get(KV_LOGO_COOLDOWN)) ?? 0)) return null;
    net.fetches += 1;
    const res = await fetch(`${LOGO_API}${token.toLowerCase()}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(LOGO_TIMEOUT_MS),
    });
    if (res.status === 429) {
      const pause = Math.max(60, retryAfterSec(res) || LOGO_COOLDOWN_DEFAULT);
      console.log(`logo lookup rate limited, skipping lookups for ${pause}s`);
      await env.STATE.put(KV_LOGO_COOLDOWN, String(net.nowSec + pause), { expirationTtl: pause });
      return null;
    }
    // 404 means the token is not listed. Anything else is temporary and must not be cached.
    if (!res.ok && res.status !== 404) {
      console.log(`logo lookup for ${token}: http ${res.status}, sending without logo`);
      return null;
    }
    const json = res.ok ? ((await res.json()) as { data?: { attributes?: { image_url?: unknown } } }) : null;
    const url = httpsUrl(json?.data?.attributes?.image_url);
    if (url === null) console.log(`logo lookup for ${token}: no logo found`);
    await env.STATE.put(key, url ?? "", { expirationTtl: url ? LOGO_FOUND_TTL : LOGO_NONE_TTL });
    return url;
  } catch (e) {
    console.log(`logo lookup for ${token} failed: ${e instanceof Error ? e.name : "error"}, sending without logo`);
    return null;
  }
}

export function shortAddr(a: string): string {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export function formatAmount(amount: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = amount / base;
  const full = decimals > 0 ? (amount % base).toString().padStart(decimals, "0") : "";
  let frac = full.slice(0, 4).replace(/0+$/, "");
  // A tiny amount must not read as zero.
  if (whole === 0n && !frac && amount > 0n) frac = full.replace(/0+$/, "");
  const wholeStr = whole.toLocaleString("en-US");
  return frac ? `${wholeStr}.${frac}` : wholeStr;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatUtc(ts: bigint): string {
  const d = new Date(Number(ts) * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hh}:${mm} UTC`;
}

export function formatIn(secondsFromNow: number): string {
  if (secondsFromNow <= 0) return "now";
  const days = Math.floor(secondsFromNow / 86400);
  return days >= 1 ? `in ${days}d` : "in &lt;1d";
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Outside a link, Telegram turns URLs, @names, #tags and /commands into links, but not inside <code>.
function plainUserText(s: string): string {
  return /[./:@#$\\]/.test(s) ? `<code>${esc(s)}</code>` : esc(s);
}

export function proofUrl(siteUrl: string, id: bigint): string {
  return `${siteUrl.replace(/\/+$/, "")}/proof/${id}`;
}

export function buildMessage(
  id: bigint,
  lock: LockRecord,
  token: TokenInfo,
  siteUrl: string,
  nowSec: number,
): string {
  const short = shortAddr(lock.token);
  const symbol = token.symbol ?? short;
  const name = token.name ?? symbol;
  const title = name === symbol ? name : `${name} (${symbol})`;
  const amount =
    token.decimals === null ? `${lock.amount} base units` : formatAmount(lock.amount, token.decimals);

  const lines = [
    `🔒 <b>New Lock #${id}</b>`,
    "",
    `<b>Token:</b> <a href="${EXPLORER_URL}/token/${lock.token}">${esc(title)}</a>`,
    `<b>CA:</b> <code>${lock.token}</code>`,
    `<b>Locked:</b> ${amount} ${plainUserText(symbol)}`,
    `<b>Unlocks:</b> ${formatUtc(lock.unlockTime)} · ${formatIn(Number(lock.unlockTime) - nowSec)}`,
    `<b>Wallet:</b> <a href="${EXPLORER_URL}/address/${lock.owner}">${shortAddr(lock.owner)}</a>`,
  ];
  // A lock can be settled before this run reaches it. Say so instead of implying it is still held.
  if (lock.burned) lines.push("<b>Status:</b> already burned");
  else if (lock.withdrawn) lines.push("<b>Status:</b> already withdrawn");
  lines.push("", `<a href="${esc(proofUrl(siteUrl, id))}">View proof on XLock</a>`);
  return lines.join("\n");
}

const QUOTES = /^["'`\u2018\u2019\u201C\u201D]+|["'`\u2018\u2019\u201C\u201D]+$/g;

/** Removes what copy and paste tends to add around a bot token. */
export function cleanToken(raw: unknown): string {
  let t = typeof raw === "string" ? raw : "";
  let before: string;
  do {
    before = t;
    t = t.replace(/^\uFEFF/, "").trim().replace(QUOTES, "").replace(/^bot(?=\d)/i, "");
  } while (t !== before);
  return t;
}

/** Everything that may be logged about a token. */
export function describeToken(raw: unknown) {
  const text = typeof raw === "string" ? raw : "";
  const clean = cleanToken(raw);
  return {
    type: typeof raw,
    rawLength: text.length,
    cleanLength: clean.length,
    shapeOk: /^\d{5,12}:[A-Za-z0-9_-]{30,}$/.test(clean),
    hasBOM: text.includes("\uFEFF"),
    hasSpace: /[^\S\uFEFF]/.test(text),
    hasQuote: /["'`\u2018\u2019\u201C\u201D]/.test(text),
    startsWithBot: /^[\s"'`\u2018\u2019\u201C\u201D]*bot/i.test(text),
  };
}

interface TelegramReply {
  ok?: boolean;
  error_code?: number;
  description?: string;
  parameters?: { retry_after?: number };
  result?: Record<string, unknown>;
}

/** null means no response. The error is never logged: it could contain the URL, which holds the token. */
async function telegramCall(net: Net, method: string, body: Record<string, unknown>): Promise<TelegramReply | null> {
  let res: Response;
  try {
    net.fetches += 1;
    res = await fetch(`https://api.telegram.org/bot${net.token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return null;
  }
  const reply = ((await res.json().catch(() => null)) ?? {}) as TelegramReply;
  return res.ok ? { ...reply, ok: true } : { ...reply, ok: false, error_code: reply.error_code ?? res.status };
}

const failure = (r: TelegramReply | null) =>
  r ? `error_code=${r.error_code} description=${r.description ?? ""}` : "no response";

/** Asks Telegram what is wrong with the token, the chat or the bot's rights. */
async function diagnose(env: Env, net: Net): Promise<void> {
  try {
    const last = Number((await env.STATE.get(KV_DIAG_AT)) ?? 0);
    if (net.nowSec - last < DIAG_EVERY) return;
    await env.STATE.put(KV_DIAG_AT, String(net.nowSec), { expirationTtl: DIAG_EVERY });

    console.log(`telegram diag token: ${JSON.stringify(describeToken(env.TELEGRAM_BOT_TOKEN))}`);
    console.log(
      "telegram diag meaning: 404 = token or URL malformed or empty, 401 = token revoked or wrong, " +
        "400 chat not found = chat id, 403 or 400 about rights = bot membership",
    );
    const me = await telegramCall(net, "getMe", {});
    console.log(`telegram diag getMe: ${me?.ok ? `ok=true username=${me.result?.username}` : `ok=false ${failure(me)}`}`);

    const chat = await telegramCall(net, "getChat", { chat_id: env.TELEGRAM_CHAT_ID });
    console.log(
      `telegram diag getChat: ${chat?.ok ? `ok=true type=${chat.result?.type} username=${chat.result?.username ?? "-"}` : `ok=false ${failure(chat)}`}`,
    );

    if (!me?.ok) return console.log("telegram diag getChatMember: skipped, getMe failed");
    const member = await telegramCall(net, "getChatMember", { chat_id: env.TELEGRAM_CHAT_ID, user_id: me.result?.id });
    console.log(
      `telegram diag getChatMember: ${member?.ok ? `ok=true status=${member.result?.status} can_post_messages=${member.result?.can_post_messages ?? "-"}` : `ok=false ${failure(member)}`}`,
    );
  } catch {
    console.log("telegram diag failed");
  }
}

type SendResult = "sent" | "refused" | "rate-limited" | "no-response";

async function telegram(env: Env, net: Net, method: string, body: Record<string, unknown>): Promise<SendResult> {
  const reply = await telegramCall(net, method, { chat_id: env.TELEGRAM_CHAT_ID, parse_mode: "HTML", ...body });
  if (reply?.ok) return "sent";
  console.log(`telegram ${method} failed: ${failure(reply)}`);
  if (!reply) return "no-response";
  if (reply.error_code === 429) {
    const pause = reply.parameters?.retry_after ?? 60;
    console.log(`telegram rate limit, not sending for ${pause}s`);
    await env.STATE.put(KV_TG_RETRY_AT, String(net.nowSec + pause), { expirationTtl: Math.max(60, pause) });
    return "rate-limited";
  }
  await diagnose(env, net);
  return "refused";
}

async function sendAlert(env: Env, net: Net, html: string, logo: string | null, previewUrl: string): Promise<boolean> {
  if (logo) {
    const photo = await telegram(env, net, "sendPhoto", { photo: logo, caption: `${html}\n${LOGO_CREDIT}` });
    if (photo === "sent") return true;
    // No response: the photo may have arrived. Rate limit: text would be refused too. Retry later.
    if (photo !== "refused") return false;
    console.log("photo refused, sending the same alert as text");
  }
  const text = await telegram(env, net, "sendMessage", {
    text: html,
    link_preview_options: { url: previewUrl, prefer_large_media: true },
  });
  return text === "sent";
}

function readConfig(env: Env): { contract: Address; startId: bigint } {
  const token = cleanToken(env.TELEGRAM_BOT_TOKEN);
  if (!token || token.startsWith("PASTE_")) throw new Error("config: TELEGRAM_BOT_TOKEN is not set");
  for (const key of ["TELEGRAM_CHAT_ID", "SITE_URL"] as const) {
    if (!env[key] || env[key].startsWith("PASTE_")) throw new Error(`config: ${key} is not set`);
  }
  if (!isAddress(env.CONTRACT_ADDRESS, { strict: false })) throw new Error("config: CONTRACT_ADDRESS is not an address");
  if (!/^\d+$/.test(env.START_ID ?? "")) throw new Error("config: START_ID must be a whole number");
  return { contract: getAddress(env.CONTRACT_ADDRESS), startId: BigInt(env.START_ID) };
}

export async function run(env: Env, nowSec = Math.floor(Date.now() / 1000), sleep = realSleep): Promise<string> {
  const { contract, startId } = readConfig(env);
  const shape = describeToken(env.TELEGRAM_BOT_TOKEN);
  if (!shape.shapeOk) console.log(`bot token looks wrong: ${JSON.stringify(shape)}`);

  const retryAt = Number((await env.STATE.get(KV_TG_RETRY_AT)) ?? 0);
  if (nowSec < retryAt) return `waiting for Telegram rate limit, ${retryAt - nowSec}s left`;

  const net: Net = {
    nowSec,
    sleep,
    token: cleanToken(env.TELEGRAM_BOT_TOKEN),
    fetches: 0,
    rpcStart: 0,
    rpcBlocked: JSON.parse((await env.STATE.get(KV_RPC_BLOCKED)) ?? "{}"),
  };
  try {
    return await announce(env, net, contract, startId);
  } catch (e) {
    if (!(e instanceof RpcUnavailable)) throw e;
    console.warn(`rpc unavailable, skipping this run: ${e.message}`);
    return "skipped: rpc unavailable";
  }
}

async function announce(env: Env, net: Net, contract: Address, startId: bigint): Promise<string> {
  const storedNext = await env.STATE.get(KV_NEXT_ID);
  const storedCount = await env.STATE.get(KV_LAST_COUNT);

  const count = await readLockCount(env, net, contract);

  const seen = [storedNext, storedCount].map((v) => BigInt(v ?? "0")).reduce((a, b) => (a > b ? a : b));
  if (count < seen) {
    throw new Error(`lockCount went down: now ${count}, seen ${seen}. Cursor not moved. Check RPC_URL and CONTRACT_ADDRESS.`);
  }
  // Written only when it grows, to stay well inside the KV write quota.
  if (count > BigInt(storedCount ?? "0")) await env.STATE.put(KV_LAST_COUNT, count.toString());

  // START_ID is a floor: ids below it are never announced, even if the cursor is reset.
  let next = BigInt(storedNext ?? "0");
  if (next < startId) next = startId;
  if (next >= count) return `up to date (lockCount ${count}, next ${next})`;

  const tokens = new Map<Address, TokenInfo>();
  const logos = new Map<Address, string | null>();
  let sent = 0;
  while (next < count && sent < MAX_PER_RUN) {
    if (net.fetches + LOCK_RESERVE > SUBREQUEST_BUDGET) {
      console.log("request budget for this run used up, the rest goes next run");
      break;
    }
    const lock = await readLock(env, net, contract, next);
    if (lock.owner === zeroAddress) {
      console.log(`lock ${next} not visible on this RPC node yet, retry next run`);
      break;
    }
    const token = tokens.get(lock.token) ?? (await readToken(env, net, lock.token));
    tokens.set(lock.token, token);

    let logo = logos.get(lock.token);
    if (logo === undefined) logos.set(lock.token, (logo = await findLogo(env, net, lock.token)));

    const html = buildMessage(next, lock, token, env.SITE_URL, net.nowSec);
    if (!(await sendAlert(env, net, html, logo, proofUrl(env.SITE_URL, next)))) break;
    next += 1n;
    await env.STATE.put(KV_NEXT_ID, next.toString());
    sent += 1;
  }
  return `sent ${sent}, next ${next}/${count}`;
}

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      run(env)
        .then((r) => console.log(r))
        .catch((e) => console.error("run error:", e instanceof Error ? e.message : String(e))),
    );
  },
  async fetch(): Promise<Response> {
    return new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
