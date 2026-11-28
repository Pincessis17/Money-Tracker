// Once a day: emails the developer a short summary of errors people's phones reported,
// grouped by error. Uses Brevo's email API with the BREVO_API_KEY secret; does nothing without it.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const TO = "addaiprincessnhyira@gmail.com";
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const esc = (s: string) => String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

Deno.serve(async () => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  // Keys pasted from a web page can carry invisible spaces or line breaks: keep only plain printable characters.
  const key = (Deno.env.get("BREVO_API_KEY") || "").replace(/[^\x21-\x7E]/g, "");
  const { data: rows, error } = await db.from("error_reports").select("*").eq("emailed", false).order("created_at", { ascending: true }).limit(2000);
  if (error) return json({ error: error.message }, 500);
  if (!rows || !rows.length) return json({ sent: false, reason: "no new errors" });
  const raw = Deno.env.get("BREVO_API_KEY") || "";
  // Describe the key without revealing it, so a wrong paste can be spotted.
  const shape = { length: raw.length, plain: key.length, looksLikeApiKey: key.startsWith("xkeysib-"), looksLikeSmtpKey: key.startsWith("xsmtpsib-") };
  if (!key) return json({ sent: false, reason: "BREVO_API_KEY not set", waiting: rows.length, shape });

  const groups = new Map<string, { message: string; place: string; n: number; devices: Set<string>; versions: Set<string>; last: string }>();
  for (const r of rows) {
    const k = r.message + "|" + (r.place || "");
    const g = groups.get(k) || { message: r.message, place: r.place || "", n: 0, devices: new Set(), versions: new Set(), last: r.created_at };
    g.n++; if (r.device) g.devices.add(r.device); if (r.version) g.versions.add(r.version); g.last = r.created_at;
    groups.set(k, g);
  }
  const list = [...groups.values()].sort((a, b) => b.n - a.n);
  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px">
    <h2 style="margin:0 0 4px">${list.length} problem${list.length === 1 ? "" : "s"} in My Money</h2>
    <p style="color:#5B7268;margin:0 0 16px">${rows.length} report${rows.length === 1 ? "" : "s"} since the last email. No names, emails or amounts are ever included.</p>
    ${list.map(g => `<div style="background:#F3F7F5;border-radius:12px;padding:12px 14px;margin-bottom:10px">
      <b>${esc(g.message)}</b><br><span style="color:#5B7268;font-size:13px">${g.n} time${g.n === 1 ? "" : "s"} · ${esc([...g.devices].slice(0, 4).join(", "))} · v${esc([...g.versions].join(", v"))}</span>
      ${g.place ? `<br><code style="font-size:12px;color:#5B7268">${esc(g.place)}</code>` : ""}</div>`).join("")}
  </div>`;
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST", headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: "My Money", email: TO }, to: [{ email: TO }], subject: `My Money: ${list.length} problem${list.length === 1 ? "" : "s"} reported`, htmlContent: html }),
  });
  if (!r.ok) return json({ sent: false, reason: "brevo " + r.status, detail: (await r.text()).slice(0, 200), shape }, 502);
  await db.from("error_reports").update({ emailed: true }).in("id", rows.map(x => x.id));
  // Keep the table small: forget emailed reports after 30 days.
  await db.from("error_reports").delete().eq("emailed", true).lt("created_at", new Date(Date.now() - 30 * 86400e3).toISOString());
  return json({ sent: true, problems: list.length, reports: rows.length });
});
