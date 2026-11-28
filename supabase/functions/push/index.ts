// Daily reminders for My Money.
// GET  -> the public key phones need to sign up for notifications (made once, kept in app_keys).
// POST -> run by the scheduler every 15 minutes:
//   1. sends "Did you spend anything today?" to each phone whose chosen time has passed today,
//      at most once a day, and not if they already added something today;
//   2. checks rate alerts ("tell me when 1 USD is above Rs 48") against today's rates, once each;
//   3. sends reminders people set (a bill coming up, money lent or borrowed) from 09:00 their time;
//   4. on the 1st, from 09:00, says last month's recap is ready.
// Nothing about anyone's money is read or sent.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const ALERT: Record<string, (c: string, now: string, op: string, v: string) => string> = {
  en: (c, now, op, v) => `1 ${c} is now ${now}, ${op === "above" ? "above" : "below"} your ${v}.`,
  fr: (c, now, op, v) => `1 ${c} vaut maintenant ${now}, ${op === "above" ? "au-dessus de" : "en dessous de"} vos ${v}.`,
  mfe: (c, now, op, v) => `1 ${c} aster vo ${now}, ${op === "above" ? "plis ki" : "mwins ki"} ou ${v}.`,
};
const SYM: Record<string, string> = { MUR: "Rs", USD: "$", EUR: "€", GBP: "£", GHS: "GH₵", ZAR: "R", NGN: "₦", KES: "KSh", INR: "₹" };
const fmt = (v: number, c: string) => (SYM[c] ? SYM[c] + (SYM[c].length > 1 ? " " : "") : c + " ") + v.toFixed(v >= 100 ? 2 : v >= 1 ? 3 : 4);

// Today's price of 1 unit of each currency in rupees: MCB's middle price where MCB lists it, else the market rate.
async function murRates() {
  const since = new Date(Date.now() - 3 * 86400e3).toISOString().slice(0, 10);
  const { data } = await db.from("fx_rates").select("day, ccy, source, mid").gte("day", since).order("day", { ascending: true });
  const out: Record<string, number> = { MUR: 1 }, mcb: Record<string, number> = {};
  for (const r of data || []) { if (r.source === "mcb") mcb[r.ccy] = Number(r.mid); else out[r.ccy] = Number(r.mid); }
  return { ...out, ...mcb };
}

// Reminder texts carry no names or amounts: those stay encrypted on the phone.
const JOB: Record<string, (kind: string, days: number) => string> = {
  en: (k, d) => k === "debt" ? "A reminder you set about money lent or borrowed is due today." : d === 0 ? "You have a bill due today. Tap to see it." : d === 1 ? "You have a bill due tomorrow. Tap to see it." : `You have a bill due in ${d} days. Tap to see it.`,
  fr: (k, d) => k === "debt" ? "Un rappel que vous avez créé pour un prêt ou une dette arrive aujourd'hui." : d === 0 ? "Vous avez une facture à payer aujourd'hui." : d === 1 ? "Vous avez une facture à payer demain." : `Vous avez une facture à payer dans ${d} jours.`,
  mfe: (k, d) => k === "debt" ? "Enn rapel ki ou finn met lor larzan prete ouswa anprinte li pou azordi." : d === 0 ? "Ou ena enn bill pou pey azordi." : d === 1 ? "Ou ena enn bill pou pey demin." : `Ou ena enn bill pou pey dan ${d} zour.`,
};
const RECAP: Record<string, (m: string) => { title: string; body: string }> = {
  en: m => ({ title: `Your ${m} recap is ready 🎉`, body: "See where your money went last month." }),
  fr: m => ({ title: `Votre bilan de ${m} est prêt 🎉`, body: "Voyez où est passé votre argent le mois dernier." }),
  mfe: m => ({ title: `Ou rezime ${m} pare 🎉`, body: "Get kot ou larzan finn ale mwa pase." }),
};
const lastMonthName = (date: string, lang: string) => { const [y, m] = date.split("-").map(Number); return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "fr-FR", { month: "long" }).format(new Date(Date.UTC(y, m - 2, 15))); };

const TEXT: Record<string, { title: string; body: string }> = {
  en: { title: "My Money", body: "Did you spend anything today? Tap to add it." },
  fr: { title: "My Money", body: "Avez-vous dépensé quelque chose aujourd'hui ? Touchez pour l'ajouter." },
  mfe: { title: "My Money", body: "Eski ou finn depans kiksoz azordi? Tap pou azout li." },
};

