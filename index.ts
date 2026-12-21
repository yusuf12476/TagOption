// TagOption price feed: writes one tick per second into price_ticks.
// Called every minute by pg_cron. Each call runs for about 55 seconds.
//
// Assets:
//   BTC       real price from Binance's public API
//   V10, V25  simulated on the server (no public feed for synthetic indices)
//   EUR       simulated on the server around 1.0892 (no real feed yet)
//
// Required secrets (set with: supabase secrets set NAME=value):
//   FEED_SECRET   must match the x-feed-secret header in supabase-prices.sql
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from "npm:@supabase/supabase-js@2";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const FEED_SECRET = Deno.env.get("FEED_SECRET") ?? "";
const RUN_MS = 55_000;
const TICK_MS = 1_000;

const DECIMALS: Record<string, number> = { V10: 2, V25: 2, BTC: 2, EUR: 5 };
const STEP: Record<string, number> = { V10: 0.35, V25: 1.1, EUR: 0.0003 };
const START: Record<string, number> = { V10: 1000, V25: 2500, EUR: 1.0892 };

async function lastPrices(): Promise<Record<string, number>> {
  const { data } = await supabase
    .from("price_ticks")
    .select("asset,price,ts")
    .order("ts", { ascending: false })
    .limit(50);
  const out: Record<string, number> = {};
  for (const r of data ?? []) {
    if (!(r.asset in out)) out[r.asset] = Number(r.price);
  }
  return out;
}

async function fetchBTC(): Promise<number | null> {
  try {
    const r = await fetch("https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT");
    if (!r.ok) return null;
    const j = await r.json();
    const p = Number(j.price);
    return p > 0 ? p : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (!FEED_SECRET || req.headers.get("x-feed-secret") !== FEED_SECRET) {
    return new Response("Forbidden", { status: 403 });
  }

  const last = await lastPrices();
  const sim: Record<string, number> = {};
  for (const a of Object.keys(STEP)) sim[a] = last[a] ?? START[a];

  const started = Date.now();
  let ticks = 0;

  while (Date.now() - started < RUN_MS) {
    const rows: { asset: string; price: number }[] = [];

    for (const a of Object.keys(STEP)) {
      sim[a] = Math.max(sim[a] + (Math.random() - 0.5) * 2 * STEP[a], 0.00001);
      rows.push({ asset: a, price: Number(sim[a].toFixed(DECIMALS[a])) });
    }

    const btc = await fetchBTC();
    if (btc !== null) rows.push({ asset: "BTC", price: Number(btc.toFixed(2)) });

    const { error } = await supabase.from("price_ticks").insert(rows);
    if (error) {
      return new Response(JSON.stringify({ error: error.message, ticks }), {
        status: 500,
        headers: { "content-type": "application/json" },
      });
    }

    ticks++;
    await new Promise((r) => setTimeout(r, TICK_MS));
  }

  return new Response(JSON.stringify({ ticks }), {
    headers: { "content-type": "application/json" },
  });
});
