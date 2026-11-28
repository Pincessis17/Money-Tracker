// Deletes the signed-in person's account and everything that belongs to it:
// every row in every table, their receipt photos, and finally the login itself.
// Only ever acts on the person whose login token came with the request.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const TABLES = ["transactions", "plans", "fx_holdings", "fx_tracker", "lists", "rate_alerts", "push_subs", "settings", "vault"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: ue } = await admin.auth.getUser(token);
  if (ue || !u?.user) return json({ error: "not signed in" }, 401);
  let body: any = {}; try { body = await req.json(); } catch (_) {}
  if (body.confirm !== "DELETE") return json({ error: "confirmation missing" }, 400);
  const uid = u.user.id;
  try {
    // Receipt photos are kept under "<user id>/".
    for (let i = 0; i < 50; i++) {
      const { data: files } = await admin.storage.from("receipts").list(uid, { limit: 100 });
      if (!files || !files.length) break;
      await admin.storage.from("receipts").remove(files.map(f => uid + "/" + f.name));
    }
    for (const t of TABLES) { const { error } = await admin.from(t).delete().eq("user_id", uid); if (error) throw new Error(t + ": " + error.message); }
    const { error: de } = await admin.auth.admin.deleteUser(uid);
    if (de) throw de;
    return json({ deleted: true });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