async function keys() {
  const { data } = await db.from("app_keys").select("public_key, private_key").eq("name", "vapid").maybeSingle();
  if (data) return data;
  const k = webpush.generateVAPIDKeys();
  await db.from("app_keys").upsert({ name: "vapid", public_key: k.publicKey, private_key: k.privateKey }, { onConflict: "name", ignoreDuplicates: true });
  const again = await db.from("app_keys").select("public_key, private_key").eq("name", "vapid").single();
  return again.data!;
}

// The phone's own clock: date and HH:MM in its time zone.
function localNow(tz: string) {
  let zone = tz; try { new Intl.DateTimeFormat("en-GB", { timeZone: zone }); } catch { zone = "Indian/Mauritius"; }
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const k = await keys();
    if (req.method === "GET") return json({ publicKey: k.public_key });

    webpush.setVapidDetails("mailto:addaiprincessnhyira@gmail.com", k.public_key, k.private_key);
    const { data: subs, error } = await db.from("push_subs").select("*");
    if (error) throw error;
    let sent = 0, removed = 0, alerted = 0;
    const send = async (s: any, payload: unknown) => {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 12 * 3600 }); return true; }
      catch (e) { const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) { await db.from("push_subs").delete().eq("id", s.id); removed++; } return false; }
    };

    // Rate alerts.
    const { data: alerts } = await db.from("rate_alerts").select("*").is("fired_at", null);
    if (alerts && alerts.length) {
      const R = await murRates();
      for (const a of alerts) {
        const c = R[a.ccy], h = R[a.home]; if (!(c > 0 && h > 0)) continue;
        const now = c / h, hit = a.op === "above" ? now >= Number(a.value) : now <= Number(a.value);
        if (!hit) continue;
        const mine = (subs || []).filter(s => s.user_id === a.user_id);
        const lang = ALERT[a.lang] ? a.lang : "en";
        for (const s of mine) await send(s, { title: "My Money · " + a.ccy, body: ALERT[lang](a.ccy, fmt(now, a.home), a.op, fmt(Number(a.value), a.home)), url: "./?tab=rates", tag: "alert-" + a.id });
        await db.from("rate_alerts").update({ fired_at: new Date().toISOString(), fired_value: now }).eq("id", a.id);
        alerted++;
      }
    }

    // Reminders people set.
    let jobsSent = 0;
    const { data: jobs } = await db.from("push_jobs").select("*").is("sent_at", null);
    for (const j of jobs || []) {
      const mine = (subs || []).filter(s => s.user_id === j.user_id); if (!mine.length) continue;
      const now = localNow(mine[0].tz);
      if (j.send_on > now.date || now.time < "09:00") continue;
      for (const s of mine) { const lang = JOB[s.lang] ? s.lang : "en"; await send(s, { title: "My Money", body: JOB[lang](j.kind, j.days), url: "./?tab=plans", tag: "job-" + j.id }); }
      await db.from("push_jobs").update({ sent_at: new Date().toISOString() }).eq("id", j.id);
      jobsSent++;
    }
    // Monthly recap ready.
    let recaps = 0;
    for (const s of subs || []) {
      const now = localNow(s.tz), month = now.date.slice(0, 7);
      if (now.date.slice(8) !== "01" || now.time < "09:00" || s.last_recap === month) continue;
      const lang = RECAP[s.lang] ? s.lang : "en", t = RECAP[lang](lastMonthName(now.date, lang));
      await send(s, { title: t.title, body: t.body, url: "./?recap=1", tag: "recap-" + month });
      await db.from("push_subs").update({ last_recap: month }).eq("id", s.id);
      recaps++;
    }

    for (const s of subs || []) {
      if (s.daily === false) continue;
      const now = localNow(s.tz);
      if (now.time < s.remind_at || s.last_sent === now.date || s.last_active === now.date) continue;
      const t = TEXT[s.lang] || TEXT.en;
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: t.title, body: t.body, url: "./?add=expense", tag: "daily-reminder" }), { TTL: 6 * 3600 });
        sent++;
        await db.from("push_subs").update({ last_sent: now.date }).eq("id", s.id);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) { await db.from("push_subs").delete().eq("id", s.id); removed++; }
        else await db.from("push_subs").update({ last_sent: now.date }).eq("id", s.id); // don't retry all day
      }
    }
    return json({ checked: subs?.length || 0, sent, removed, alerted, jobsSent, recaps });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
