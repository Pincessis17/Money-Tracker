import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

// Saves today's rates against the Mauritian rupee (MUR per 1 unit):
//  - MCB's board (AllRatesToday): every currency MCB lists, with its buy and sell prices
//  - market mid rates (fxfeed) for every currency fxfeed has, in one request, so people can add any currency.
//    If the one-request call fails, it falls back to fetching a core list one by one.
// Safe to call often: each source is only fetched when today's rows are missing or older than 3 hours.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const CORE = ["USD", "EUR", "GBP", "GHS", "ZAR", "NGN", "KES", "INR", "CAD", "AUD", "AED", "CNY", "XOF", "CHF", "JPY"];
const muDay = (d = new Date()) => new Date(d.getTime() + 4 * 3600e3).toISOString().slice(0, 10);
const okCode = (c: string) => /^[A-Z]{3}$/.test(c) && c !== "MUR";

async function mcbBoard(key: string) {
  const r = await fetch("https://allratestoday.com/api/v1/bank-rates/mu/mcbmu", { headers: { Authorization: "Bearer " + key } });
  if (!r.ok) throw new Error("allratestoday " + r.status);
  const j = await r.json();
  return (j.rates ?? []).filter((x: any) => okCode(String(x.ccy)) && Number(x.buy) > 0 && Number(x.sell) > 0);
}
// All market rates at once: 1 MUR = r units of X, so 1 X = 1/r MUR.
async function marketAll(key: string): Promise<Record<string, number>> {
  const r = await fetch(`https://api.fxfeed.io/v2/latest?api_key=${encodeURIComponent(key)}&base=MUR`);
  if (!r.ok) throw new Error("fxfeed all " + r.status);
  const j = await r.json();
  const rates = j?.rates ?? j?.data?.rates ?? j?.data ?? {};
  const out: Record<string, number> = {};
  for (const [c, v] of Object.entries(rates)) { const n = Number(v); if (okCode(c) && n > 0) out[c] = 1 / n; }
  if (Object.keys(out).length < 20) throw new Error("fxfeed all: only " + Object.keys(out).length + " rates");
  return out;
}
async function marketOne(key: string, ccy: string) {
  const r = await fetch(`https://api.fxfeed.io/v2/latest?api_key=${encodeURIComponent(key)}&base=${ccy}&currencies=MUR`);
  if (!r.ok) throw new Error("fxfeed " + r.status);
  const j = await r.json();
  const v = Number(j?.rates?.MUR ?? j?.data?.rates?.MUR ?? j?.data?.MUR);
  if (!(v > 0)) throw new Error("fxfeed: no MUR rate for " + ccy);
  return v;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const arKey = Deno.env.get("ALLRATES_API_KEY"), fxKey = Deno.env.get("FXFEED_API_KEY");
  let body: any = {}; try { body = await req.json(); } catch (_) {}
  const force = !!body.force;
  const day = muDay();
  const out: Record<string, unknown> = { day, missing_keys: [!arKey && "ALLRATES_API_KEY", !fxKey && "FXFEED_API_KEY"].filter(Boolean) };
  const { data: have } = await db.from("fx_rates").select("source, ccy, captured_at").eq("day", day);
  const freshRows = (src: string) => (have ?? []).filter((x) => x.source === src && Date.now() - new Date(x.captured_at).getTime() < 3 * 3600e3);

  if (arKey && (force || !freshRows("mcb").length)) {
    try {
      const rows = await mcbBoard(arKey);
      const now = new Date().toISOString();
      const { error } = await db.from("fx_rates").upsert(rows.map((x: any) => ({ day, ccy: x.ccy, source: "mcb", buy: x.buy, sell: x.sell, mid: x.mid ?? (Number(x.buy) + Number(x.sell)) / 2, official: x.official, captured_at: now })));
      if (error) throw error;
      out.mcb = rows.length;
    } catch (e) { out.mcb_error = String(e); console.error(e); }
  }
  if (fxKey && (force || freshRows("market").length < 30)) {
    const now = new Date().toISOString();
    try {
      const all = await marketAll(fxKey);
      const { error } = await db.from("fx_rates").upsert(Object.entries(all).map(([ccy, mid]) => ({ day, ccy, source: "market", mid, captured_at: now })));
      if (error) throw error;
      out.market = Object.keys(all).length;
    } catch (e) {
      out.market_all_error = String(e);
      const got: Record<string, number> = {}, errs: string[] = [];
      for (const ccy of CORE) {
        try {
          const v = await marketOne(fxKey, ccy);
          const { error } = await db.from("fx_rates").upsert({ day, ccy, source: "market", mid: v, captured_at: now });
          if (error) throw error;
          got[ccy] = v;
        } catch (e2) { errs.push(String(e2)); }
      }
      out.market = Object.keys(got).length; if (errs.length) out.market_errors = errs.slice(0, 5);
    }
  }
  return json(out);
});
