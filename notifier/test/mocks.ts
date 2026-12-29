// In-memory RPC, Telegram and KV. Any other URL is an error, so no test can reach the network.
import {
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionResult,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { ERC20_ABI, LOCKER_ABI, MULTICALL3, MULTICALL_ABI, RPC_ENDPOINTS, type Env, type LockRecord } from "../src/index.ts";

export const CONTRACT: Address = "0x86c888762623c3BC26441f8C8Eb943C56A5DDe33";
export const OWNER: Address = "0x1111111111111111111111111111111111111111";
export const TOKEN: Address = "0x2222222222222222222222222222222222222222";

export interface MockToken {
  name?: string; // undefined = revert
  symbol?: string | Hex; // undefined = revert; rawSymbol = return the bytes as they are
  rawSymbol?: Hex;
  decimals?: number; // undefined = revert
}

export function makeLock(over: Partial<LockRecord> = {}): LockRecord {
  return {
    owner: OWNER,
    token: TOKEN,
    amount: 1_234_500_000_000_000_000_000n,
    unlockTime: 1_830_000_000n,
    burned: false,
    withdrawn: false,
    label: "Team Tokens",
    ...over,
  };
}

export const FAKE_TOKEN = "123456789:FAKE_token_for_tests_only_000000000";

export function setup(opts: { locks?: number; env?: Partial<Env> } = {}) {
  const state = {
    locks: Array.from({ length: opts.locks ?? 0 }, () => makeLock()),
    countOverride: null as bigint | null,
    tokens: new Map<string, MockToken>([[TOKEN.toLowerCase(), { name: "Test Token", symbol: "TEST", decimals: 18 }]]),
    rpcDown: false,
    rpcFail: new Map<string, () => Response>(), // per endpoint; may throw
    rpcUrls: [] as string[],
    sleeps: [] as number[],
    retryAfter: undefined as number | undefined, // parameters.retry_after on failed Telegram calls
    description: "mock failure",
    telegramUrls: [] as string[],
    logoRetryAfter: undefined as number | undefined,
    fetches: 0,
    telegramStatus: [] as number[], // statuses for the next sends; empty = 200
    telegramThrows: false,
    refusePhoto: false,
    photos: [] as { chat_id: string; photo: string; caption: string }[], // accepted sendPhoto calls
    logo: "https://img.mock/logo.png" as string | null,
    logoStatus: 200,
    logoThrows: false,
    logoCalls: 0,
    telegramMethods: [] as string[],
    // every delivered alert, photo or text; for photos `text` is the caption
    sent: [] as { chat_id: string; text: string; link_preview_options?: { url: string } }[],
    rpcMethods: [] as string[],
    kv: new Map<string, string>(),
  };

  const STATE = {
    get: async (k: string) => state.kv.get(k) ?? null,
    put: async (k: string, v: string) => void state.kv.set(k, v),
  } as unknown as KVNamespace;

  const env: Env = {
    STATE,
    TELEGRAM_CHAT_ID: "-100000",
    CONTRACT_ADDRESS: CONTRACT,
    SITE_URL: "https://xlock.finance",
    START_ID: "2",
    RPC_URL: "https://rpc.xlayer.tech",
    TELEGRAM_BOT_TOKEN: FAKE_TOKEN,
    ...opts.env,
  };

  function answer(to: string, data: Hex): Hex {
    if (to.toLowerCase() === CONTRACT.toLowerCase()) {
      const call = decodeFunctionData({ abi: LOCKER_ABI, data });
      if (call.functionName === "lockCount") {
        const count = state.countOverride ?? BigInt(state.locks.length);
        return encodeFunctionResult({ abi: LOCKER_ABI, functionName: "lockCount", result: count });
      }
      const lock =
        state.locks[Number(call.args![0])] ??
        makeLock({ owner: zeroAddress, token: zeroAddress, amount: 0n, unlockTime: 0n, label: "" });
      return encodeFunctionResult({ abi: LOCKER_ABI, functionName: "getLock", result: lock });
    }
    if (to.toLowerCase() === MULTICALL3.toLowerCase()) {
      const [calls] = decodeFunctionData({ abi: MULTICALL_ABI, data }).args as unknown as [
        { target: Address; callData: Hex }[],
      ];
      const result = calls.map((c) => {
        const token = state.tokens.get(c.target.toLowerCase());
        const fn = decodeFunctionData({ abi: ERC20_ABI, data: c.callData }).functionName;
        if (fn === "name") {
          if (token?.name === undefined) return { success: false, returnData: "0x" as Hex };
          return { success: true, returnData: encodeAbiParameters([{ type: "string" }], [token.name]) };
        }
        if (fn === "symbol") {
          if (token?.rawSymbol) return { success: true, returnData: token.rawSymbol };
          if (token?.symbol === undefined) return { success: false, returnData: "0x" as Hex };
          return { success: true, returnData: encodeAbiParameters([{ type: "string" }], [token.symbol]) };
        }
        if (token?.decimals === undefined) return { success: false, returnData: "0x" as Hex };
        return { success: true, returnData: encodeAbiParameters([{ type: "uint256" }], [BigInt(token.decimals)]) };
      });
      return encodeFunctionResult({ abi: MULTICALL_ABI, functionName: "aggregate3", result });
    }
    throw new Error(`unexpected eth_call to ${to}`);
  }

  const sleep = async (ms: number) => void state.sleeps.push(ms);

  globalThis.fetch = (async (url: string, init: { body: string }) => {
    state.fetches += 1;
    if (url.startsWith("https://api.geckoterminal.com/")) {
      state.logoCalls += 1;
      if (state.logoThrows) throw new DOMException("timed out", "TimeoutError");
      const headers: Record<string, string> = {};
      if (state.logoRetryAfter !== undefined) headers["retry-after"] = String(state.logoRetryAfter);
      return Response.json({ data: { attributes: { image_url: state.logo } } }, { status: state.logoStatus, headers });
    }
    const body = JSON.parse(init.body);
    if (RPC_ENDPOINTS.includes(url)) {
      state.rpcMethods.push(body.method);
      state.rpcUrls.push(url);
      if (state.rpcDown) return new Response("busy", { status: 503 });
      const fail = state.rpcFail.get(url);
      if (fail) return fail();
      return Response.json({ jsonrpc: "2.0", id: 1, result: answer(body.params[0].to, body.params[0].data) });
    }
    if (url.startsWith("https://api.telegram.org/")) {
      const method = url.split("/").pop()!;
      state.telegramMethods.push(method);
      state.telegramUrls.push(url);
      if (state.telegramThrows) throw new Error(`network error for ${url}`);
      if (method === "getMe") return Response.json({ ok: true, result: { id: 42, username: "xlock_bot" } });
      if (method === "getChat") return Response.json({ ok: true, result: { type: "channel", username: "xlock" } });
      if (method === "getChatMember") {
        return Response.json({ ok: true, result: { status: "administrator", can_post_messages: true } });
      }
      const status = method === "sendPhoto" && state.refusePhoto ? 400 : (state.telegramStatus.shift() ?? 200);
      if (status === 200) {
        if (method === "sendPhoto") state.photos.push(body);
        state.sent.push(method === "sendPhoto" ? { chat_id: body.chat_id, text: body.caption } : body);
      }
      if (status === 200) return Response.json({ ok: true });
      const parameters = state.retryAfter === undefined ? undefined : { retry_after: state.retryAfter };
      return Response.json({ ok: false, error_code: status, description: state.description, parameters }, { status });
    }
    throw new Error(`unexpected url ${url}`);
  }) as typeof fetch;

  return { env, state, sleep };
}
