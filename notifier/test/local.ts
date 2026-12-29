// Runs the real scheduled handler twice against in-memory mocks and prints the alerts.
import worker from "../src/index.ts";
import { makeLock, setup } from "./mocks.ts";

const { env, state } = setup({ locks: 3 });

async function tick() {
  const waiting: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void waiting.push(p) } as unknown as ExecutionContext;
  await worker.scheduled({} as ScheduledController, env, ctx);
  await Promise.all(waiting);
}

await tick();
state.locks.push(makeLock({ label: "<b>hi</b> https://example.com", amount: 5n * 10n ** 18n }));
await tick();

for (const m of state.sent) console.log(`\n--- message ---\n${m.text}`);
console.log(`\nTelegram calls: ${state.telegramMethods.join(", ")}; logo lookups: ${state.logoCalls}`);
console.log(`\ncursor next_id = ${state.kv.get("next_id")}`);
