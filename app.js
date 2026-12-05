(() => {
  const $ = (id) => document.getElementById(id);
  // When a request fails: if the phone has internet, the problem is our server (maybe waking up), not their connection.
  function netMsg() {
    const t = (window.I18N && I18N.t) ? I18N.t : (x => x);
    return navigator.onLine === false
      ? t("No internet connection. Try again when you're online.")
      : t("Can't reach the server right now. It may be waking up, so try again in a minute.");
  }
  const clone = (o) => (typeof structuredClone === "function" ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
  const sb = window.supabase.createClient(APP_CONFIG.supabaseUrl, APP_CONFIG.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  const PALETTE = ["#C4677A","#3F7E5C","#4C7BF4","#A8702E","#7E5A9E","#2C8A92","#B5487A","#5E7A24","#8A5A3C","#4A6378","#C0602A","#3D9970","#8E5BB0"];
  const DEFAULTS = {
    currency: "Rs",
    expenseCats: ["Groceries","Transport","Bills & phone","Savings","Rent & housing","Other"],
    catsV: 1,
    incomeCats: ["Job / salary","Allowance","Freelance","Business","Gift","Other"],
    budgets: {},
    name: "", theme: "emerald", avatar: "girl", skin: "brown", home: guessHome()
  };
  // A new account starts in the money of the place the phone is set to: rupees in Mauritius, cedis in Ghana, pounds in the UK.
  // It can be changed in Settings. Accounts that already exist keep theirs.
  function guessHome() {
    const TZ = { "Indian/Mauritius": "MU", "Africa/Accra": "GH", "Africa/Lagos": "NG", "Africa/Nairobi": "KE", "Africa/Johannesburg": "ZA", "Europe/London": "GB", "Indian/Reunion": "RE",
      "Indian/Mayotte": "YT", "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Asia/Dubai": "AE", "Indian/Antananarivo": "MG", "Indian/Mahe": "SC", "Africa/Kigali": "RW", "Africa/Kampala": "UG",
      "Africa/Dar_es_Salaam": "TZ", "Africa/Abidjan": "CI", "Africa/Dakar": "SN", "Africa/Harare": "ZW", "Africa/Lusaka": "ZM", "Africa/Cairo": "EG", "Africa/Casablanca": "MA", "Europe/Paris": "FR",
      "Europe/Dublin": "IE", "Europe/Berlin": "DE", "Europe/Brussels": "BE", "Europe/Amsterdam": "NL", "Europe/Madrid": "ES", "Europe/Rome": "IT", "Europe/Lisbon": "PT", "Europe/Zurich": "CH",
      "America/Toronto": "CA", "Australia/Sydney": "AU", "Australia/Melbourne": "AU", "Asia/Shanghai": "CN", "Asia/Tokyo": "JP" };
    const EUR = "FR DE IT ES PT NL BE IE AT FI GR LU RE YT MQ GP GF SK SI EE LV LT MT CY HR";
    const REG = { MU: "MUR", GH: "GHS", NG: "NGN", KE: "KES", ZA: "ZAR", GB: "GBP", US: "USD", CA: "CAD", AU: "AUD", IN: "INR", AE: "AED", CH: "CHF", CN: "CNY", JP: "JPY",
      MG: "MGA", SC: "SCR", RW: "RWF", UG: "UGX", TZ: "TZS", ZW: "USD", ZM: "ZMW", EG: "EGP", MA: "MAD", CI: "XOF", SN: "XOF", BJ: "XOF", TG: "XOF", ML: "XOF", BF: "XOF", NE: "XOF" };
    let r = "";
    try { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone; r = TZ[tz] || ""; if (!r && /^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix)/.test(tz)) r = "US"; } catch (_) {}
    if (!r) try { r = new Intl.Locale(navigator.language || "en").maximize().region || ""; } catch (_) {}
    if (EUR.split(" ").includes(r)) return "EUR";
    return REG[r] || "MUR";
  }
  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  const st = { jOpen: new Set(), jOpenFor: null, moves: [], debts: [], goals: [], lists: [], track: [], holds: [], fx: [], fxTried: false, user: null, txs: [], plans: [], showDone: false, settings: clone(DEFAULTS), hasSettingsRow: false, month: ym(new Date()), filter: "all", q: "" };

  function ym(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
  function today() { const d = new Date(); return ym(d) + "-" + String(d.getDate()).padStart(2, "0"); }
  function shiftMonth(m, n) { const [y, mo] = m.split("-").map(Number); return ym(new Date(y, mo - 1 + n, 1)); }
  function monthName(m, long) { const [y, mo] = m.split("-").map(Number); return new Date(y, mo - 1, 1).toLocaleDateString("en-GB", { month: long ? "long" : "short" }) + " " + y; }
  function money(n) { return (st.settings.currency || "Rs") + " " + (Math.round(n * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function shortMoney(n) { if (n >= 1e6) return (n/1e6).toFixed(1).replace(/\.0$/,"") + "M"; if (n >= 1e3) return (n/1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/,"") + "k"; return String(Math.round(n)); }
  function plural(n) { return n + (n === 1 ? " entry" : " entries"); }
  function catColor(name, type) {
    const list = type === "income" ? st.settings.incomeCats : st.settings.expenseCats;
    let i = list.indexOf(name);
    if (i < 0) { i = 0; for (const c of name) i = (i * 31 + c.charCodeAt(0)) >>> 0; }
    return PALETTE[(i + (type === "income" ? 1 : 0)) % PALETTE.length];
  }
  function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }
  function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2400); }
  /* ---------- error reports (on unless switched off; no personal data) ---------- */
  const APP_VER = ((document.querySelector('script[src*="app.js"]') || {}).src || "").replace(/.*[?&]v=(\d+).*/, "$1") || "?";
  function deviceName() {
    const u = navigator.userAgent, os = /iPhone|iPad/.test(u) ? "iPhone" : /Android/.test(u) ? "Android" : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "Other";
    const br = /EdgA?\//.test(u) ? "Edge" : /SamsungBrowser/.test(u) ? "Samsung" : /CriOS|Chrome\//.test(u) ? "Chrome" : /FxiOS|Firefox/.test(u) ? "Firefox" : /Safari/.test(u) ? "Safari" : "Browser";
    return os + ", " + br + (matchMedia("(display-mode: standalone)").matches ? " (app)" : "");
  }
  // Strip anything that might be personal: emails, long numbers, quoted text.
  const scrub = m => String(m || "").replace(/\S+@\S+/g, "[email]").replace(/\d[\d.,]{3,}/g, "[n]").replace(/"[^"]{0,80}"/g, '"…"').slice(0, 300);
  const errSent = new Set();
  function reportError(msg, place) {
    try {
      if (localStorage.getItem("mm-errs") === "0" || errSent.size >= 5) return;
      const m = scrub(msg); if (!m || errSent.has(m) || /ResizeObserver|Script error\.?$|AbortError|NetworkError|Failed to fetch|Load failed/i.test(m)) return;
      errSent.add(m);
      sb.from("error_reports").insert({ message: m, place: String(place || "").replace(/^.*\//, "").slice(0, 200), version: APP_VER, device: deviceName() }).then(() => {}, () => {});
    } catch (_) {}
  }
  window.addEventListener("error", e => { reportError(e.message, (e.filename || "") + ":" + (e.lineno || "") + ":" + (e.colno || "")); if (!appReady) heal("start-up error"); });
  // A phone can end up with files from two releases (an update caught halfway, or an old saved copy).
  // Then the app clears its saved copies and loads again, at most once every 2 minutes.
  const BUILD = "91"; // set by tools/bump.sh
  let appReady = false;
  function heal(why) {
    try {
      if (Date.now() - Number(sessionStorage.getItem("mm-heal") || 0) < 120000) return false;
      sessionStorage.setItem("mm-heal", String(Date.now()));
      reportError("Self-repair: " + why, "start-up");
      const go = () => location.reload();
      setTimeout(() => (window.caches ? caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))) : Promise.resolve()).then(go, go), 300);
      return true;
    } catch (_) { location.reload(); return true; }
  }
  if (APP_VER !== "?" && APP_VER !== BUILD && heal("mixed files, page v" + APP_VER + " with app v" + BUILD)) return;
  window.addEventListener("unhandledrejection", e => { const r = e.reason || {}; reportError(r.message || String(r), (String(r.stack || "").split("\n")[1] || "").trim()); });

  function banner(msg) { const b = $("banner"); b.textContent = msg || ""; b.classList.toggle("show", !!msg); }

  /* ---------- language ---------- */
  document.querySelectorAll("select[data-lang]").forEach(sel => {
    sel.innerHTML = I18N.langs.map(([v, n]) => '<option value="' + v + '">' + n + '</option>').join("");
    sel.value = I18N.lang;
    sel.addEventListener("change", () => {
      I18N.set(sel.value);
      if (st.user && st.key) { st.settings.lang = sel.value; saveSettings().catch(() => {}); }
    });
  });
  // Dates and anything built in code are redrawn in the new language.
  window.onLangChange = () => { if (st.user && st.key) { applyLook(); render(); } };

  /* ---------- show / hide password ---------- */
  const EYE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  document.querySelectorAll('input[type="password"]').forEach(inp => {
    const w = document.createElement("div"); w.className = "pwwrap";
    inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
    const b = document.createElement("button"); b.type = "button"; b.className = "pweye";
    b.setAttribute("aria-label", "Show what you typed"); b.setAttribute("aria-pressed", "false"); b.innerHTML = EYE;
    b.addEventListener("click", () => {
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      b.innerHTML = show ? EYE_OFF : EYE; b.setAttribute("aria-pressed", String(show));
      b.setAttribute("aria-label", show ? "Hide what you typed" : "Show what you typed");
    });
    // Hide it again once the form is sent.
    if (inp.form) inp.form.addEventListener("submit", () => { if (inp.type === "text") b.click(); });
    w.appendChild(b);
  });

  /* ---------- auth ---------- */
  let signUpMode = false;
  // The password typed at sign-up or log-in. It also locks the person's records, so we keep it
  // in memory only until the records are open (never saved anywhere).
  let loginPass = null, loginPassT = null;
  function holdPass(pw) { loginPass = pw; clearTimeout(loginPassT); loginPassT = setTimeout(() => { loginPass = null; }, 15 * 60 * 1000); }
  // The last person who used the app on this phone (their look only, nothing private).
  function knownUser() { try { return { name: localStorage.getItem("mm-name") || "", avatar: localStorage.getItem("mm-avatar") || "" }; } catch (_) { return { name: "", avatar: "" }; } }
  function setAuthMode(up) {
    signUpMode = up;
    const k = knownUser();
    $("authTitle").textContent = up ? "Create your account" : "Welcome back" + (k.name ? ", " + k.name : "");
    $("aNotMe").classList.toggle("hidden", up || !k.avatar);
    $("aForgot").classList.toggle("hidden", up);
    $("aPwHint").classList.toggle("hidden", !up);
    let p = null; try { p = JSON.parse(localStorage.getItem("mm-pic") || "null"); } catch (_) {}
    const a = k.avatar.split("|");
    showPic($("authAvatar"), !up && p && p.src ? p : { src: !up && a[0] ? avatarSrc(a[0], a[1]) : "icons/avatars/girl-brown.png", img: false });
    $("authSub").textContent = up ? "Start tracking your money in a minute" : "Log in to see your money";
    $("aSubmit").textContent = up ? "Create account" : "Log in";
    $("aSwitch").textContent = up ? "Already have an account? Log in" : "New here? Create an account";
    $("aPass").autocomplete = up ? "new-password" : "current-password";
    $("aErr").textContent = ""; $("aOk").textContent = "";
  }
  $("aSwitch").addEventListener("click", () => { $("aResend").classList.add("hidden"); setAuthMode(!signUpMode); });
  $("aResend").addEventListener("click", async () => {
    const email = $("aEmail").value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { $("aErr").textContent = "Type your email address above first."; return; }
    $("aResend").disabled = true;
    try {
      const { error } = await sb.auth.resend({ type: "signup", email, options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      $("aErr").textContent = ""; $("aOk").textContent = "A new confirmation email is on its way. Use the link in that newest email only, then come back and log in.";
    } catch (err) {
      $("aErr").textContent = /rate|seconds|too many/i.test((err && err.message) || "") ? "Please wait a minute before asking for another email." : "Couldn't send the email. Try again in a minute.";
    } finally { $("aResend").disabled = false; }
  });
  /* ---- confirm-by-code (the email's code or its link both work) ---- */
  let codeEmail = "";
  function showCode(email, msg) {
    codeEmail = email;
    $("authForm").classList.add("hidden"); $("codeForm").classList.remove("hidden");
    $("codeSub").textContent = msg || ("We sent a code to " + email + ". Type it below to finish. It can take a minute to arrive, so check spam too.");
    $("aCode").value = ""; $("cErr").textContent = ""; $("cOk").textContent = "";
    setTimeout(() => $("aCode").focus(), 60);
  }
  function hideCode() { $("codeForm").classList.add("hidden"); $("authForm").classList.remove("hidden"); }
  $("cBack").addEventListener("click", () => { hideCode(); setAuthMode(true); });
  $("aCode").addEventListener("input", () => {
    $("aCode").value = $("aCode").value.replace(/\D/g, "").slice(0, 8);
    if ($("aCode").value.length === 6 && !$("cSubmit").disabled) $("codeForm").requestSubmit();
  });
  $("codeForm").addEventListener("submit", async e => {
    e.preventDefault();
    const token = $("aCode").value.trim();
    $("cErr").textContent = ""; $("cOk").textContent = "";
    if (token.length < 6) { $("cErr").textContent = "Type the code from the email."; return; }
    $("cSubmit").disabled = true; $("cSubmit").textContent = "Checking…";
    try {
      const { error } = await sb.auth.verifyOtp({ email: codeEmail, token, type: "signup" });
      if (error) throw error;
      hideCode(); // signed in: the auth listener opens the app
    } catch (err) {
      const m = (err && err.message) || "";
      $("cErr").textContent = /expired|invalid/i.test(m) ? "That code is wrong or has expired. Check you used the newest email, or send a new code." :
        /fetch|network|load failed/i.test(m) ? netMsg() : "Couldn't check the code. Try again.";
    } finally { $("cSubmit").disabled = false; $("cSubmit").textContent = "Confirm and continue"; }
  });
  $("cResend").addEventListener("click", async () => {
    $("cResend").disabled = true; $("cErr").textContent = "";
    try {
      const { error } = await sb.auth.resend({ type: "signup", email: codeEmail, options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      $("cOk").textContent = "New code sent. Use the code in the newest email.";
    } catch (err) {
      $("cErr").textContent = /rate|seconds|too many/i.test((err && err.message) || "") ? "Please wait a minute before asking for another code." : "Couldn't send a code. Try again in a minute.";
    } finally { $("cResend").disabled = false; }
  });

  /* ---- Google sign-in: shown only once it's switched on in Supabase ---- */
  fetch(APP_CONFIG.supabaseUrl + "/auth/v1/settings", { headers: { apikey: APP_CONFIG.supabaseKey } })
    .then(r => r.ok ? r.json() : null)
    .then(j => { if (j && j.external && j.external.google) { $("aGoogle").classList.remove("hidden"); $("aOr").classList.remove("hidden"); } })
    .catch(() => {});
  $("aGoogle").addEventListener("click", async () => {
    $("aErr").textContent = ""; $("aGoogle").disabled = true;
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
    if (error) { $("aGoogle").disabled = false; $("aErr").textContent = "Couldn't open Google sign-in. Try again, or use your email."; }
  });
  // Coming back from Google with an error in the address.
  (() => {
    const q = new URLSearchParams(location.hash.slice(1) + "&" + location.search.slice(1));
    if (q.get("error")) { $("aErr").textContent = "Google sign-in didn't finish. Try again, or use your email."; history.replaceState(null, "", location.pathname); }
  })();

  // A phone that has never logged in starts on the welcome screen, then "Create your account".
  function showWelcome(on) { document.body.classList.toggle("welcoming", on); $("welcome").classList.toggle("hidden", !on); }
  $("wStart").addEventListener("click", () => { showWelcome(false); setAuthMode(true); setTimeout(() => $("aEmail").focus(), 60); });
  $("wSignIn").addEventListener("click", () => { showWelcome(false); setAuthMode(false); setTimeout(() => $("aEmail").focus(), 60); });
  $("aNotMe").addEventListener("click", () => {
    try { localStorage.removeItem("mm-name"); localStorage.removeItem("mm-avatar"); localStorage.removeItem("mm-pic"); } catch (_) {}
    $("aEmail").value = ""; setAuthMode(false);
  });
  try { if (!localStorage.getItem("mm-has-account")) { setAuthMode(true); showWelcome(true); } else setAuthMode(false); } catch (_) {}
  $("authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("aEmail").value.trim(), password = $("aPass").value;
    $("aErr").textContent = ""; $("aOk").textContent = ""; $("aResend").classList.add("hidden");
    if (!/^\S+@\S+\.\S+$/.test(email)) return ($("aErr").textContent = "Enter a valid email address.");
    if (password.length < (signUpMode ? 8 : 6)) return ($("aErr").textContent = signUpMode ? "Use at least 8 characters. This password also locks your records." : "Password needs at least 6 characters.");
    $("aSubmit").disabled = true;
    const label = $("aSubmit").textContent;
    $("aSubmit").textContent = signUpMode ? "Creating your account…" : "Logging in…";
    const withTimeout = (p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 20000))]);
    try {
      if (signUpMode) {
        holdPass(password);
        const { data, error } = await withTimeout(sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } }));
        if (error) throw error;
        if (!data.session) showCode(email);
      } else {
        holdPass(password); // only kept if the log-in works (cleared just below otherwise)
        const { error } = await withTimeout(sb.auth.signInWithPassword({ email, password }));
        if (error) { loginPass = null; throw error; }
        try { localStorage.setItem("mm-has-account", "1"); } catch (_) {}
      }
    } catch (err) {
      const m = (err && err.message) || "";
      if (/confirm/i.test(m)) {
        holdPass(password);
        // Not confirmed yet: send a fresh code and ask for it right here.
        await sb.auth.resend({ type: "signup", email, options: { emailRedirectTo: location.origin + location.pathname } }).catch(() => {});
        showCode(email, "Your email isn't confirmed yet. We've sent a code to " + email + ". Type it below to finish.");
        return;
      }
      $("aErr").textContent = /confirm/i.test(m) ? "Your email isn't confirmed yet. Open the newest email from us and tap its link, or send a fresh one below." :
        /invalid login/i.test(m) ? "That email and password don't match." :
        /already registered/i.test(m) ? "That email already has an account. Sign in instead." :
        /not authori[sz]ed/i.test(m) ? "Sign-ups for new people aren't switched on yet. Ask Princess to turn them on." :
        /invalid/i.test(m) && /email/i.test(m) ? "That email address can't be used. Check it's a real address you can open." :
        /rate limit|too many/i.test(m) ? "Too many attempts. Wait a few minutes and try again." :
        m === "timeout" ? "That took too long. Check your internet connection and try again." :
        /fetch|network|load failed/i.test(m) ? netMsg() : (m || "Something went wrong. Try again.");
    } finally { $("aSubmit").disabled = false; $("aSubmit").textContent = label; }
  });

  /* ---- forgot password: a code by email, typed in the app ---- */
  let resetEmail = "", resetStep = 1;
  function showReset(on) {
    $("resetForm").classList.toggle("hidden", !on); $("authForm").classList.toggle("hidden", on);
    if (!on) return;
    resetStep = 1; resetEmail = "";
    $("rEmail").value = $("aEmail").value.trim(); $("rCode").value = ""; $("rPass").value = "";
    ["rStep2a", "rStep2b", "rResend"].forEach(id => $(id).classList.add("hidden")); $("rStep1").classList.remove("hidden");
    $("rSub").textContent = "Type your email and we'll send you a code."; $("rSubmit").textContent = "Send code";
    $("rErr").textContent = ""; $("rOk").textContent = "";
    setTimeout(() => $("rEmail").focus(), 60);
  }
  async function sendReset() {
    const { error } = await sb.auth.resetPasswordForEmail(resetEmail, { redirectTo: location.origin + location.pathname });
    if (error) throw error;
  }
  $("aForgot").addEventListener("click", () => showReset(true));
  $("rBack").addEventListener("click", () => { showReset(false); setAuthMode(false); });
  $("rResend").addEventListener("click", async () => {
    $("rResend").disabled = true; $("rErr").textContent = "";
    try { await sendReset(); $("rOk").textContent = "New code sent. Use the code in the newest email."; }
    catch (err) { $("rErr").textContent = /rate|seconds|too many/i.test((err && err.message) || "") ? "Please wait a minute before asking for another code." : "Couldn't send a code. Try again in a minute."; }
    finally { $("rResend").disabled = false; }
  });
  $("resetForm").addEventListener("submit", async e => {
    e.preventDefault();
    $("rErr").textContent = ""; $("rOk").textContent = "";
    $("rSubmit").disabled = true;
    try {
      if (resetStep === 1) {
        resetEmail = $("rEmail").value.trim();
        if (!/^\S+@\S+\.\S+$/.test(resetEmail)) { $("rErr").textContent = "Enter a valid email address."; return; }
        await sendReset();
        resetStep = 2;
        $("rStep1").classList.add("hidden"); ["rStep2a", "rStep2b", "rResend"].forEach(id => $(id).classList.remove("hidden"));
        $("rSub").textContent = "If " + resetEmail + " has an account, we've sent it a code. Type the code and choose a new password. Check spam too.";
        $("rSubmit").textContent = "Save new password";
        setTimeout(() => $("rCode").focus(), 60);
        return;
      }
      const token = $("rCode").value.replace(/\D/g, ""), pw = $("rPass").value;
      if (token.length < 6) { $("rErr").textContent = "Type the code from the email."; return; }
      if (pw.length < 6) { $("rErr").textContent = "Password needs at least 6 characters."; $("rPass").focus(); return; }
      const v = await sb.auth.verifyOtp({ email: resetEmail, token, type: "recovery" });
      if (v.error) throw v.error;
      const u = await sb.auth.updateUser({ password: pw });
      if (u.error) throw u.error;
      syncVaultPass(pw);
      showReset(false); $("rPass").value = "";
      toast("Password changed. You're logged in.");
    } catch (err) {
      const m = (err && err.message) || "";
      $("rErr").textContent = /expired|invalid|token/i.test(m) ? "That code is wrong or has expired. Check you used the newest email, or send a new code." :
        /rate|seconds|too many/i.test(m) ? "Please wait a minute before asking for another code." :
        /same.*password|different from the old/i.test(m) ? "Choose a password that's different from your old one." :
        /fetch|network|load failed/i.test(m) ? netMsg() : "Something went wrong. Try again.";
    } finally { $("rSubmit").disabled = false; }
  });
  // Someone tapped the link in the reset email instead of typing the code.
  $("pwForm").addEventListener("submit", async e => {
    e.preventDefault();
    const pw = $("pwNew").value;
    if (pw.length < 6) { $("pwErr").textContent = "Password needs at least 6 characters."; return; }
    $("pwSave").disabled = true;
    const { error } = await sb.auth.updateUser({ password: pw });
    $("pwSave").disabled = false;
    if (error) { $("pwErr").textContent = /same.*password|different from the old/i.test(error.message || "") ? "Choose a password that's different from your old one." : "Couldn't save. Try again."; return; }
    syncVaultPass(pw);
    $("pwOv").classList.remove("open"); $("pwNew").value = ""; toast("Password changed");
  });

  sb.auth.onAuthStateChange((_evt, session) => {
    if (_evt === "PASSWORD_RECOVERY") setTimeout(() => { $("pwErr").textContent = ""; $("pwOv").classList.add("open"); }, 300);
    let u = session ? session.user : null;
    // Offline with an expired login: the saved login is still on the phone, so keep working from it.
    if (!u && _evt === "INITIAL_SESSION") u = storedUser();
    if ((u && u.id) === (st.user && st.user.id)) return;
    st.user = u;
    document.body.classList.toggle("signedout", !u);
    if (u) { $("aPass").value = ""; hideCode(); showWelcome(false); $("resetForm").classList.add("hidden"); $("authForm").classList.remove("hidden"); try { localStorage.setItem("mm-has-account", "1"); } catch (_) {} startVault(); }
    else { if ($("welcome").classList.contains("hidden") && (!signUpMode || _evt === "SIGNED_OUT")) { setAuthMode(false); hideCode(); } st.key = null; st.vault = null; st.lists = []; loginPass = null; syncPw = null; localFor = null; outbox = []; cache = null; document.body.classList.remove("locked"); st.track = []; st.holds = []; st.txs = []; st.plans = []; st.moves = []; st.debts = []; st.goals = []; st.cards = []; st.settings = clone(DEFAULTS); }
  });

  function storedUser() {
    try {
      const k = Object.keys(localStorage).find(k => /^sb-.*-auth-token$/.test(k));
      const v = k && JSON.parse(localStorage.getItem(k));
      return (v && (v.user || (v.currentSession && v.currentSession.user))) || null;
    } catch (_) { return null; }
  }

  /* ---------- private vault (end-to-end encryption) ---------- */
  const BLANK = {
    transactions: { type: null, amount: null, category: null, note: "", date: null, receipt_path: null },
    plans: { title: null, amount: null, category: "-", due_date: null, done: false, paid_tx_id: null, done_at: null, start_date: null, end_date: null, repeat: "none" },
    fx_holdings: { ccy: null, amount: null, cost_mur: null, date: null, note: "" },
    fx_tracker: { ccy: null, amount: null, date: null, note: "" },
    lists: {},
    settings: { currency: "-", expense_cats: null, income_cats: null, budgets: {}, display_name: "", theme: "blush", avatar: "girl", skin: "brown" }
  };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));
  // Private usage counts: one row per key moment per day (no amounts, names or notes), so Princess can
  // see whether new people get going. Best-effort: never blocks or breaks anything.
  function track(name) {
    try {
      if (!st.user || !navigator.onLine) return;
      const day = today(), k = "mm-ev-" + st.user.id.slice(0, 8) + "-" + name;
      if (localStorage.getItem(k) === day) return;
      localStorage.setItem(k, day);
      sb.from("events").upsert({ name, day }, { onConflict: "user_id,name,day", ignoreDuplicates: true }).then(() => {}, () => {});
    } catch (_) {}
  }
  async function putEnc(table, plain) {
    if (!st.key) throw new Error("locked");
    if (table === "transactions") track("entry");
    else if (table === "plans") track(isPeriod(plain) ? "limit" : "plan");
    else if (table === "lists" && plain.kind === "goal") track("goal");
    const { id, created_at, ...data } = plain;
    const enc = await Vault.enc(st.key, data);
    const row = table === "settings" ? { user_id: st.user.id, enc, ...BLANK.settings, updated_at: new Date().toISOString() } : { id, enc, ...BLANK[table] };
    await sendOrQueue({ op: "put", table, row });
  }

  /* ---------- offline: a copy on the phone, and changes waiting to sync ----------
     Everything kept here is already encrypted (the same rows the server holds), so the
     copy on the phone is as private as the server copy. */
  const TABLES = ["transactions", "settings", "plans", "fx_holdings", "fx_tracker", "lists"];
  const idb = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      const r = indexedDB.open("mm-offline", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }));
    const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction("kv", mode); const q = fn(t.objectStore("kv")); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
    return { get: k => tx("readonly", o => o.get(k)).catch(() => undefined), set: (k, v) => tx("readwrite", o => { o.put(v, k); }).catch(() => {}) };
  })();
  const cacheKey = () => "cache-" + st.user.id, boxKey = () => "outbox-" + st.user.id;
  let outbox = [], cache = null, flushing = null;
  // A login that couldn't refresh offline makes the server refuse a change; that's "try later", not "throw away".
  const isRetry = e => isNetErr(e) || /JWT|401|403|row-level security|42501|PGRST301/i.test(String((e && (e.message || e.code || e.status)) || e || "") + " " + String(e && e.code || ""));
  const haveSession = async () => { try { const r = await sb.auth.getSession(); return !!(r.data && r.data.session); } catch (_) { return false; } };
  const isNetErr = e => navigator.onLine === false || /fetch|network|load failed|timed? ?out|NetworkError/i.test(String((e && (e.message || e.name)) || e || ""));
  function applyOp(rows, o) {
    if (!rows) return;
    if (o.op === "put") {
      if (o.table === "settings") { rows.settings = { ...(rows.settings || {}), ...o.row }; return; }
      const list = rows[o.table] || (rows[o.table] = []);
      const i = list.findIndex(r => r.id === o.row.id);
      const keep = i >= 0 ? list[i].created_at : (o.row.created_at || new Date().toISOString());
      const r = { ...o.row, created_at: keep };
      if (i >= 0) list[i] = r; else list.push(r);
    } else if (o.op === "del" && rows[o.table]) rows[o.table] = rows[o.table].filter(r => r.id !== o.id);
  }
  async function saveLocal() { if (!st.user) return; await idb.set(boxKey(), outbox); if (cache) await idb.set(cacheKey(), cache); }
  async function runOp(o) {
    if (o.op === "put") { const { error } = await sb.from(o.table).upsert(o.row); if (error) throw error; }
    else if (o.op === "del") { const { error } = await sb.from(o.table).delete().eq("id", o.id); if (error) throw error; }
    else if (o.op === "rm") { await sb.storage.from("receipts").remove([o.path]); }
  }
  // Try to send a change now. With no signal (or older changes still waiting) it waits on the phone instead.
  async function sendOrQueue(o) {
    applyOp(cache, o);
    if (!outbox.length && navigator.onLine !== false && await haveSession()) {
      try { await runOp(o); saveLocal(); return; }
      catch (e) { if (!isRetry(e)) throw e; }
    }
    outbox.push(o); await saveLocal(); syncState();
    flushSoon();
  }
  const delRow = (table, id) => sendOrQueue({ op: "del", table, id }).then(() => ({ error: null }), error => ({ error }));
  const rmReceipt = path => sendOrQueue({ op: "rm", path }).catch(() => {});
  let flushTimer = null;
  function flushSoon(ms) { clearTimeout(flushTimer); flushTimer = setTimeout(() => flush(), ms || 4000); }
  function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      let sent = 0, dropped = 0;
      if (outbox.length && !(await haveSession())) { flushSoon(30000); return; }
      while (outbox.length && st.user && navigator.onLine !== false) {
        try { await runOp(outbox[0]); sent++; }
        catch (e) { if (isRetry(e)) { flushSoon(30000); break; } dropped++; }
        outbox.shift(); await saveLocal();
      }
      syncState();
      if (sent && !outbox.length) toast(T("Back online. Your changes are synced."));
      if (dropped) toast(T("A change couldn't be synced and was skipped."));
      // On the old address: once everything here is synced, go to the new one.
    })().finally(() => { flushing = null; });
    return flushing;
  }
  function syncState(note) {
    const n = outbox.length;
    const el = $("syncNote"); if (!el) return;
    if (n) el.textContent = (navigator.onLine === false ? T("Offline") + " · " : "") + (n === 1 ? T("1 change waiting to sync") : n + " " + T("changes waiting to sync"));
    else if (note) el.textContent = note;
    else if (navigator.onLine === false) el.textContent = T("Offline · showing what's saved on this phone");
    document.body.classList.toggle("offline", navigator.onLine === false || n > 0);
  }
  window.addEventListener("online", () => { syncState(); if (st.key) loadAll(); });
  window.addEventListener("offline", () => syncState());
  function vaultMode(mode) {
    document.body.classList.add("locked");
    const pw = !!(st.vault && st.vault.pass && st.vault.pass.src === "password");
    $("vUnlockSub").textContent = pw ? "Type the password you log in with. If you changed it on another phone, use your old one, or your recovery code." : "Enter your passphrase. You only need to do this once on each phone.";
    $("vPassLbl").textContent = pw ? "Password" : "Passphrase";
    $("vRecNewLbl").textContent = pw ? "Your current login password" : "New passphrase";
    ["vSetup", "vCode", "vUnlock", "vRecover"].forEach(id => $(id).classList.toggle("hidden", id !== mode));
    $("vErr").textContent = "";
    const f = { vSetup: "vNew1", vUnlock: "vPass", vRecover: "vRecCode" }[mode];
    if (f) setTimeout(() => $(f).focus(), 60);
  }
  async function startVault() {
    $("syncNote").textContent = "Unlocking…";
    const uid = st.user.id;
    const { data, error } = navigator.onLine === false ? { error: new Error("offline") } : await sb.from("vault").select("*").maybeSingle();
    if (error) {
      // No signal: open with the copy saved on this phone, if there is one.
      const saved = await idb.get("vault-" + uid), k = saved && await Vault.loadKey(uid);
      if (saved && k && st.user && st.user.id === uid) { st.vault = saved; st.key = k; document.body.classList.remove("locked"); return loadAll(); }
      document.body.classList.remove("locked"); banner("Couldn't reach your records. Check your connection and reopen the app."); return;
    }
    if (data) idb.set("vault-" + uid, data);
    st.vault = data;
    if (!data) {
      // New account: lock the records with the password they just chose. No extra passphrase step.
      if (loginPass) {
        $("syncNote").textContent = "Setting up…";
        try {
          const v = await Vault.create(loginPass, { src: "password" });
          const { error: e2 } = await sb.from("vault").insert({ pass: v.pass, rec: v.rec });
          if (e2) throw e2;
          st.vault = { pass: v.pass, rec: v.rec };
          return codeStep(v);
        } catch (_) { /* fall back to choosing a passphrase */ }
      }
      return vaultMode("vSetup");
    }
    const k = await Vault.loadKey(st.user.id);
    if (k) { st.key = k; document.body.classList.remove("locked"); await loadAll(); return syncVaultPass(syncPw || loginPass); }
    // A new phone: try the password they just logged in with.
    if (loginPass) { try { return vaultReady(await Vault.unlock(data, loginPass)); } catch (_) {} }
    vaultMode("vUnlock");
  }
  // Keep "password opens the records" true after a password change. Only for accounts set up that way,
  // and only when the records are already open on this phone.
  let syncPw = null;
  async function syncVaultPass(pw) {
    loginPass = null;
    pw = pw || syncPw;
    if (!pw) return;
    // Records not open yet (e.g. a password reset on a phone that was logged out): finish once they are.
    if (!st.key || !st.vault) { syncPw = pw; return; }
    syncPw = null;
    if (!st.vault.pass || st.vault.pass.src !== "password") return;
    try { await Vault.unlock(st.vault, pw); return; } catch (_) {}
    try {
      const pass = await Vault.rewrap(st.key, pw);
      const { error } = await sb.from("vault").update({ pass, updated_at: new Date().toISOString() }).eq("user_id", st.user.id);
      if (!error) { st.vault.pass = pass; idb.set("vault-" + st.user.id, st.vault); }
    } catch (_) {}
  }
  function trackOpen() { track("open"); if (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) track("open_installed"); }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && st.key) trackOpen(); });
  async function vaultReady(key) {
    st.key = key;
    setTimeout(trackOpen, 0);
    await Vault.saveKey(st.user.id, key);
    $("vPass").value = ""; $("vNew1").value = ""; $("vNew2").value = ""; $("vRecCode").value = ""; $("vRecNew").value = "";
    document.body.classList.remove("locked");
    await loadAll();
    st.welcome = false;
    const isNew = !!st.newRcode;
    // A brand-new account: keep the recovery code (encrypted, like everything else) so Home can show it.
    if (isNew) {
      st.settings.rcode = st.newRcode; st.settings.rsaved = !!st.codeKept; st.newRcode = null; st.codeKept = false;
      // Signed up with Google: we already know their name, so use their first name.
      const md = (st.user && st.user.user_metadata) || {};
      const gName = String(md.full_name || md.name || md.given_name || "").trim().split(/\s+/)[0] || "";
      if (gName && !st.settings.name) { st.settings.name = gName.slice(0, 40); st.settings.autoName = true; }
      applyLook(); saveSettings().catch(() => {}); render();
    }
    // First time on this phone: the welcome animation, then Home.
    welcomeBack({ first: isNew });
    syncVaultPass(syncPw || loginPass);
  }
  const passProblem = (a, b) => a.length < 8 ? "Use at least 8 characters. A few random words works well." : a !== b ? "The two passphrases don't match." : "";
  $("vSetup").addEventListener("submit", async e => {
    e.preventDefault();
    const a = $("vNew1").value, p = passProblem(a, a);
    if (p) { $("vErr").textContent = p; return; }
    $("vSetupBtn").disabled = true; $("vSetupBtn").textContent = "Setting up…";
    try {
      const v = await Vault.create(a);
      const { error } = await sb.from("vault").insert({ pass: v.pass, rec: v.rec });
      if (error) throw error;
      st.vault = { pass: v.pass, rec: v.rec };
      codeStep(v);
    } catch (err) { $("vErr").textContent = "Couldn't set up your vault. Check your connection and try again."; }
    finally { $("vSetupBtn").disabled = false; $("vSetupBtn").textContent = "Continue"; }
  });
  // Opens the person's own email app with the code written in, addressed to them. The code never passes through the app's server.
  function mailCode(code) {
    const to = (st.user && st.user.email) || "";
    const body = T("Your My Money recovery code:") + "\n\n" + code + "\n\n" + T("If you ever forget your password, open My Money, tap “Forgot it? Use your recovery code” and type this code.") + "\n\n" + T("Keep this email private. Anyone with this code and access to your account can open your records.");
    const a = document.createElement("a");
    a.href = "mailto:" + encodeURIComponent(to).replace(/%40/g, "@") + "?subject=" + encodeURIComponent(T("My Money recovery code")) + "&body=" + encodeURIComponent(body);
    a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
    toast(T("Your email app opens with the code. Press Send to keep a copy."));
  }
  // Right after sign-up: the recovery code, before anything else. Losing it means losing the records,
  // so Continue opens only once it has been copied, emailed, or marked as written down.
  function codeStep(v) {
    st.pendingKey = v.key; st.newRcode = v.code; track("signup");
    $("vCodeText").textContent = v.code; $("vSaved").checked = false; $("vCodeDone").disabled = true;
    vaultMode("vCode");
  }
  const codeKept = () => { $("vCodeDone").disabled = false; };
  $("vMail").addEventListener("click", () => { mailCode($("vCodeText").textContent); codeKept(); track("code_email"); });
  $("vCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("vCodeText").textContent); toast("Recovery code copied. Paste it somewhere safe, like your notes."); codeKept(); track("code_copy"); } catch (_) { toast("Copy was blocked. Write it down instead."); } });
  $("vSaved").addEventListener("change", () => { if ($("vSaved").checked) { codeKept(); track("code_tick"); } });
  $("vCodeDone").addEventListener("click", () => { const k = st.pendingKey; st.pendingKey = null; if (k) { st.welcome = true; st.codeKept = true; vaultReady(k); } });
  $("vUnlock").addEventListener("submit", async e => {
    e.preventDefault();
    $("vUnlockBtn").disabled = true; $("vUnlockBtn").textContent = "Unlocking…";
    try { vaultReady(await Vault.unlock(st.vault, $("vPass").value)); }
    catch (_) { $("vErr").textContent = "That passphrase isn't right. Try again, or use your recovery code."; }
    finally { $("vUnlockBtn").disabled = false; $("vUnlockBtn").textContent = "Unlock"; }
  });
  $("vForgot").addEventListener("click", () => vaultMode("vRecover"));
  $("vBack").addEventListener("click", () => vaultMode("vUnlock"));
  $("vRecover").addEventListener("submit", async e => {
    e.preventDefault();
    const np = $("vRecNew").value;
    if (np.length < (st.vault && st.vault.pass && st.vault.pass.src === "password" ? 6 : 8)) { $("vErr").textContent = "Your new passphrase needs at least 8 characters."; return; }
    $("vRecBtn").disabled = true; $("vRecBtn").textContent = "Checking…";
    try {
      const pwAcct = st.vault.pass && st.vault.pass.src === "password";
      const r = pwAcct ? await Vault.recoverToPassword(st.vault, $("vRecCode").value, np) : await Vault.recover(st.vault, $("vRecCode").value, np);
      const { error } = await sb.from("vault").update({ pass: r.pass, updated_at: new Date().toISOString() }).eq("user_id", st.user.id);
      if (error) throw error;
      st.vault.pass = r.pass;
      vaultReady(r.key); toast("Unlocked. Your new passphrase is set.");
    } catch (err) { $("vErr").textContent = err && err.name === "OperationError" ? "That recovery code isn't right. Check each letter and try again." : "Couldn't save your new passphrase. Check your connection."; }
    finally { $("vRecBtn").disabled = false; $("vRecBtn").textContent = "Unlock with recovery code"; }
  });
  $("openRc").addEventListener("click", async () => { st.settings.rsaved = false; rcodeShown = true; await closeSettings(); showTab("home"); render(); setTimeout(() => { const c = $("scCode"); if (c) c.scrollIntoView({ behavior: "smooth", block: "center" }); }, 120); });
  $("openCp").addEventListener("click", () => { ["cpOld", "cpNew1", "cpNew2"].forEach(id => $(id).value = ""); $("cpErr").textContent = ""; $("cpOv").classList.add("open"); setTimeout(() => $("cpOld").focus(), 50); });
  $("cpCancel").addEventListener("click", () => $("cpOv").classList.remove("open"));
  $("cpOv").addEventListener("click", e => { if (e.target === $("cpOv")) $("cpOv").classList.remove("open"); });
  $("cpForm").addEventListener("submit", async e => {
    e.preventDefault();
    const p = passProblem($("cpNew1").value, $("cpNew2").value);
    if (p) { $("cpErr").textContent = p; return; }
    $("cpSave").disabled = true; $("cpSave").textContent = "Changing…";
    try {
      const r = await Vault.changePass(st.vault, $("cpOld").value, $("cpNew1").value);
      const { error } = await sb.from("vault").update({ pass: r.pass, updated_at: new Date().toISOString() }).eq("user_id", st.user.id);
      if (error) throw error;
      st.vault.pass = r.pass;
      $("cpOv").classList.remove("open"); toast("Passphrase changed");
    } catch (err) { $("cpErr").textContent = err && err.name === "OperationError" ? "Your current passphrase isn't right." : "Couldn't save. Check your connection."; }
    finally { $("cpSave").disabled = false; $("cpSave").textContent = "Change it"; }
  });
  $("vSignOut").addEventListener("click", async () => { await Vault.forget(); await sb.auth.signOut(); });
  async function decRows(rows, legacyMap) {
    const out = [], legacy = [];
    for (const r of rows) {
      if (r.enc) { try { out.push({ ...(await Vault.dec(st.key, r.enc)), id: r.id, created_at: r.created_at }); } catch (_) { /* unreadable row: skip */ } }
      else { const p = legacyMap(r); out.push(p); legacy.push(p); }
    }
    return { out, legacy };
  }

  /* ---------- data ---------- */
  let loadSeq = 0, localFor = null;
  async function loadAll() {
    const mine = ++loadSeq;
    $("syncNote").textContent = "Loading your records…";
    render();
    if (!st.key) return;
    const uid = st.user.id;
    if (localFor !== uid) { outbox = (await idb.get(boxKey())) || []; cache = (await idb.get(cacheKey())) || null; localFor = uid; }
    if (outbox.length && navigator.onLine !== false) await flush();
    const res = navigator.onLine === false || outbox.length ? null : await Promise.all([
      sb.from("transactions").select("*"),
      sb.from("settings").select("*").maybeSingle(),
      sb.from("plans").select("*"),
      sb.from("fx_holdings").select("*"),
      sb.from("fx_tracker").select("*"),
      sb.from("lists").select("*")
    ]).catch(e => [{ error: e }]);
    if (mine !== loadSeq || !st.user || st.user.id !== uid) return; // a newer refresh has started; let it win
    let rows, offline = false;
    if (!res || res.some(r => r.error)) {
      if (!cache) {
        $("syncNote").textContent = "Not synced";
        banner("Couldn't load your records. Check your connection and pull down or reopen the app.");
        return;
      }
      rows = clone(cache); offline = true;
    } else {
      const [tx, set, pl, hl, tk, ls] = res;
      rows = { transactions: tx.data, settings: set.data, plans: pl.data, fx_holdings: hl.data, fx_tracker: tk.data, lists: ls.data };
      cache = clone(rows); saveLocal();
      if (st.vault) idb.set("vault-" + uid, st.vault);
    }
    const tx = { data: rows.transactions || [] }, set = { data: rows.settings || null }, pl = { data: rows.plans || [] }, hl = { data: rows.fx_holdings || [] }, tk = { data: rows.fx_tracker || [] }, ls = { data: rows.lists || [] };
    banner("");
    const T = await decRows(tx.data, r => ({ id: r.id, created_at: r.created_at, type: r.type, amount: Number(r.amount), category: r.category, note: r.note || "", date: r.date, receipt_path: r.receipt_path }));
    const P = await decRows(pl.data, r => ({ id: r.id, created_at: r.created_at, title: r.title, amount: Number(r.amount), category: r.category, due_date: r.due_date, done: r.done, paid_tx_id: r.paid_tx_id, done_at: r.done_at, start_date: r.start_date, end_date: r.end_date, repeat: r.repeat }));
    const H = await decRows(hl.data, r => ({ id: r.id, created_at: r.created_at, ccy: r.ccy, amount: Number(r.amount), cost_mur: Number(r.cost_mur), date: r.date, note: r.note || "" }));
    const K = await decRows(tk.data, r => ({ id: r.id, created_at: r.created_at, ccy: r.ccy, amount: Number(r.amount), date: r.date, note: r.note || "" }));
    if (mine !== loadSeq) return;
    st.txs = T.out;
    st.plans = P.out.sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));
    st.holds = H.out.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const LS = (await decRows(ls.data, r => r)).out;
    st.lists = LS.filter(x => x.items).sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));
    // Accounts' money moves, lent & borrowed, and savings goals live in the same encrypted table, marked by "kind".
    st.moves = LS.filter(x => x.kind === "move").sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    st.debts = LS.filter(x => x.kind === "debt").sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));
    st.goals = LS.filter(x => x.kind === "goal").sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));
    st.cards = LS.filter(x => x.kind === "fxcard").sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));
    st.track = K.out.sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.created_at || "").localeCompare(b.created_at || ""));
    let legacySettings = false;
    if (set.data) {
      st.hasSettingsRow = true;
      let d;
      if (set.data.enc) { try { d = await Vault.dec(st.key, set.data.enc); } catch (_) { d = null; } }
      else { legacySettings = true; d = { currency: set.data.currency, expense_cats: set.data.expense_cats, income_cats: set.data.income_cats, budgets: set.data.budgets, display_name: set.data.display_name, theme: set.data.theme, avatar: set.data.avatar, skin: set.data.skin }; }
      // Older accounts kept only a symbol: "Rs" means the Mauritian rupee.
      if (d) st.settings = { currency: d.currency || "Rs", expenseCats: d.expense_cats || clone(DEFAULTS.expenseCats), incomeCats: d.income_cats || clone(DEFAULTS.incomeCats), budgets: d.budgets || {},
        name: d.display_name || "", theme: d.theme || "emerald", avatar: d.avatar || "girl", skin: d.skin || "brown", home: d.home || "MUR", look: d.look || 0, lang: d.lang || "", pic: d.pic || "", photo: d.photo || "",
        rcode: d.rcode || "", rsaved: !!d.rsaved, skipSetup: !!d.skipSetup, autoName: !!d.autoName, recurring: Array.isArray(d.recurring) ? d.recurring : [], myCcy: Array.isArray(d.myCcy) ? d.myCcy : null, favCcy: Array.isArray(d.favCcy) ? d.favCcy : [], accounts: Array.isArray(d.accounts) ? d.accounts : null, lastAcct: d.lastAcct || "", lastAcctBy: d.lastAcctBy && typeof d.lastAcctBy === "object" ? d.lastAcctBy : {}, cashBank: typeof d.cashBank === "boolean" ? d.cashBank : null, recapSeen: d.recapSeen || "", cardsV: d.cardsV || 0, catsV: d.catsV || 0 };
      // The language this person chose follows them to other phones.
      if (d && d.lang && d.lang !== I18N.lang) I18N.set(d.lang, true);
      // Emerald became the default look: move every account to it once. People can switch back in Settings.
      if (d && !d.look) { st.settings.theme = "emerald"; st.settings.look = 2; saveSettings().catch(() => {}); }
    }
    // Move any older unencrypted rows into the encrypted format, once.
    const toLock = [["transactions", T.legacy], ["plans", P.legacy], ["fx_holdings", H.legacy], ["fx_tracker", K.legacy]];
    if (!offline && (legacySettings || toLock.some(([, l]) => l.length))) {
      (async () => {
        try {
          for (const [table, list] of toLock) for (const row of list) await putEnc(table, row);
          if (legacySettings) await saveSettings();
          toast("Your existing records are now encrypted");
        } catch (_) {}
      })();
    }
    applyLook();
    if (!offline) loadRates();
    if (offline) syncState(); else { $("syncNote").textContent = "Synced " + new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); syncState(); }
    render();
    runRepeats();
    if (wantAdd) { wantAdd = false; setTimeout(openFromReminder, 400); }
    if (wantRates) { wantRates = false; showTab(wantRates0); }
    if (wantRecap) { wantRecap = false; openRecap(shiftMonth(ym(new Date()), -1)); } else if (!offline) maybeRecap();
    if (!offline) updatePushJobs();
    if (!offline) migrateCards();
    if (!offline) trimCats();
  }
  // Once: the long list of starting categories became six. Keep every category someone has used or added themselves.
  const OLD_CATS = ["Groceries","Eating out","Transport","Rent & housing","Bills & phone","School & books","Health","Personal care","Clothes","Fun & going out","Business","Family & gifts","Other"];
  async function trimCats() {
    if (st.settings.catsV || !st.key || !st.hasSettingsRow) return;
    const used = new Set([...st.txs.filter(t => t.type !== "income").map(t => t.category), ...st.plans.map(p => p.category), ...Object.keys(st.settings.budgets || {}), ...(st.settings.recurring || []).filter(r => r.type !== "income").map(r => r.category)]);
    const old = st.settings.expenseCats || [];
    const next = [...DEFAULTS.expenseCats];
    for (const c of old) if (!next.includes(c) && (used.has(c) || !OLD_CATS.includes(c))) next.push(c);
    // "Other" stays last.
    const list = [...next.filter(c => c !== "Other"), "Other"];
    st.settings.catsV = 1;
    if (list.join("|") !== old.join("|")) st.settings.expenseCats = list;
    try { await saveSettings(); render(); } catch (_) {}
  }
  async function saveSettings() {
    await putEnc("settings", { currency: st.settings.currency, expense_cats: st.settings.expenseCats, income_cats: st.settings.incomeCats, budgets: st.settings.budgets || {},
      display_name: st.settings.name || "", theme: st.settings.theme, avatar: st.settings.avatar, skin: st.settings.skin, home: home(), look: st.settings.look || 2, lang: st.settings.lang || I18N.lang, pic: st.settings.pic || "", photo: st.settings.photo || "",
      rcode: st.settings.rcode || "", rsaved: !!st.settings.rsaved, skipSetup: !!st.settings.skipSetup, autoName: !!st.settings.autoName, recurring: st.settings.recurring || [], myCcy: Array.isArray(st.settings.myCcy) ? st.settings.myCcy : null, favCcy: st.settings.favCcy || [], accounts: st.settings.accounts || null, lastAcct: st.settings.lastAcct || "", lastAcctBy: st.settings.lastAcctBy || {}, cashBank: typeof st.settings.cashBank === "boolean" ? st.settings.cashBank : null, recapSeen: st.settings.recapSeen || "", cardsV: st.settings.cardsV || 0, catsV: st.settings.catsV || 0 });
    st.hasSettingsRow = true;
  }
  let lastNowM = ym(new Date());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    const nm = ym(new Date());
    if (nm !== lastNowM) { if (st.month === lastNowM) st.month = nm; lastNowM = nm; }
    if (st.user && st.key) loadAll(); else render();
  });

  /* ---------- render ---------- */
  function monthTx(m) { return st.txs.filter(t => (t.date || "").startsWith(m)); }
  function sums(list) { let i = 0, o = 0; for (const t of list) { if (t.type === "income") i += t.amount; else o += t.amount; } return { i, o }; }

  /* ---------- look: theme + avatar ---------- */
  // Profile pictures: a 3D avatar (girl / boy in a skin tone), a picture from the app's collection, or the person's own photo.
  const PROFILE_LIB = []; // file names in icons/profiles/, e.g. "ama.jpg"
  function picOf(s) {
    if (s.pic === "photo" && s.photo) return { src: s.photo, img: true };
    if (s.pic && s.pic.startsWith("lib:")) return { src: "icons/profiles/" + s.pic.slice(4), img: true };
    return { src: avatarSrc(s.avatar, s.skin), img: false };
  }
  function showPic(el, p) { el.src = p.src; el.classList.toggle("pic", p.img); }
  function avatarSrc(kind, skin) { return "icons/avatars/" + (kind === "boy" ? "boy" : "girl") + "-" + (["deep", "brown", "tan", "light"].includes(skin) ? skin : "brown") + ".png"; }
  function applyLook() {
    const s = st.settings, theme = ["sky", "blush", "emerald", "ember", "midnight", "onyx"].includes(s.theme) ? s.theme : "emerald";
    document.documentElement.dataset.theme = theme;
    const pic = picOf(s);
    try { localStorage.setItem("mm-theme", theme); localStorage.setItem("mm-avatar", s.avatar + "|" + s.skin); localStorage.setItem("mm-pic", JSON.stringify(pic)); localStorage.setItem("mm-name", s.name || ""); } catch (_) {}
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = { sky: "#EAF1FC", blush: "#F8F0EB", emerald: "#F3F7F5", ember: "#0B0B0C", midnight: "#06110D", onyx: "#0A0A0A" }[theme];
    showPic($("meAvatar"), pic); showPic($("authAvatar"), pic);
    const h = new Date().getHours();
    $("greet").textContent = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
    $("meName").textContent = s.name || "there";
  }

  /* ---------- tabs ---------- */
  const TABS = ["home", "journal", "plans", "rates"];
  function showTab(name, push) {
    if (!TABS.includes(name)) name = "home";
    for (const t of TABS) $("view-" + t).classList.toggle("hidden", t !== name);
    document.querySelectorAll(".tabbar [data-tab]").forEach(b => { if (b.dataset.tab === name) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    if (push !== false && location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
    window.scrollTo(0, 0);
    try { localStorage.setItem("mm-tab", JSON.stringify({ t: name, y: 0, at: Date.now() })); } catch (_) {}
  }
  // Phones often close the app in the background; opening it again starts at its first page.
  // Remember where people were, so coming back within 5 minutes opens the same page, at the same place.
  function lastPlace() { try { const v = JSON.parse(localStorage.getItem("mm-tab") || "null"); return v && Date.now() - v.at < 5 * 60000 && TABS.includes(v.t) ? v : null; } catch (_) { return null; } }
  function keepPlace() { try { const v = lastPlace() || { t: (location.hash.slice(1) || "home") }; localStorage.setItem("mm-tab", JSON.stringify({ t: TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : v.t, y: Math.round(window.scrollY), at: Date.now() })); } catch (_) {} }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") keepPlace(); });
  window.addEventListener("pagehide", keepPlace);
  let placeScroll = 0;
  document.querySelector(".tabbar").addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (b) showTab(b.dataset.tab); });
  document.addEventListener("click", e => { const g = e.target.closest("[data-go]"); if (g) showTab(g.dataset.go); });
  window.addEventListener("hashchange", () => showTab(location.hash.slice(1), false));
  { const lp = !location.hash.slice(1) && lastPlace(); showTab(location.hash.slice(1) || (lp ? lp.t : "home"), false); placeScroll = lp ? lp.y || 0 : 0; }

  /* add menu */
  $("addBtn").addEventListener("click", () => $("addOv").classList.add("open"));
  $("addCancel").addEventListener("click", () => $("addOv").classList.remove("open"));
  $("addOv").addEventListener("click", e => { if (e.target === $("addOv") || e.target.closest(".addopt")) $("addOv").classList.remove("open"); });

  // Icons for the built-in categories; anything custom shows its first two letters.
  const CAT_ICON = {
    "Groceries": '<path d="M5 7h14l-1.5 11a2 2 0 0 1-2 1.7h-7a2 2 0 0 1-2-1.7z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
    "Eating out": '<path d="M7 3v8a3 3 0 0 0 6 0V3M10 3v18M17 3c-2 2-2 6 0 8v10"/>',
    "Transport": '<rect x="4" y="4" width="16" height="13" rx="3"/><path d="M4 11h16M8 20l1-3M16 20l-1-3"/>',
    "Rent & housing": '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/>',
    "Bills & phone": '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 17h2"/>',
    "School & books": '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M9 7h6"/>',
    "Health": '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    "Personal care": '<path d="M12 3s5 5.5 5 9.5a5 5 0 0 1-10 0C7 8.5 12 3 12 3z"/>',
    "Clothes": '<path d="M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0z"/>',
    "Fun & going out": '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
    "Business": '<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
    "Family & gifts": '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M3 9h18v-2H3zM12 7v13M12 7s-1-4-4-4-2 4 4 4zM12 7s1-4 4-4 2 4-4 4z"/>',
    "Gift": '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M3 9h18v-2H3zM12 7v13M12 7s-1-4-4-4-2 4 4 4zM12 7s1-4 4-4 2 4-4 4z"/>',
    "Job / salary": '<rect x="3" y="6" width="18" height="12" rx="3"/><circle cx="12" cy="12" r="2.5"/>',
    "Allowance": '<path d="M4 7a2 2 0 0 1 2-2h12v4M4 7v10a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2z"/><circle cx="16" cy="14" r="1.2"/>',
    "Freelance": '<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2 19h20"/>',
    "Other": '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>'
  };
  // Picture icons for some categories, also matched by name for categories people add themselves.
  const CAT_IMG = [[/grocer|supermarket|market/i, "groceries"], [/bill|phone|electric|water|internet|utilit|wifi/i, "bills"], [/rent|housing|house|home/i, "rent"],
    [/saving/i, "savings"], [/health|medic|doctor|pharm|hospital|gym|fitness/i, "health"], [/subscri|netflix|spotify|stream/i, "subscriptions"], [/^other|misc/i, "other"], [/transport|\bbus\b|taxi|fuel|petrol|\bcar\b/i, "transport"]];
  function catImg(cat) { const c = String(cat || ""); const m = CAT_IMG.find(([re]) => re.test(c)); return m ? "icons/cats/" + m[1] + ".webp" : null; }
  function catIcon(cat) {
    const img = catImg(cat); if (img) return '<img class="cimg" src="' + img + '" alt="" aria-hidden="true" loading="lazy" decoding="async">';
    const p = CAT_ICON[cat];
    return p ? '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>' : esc((cat || "?").slice(0, 2));
  }
  function catDot(c, type) {
    const col = catColor(c || "Other", type || "expense");
    return '<span class="catdot' + (catImg(c) ? " pic" : "") + '" style="color:' + col + ';background:color-mix(in srgb, ' + col + ' 16%, var(--surface))">' + catIcon(c) + '</span>';
  }
  function txRow(t) {
    const inc = t.type === "income", col = catColor(t.category || "Other", t.type);
    return '<button class="tx" data-id="' + esc(t.id) + '"><span class="ic" style="background:color-mix(in srgb, ' + col + ' 18%, var(--surface));color:' + col + '">' + catIcon(t.category) + '</span>' +
      '<span style="min-width:0"><div class="t1">' + esc(t.note || t.category || "Entry") + '</div><div class="t2">' + esc(t.category || "Uncategorised") + (t.receipt_path ? " · receipt" : "") + (t.rep ? " · ↻" : "") + '</div></span>' +
      '<span class="amt num ' + (inc ? "in" : "out") + '">' + (inc ? "+" : "−") + esc(money(t.amount)) + (t.orig ? '<small class="orig">' + esc(fmtF(t.orig.amount, t.orig.ccy)) + '</small>' : "") + '</span></button>';
  }

  /* ---------- repeating entries (salary, rent, subscriptions) ----------
     A rule lives in the (encrypted) settings. Each time it's due, a normal entry is added.
     Entry ids come from the rule and date, so two phones adding the same one can't double it. */
  const reps = () => st.settings.recurring || (st.settings.recurring = []);
  function addPeriod(dateStr, every, startDay) {
    const d = new Date(dateStr + "T12:00:00");
    if (every === "week") d.setDate(d.getDate() + 7);
    else { const y = d.getFullYear(), m = d.getMonth() + 1, last = new Date(y, m + 1, 0).getDate(); d.setFullYear(y, m, Math.min(startDay, last)); }
    return ym(d) + "-" + String(d.getDate()).padStart(2, "0");
  }
  const nextDue = r => addPeriod(r.upto, r.every, Number(r.start.slice(8, 10)));
  async function occId(ruleId, date) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ruleId + "|" + date)));
    h[6] = (h[6] & 0x0f) | 0x40; h[8] = (h[8] & 0x3f) | 0x80;
    const x = [...h.slice(0, 16)].map(b => b.toString(16).padStart(2, "0")).join("");
    return x.slice(0, 8) + "-" + x.slice(8, 12) + "-" + x.slice(12, 16) + "-" + x.slice(16, 20) + "-" + x.slice(20, 32);
  }
  let repRunning = false;
  async function runRepeats() {
    if (repRunning || !st.key) return;
    repRunning = true;
    try {
      const t = today(); let added = 0, moved = false;
      for (const r of reps()) {
        let guard = 0;
        while (nextDue(r) <= t && guard++ < 120) {
          const date = nextDue(r), id = await occId(r.id, date);
          if (!st.txs.some(x => x.id === id)) {
            const tx = { id, type: r.type, amount: r.amount, category: r.category, note: r.note || "", date, receipt_path: null, rep: r.id, created_at: new Date().toISOString() };
            await putEnc("transactions", tx);
            st.txs = [tx, ...st.txs]; added++;
          }
          r.upto = date; moved = true;
        }
      }
      if (moved) await saveSettings();
      if (added) { render(); toast(added === 1 ? T("1 repeating entry added") : added + " " + T("repeating entries added")); }
    } catch (_) {} finally { repRunning = false; }
  }
  const everyText = r => r.every === "week"
    ? "Every " + new Date(r.start + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long" })
    : "Every month on the " + ordinal(Number(r.start.slice(8, 10)));
  function ordinal(n) { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function renderRepeats() {
    const list = reps();
    if (!list.length) { $("repList").innerHTML = '<div class="empty">Nothing repeating yet. When you add your salary, rent or a subscription, choose “Every month” and it will add itself.</div>'; return; }
    $("repList").innerHTML = list.map(r => {
      const inc = r.type === "income", nd = new Date(nextDue(r) + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
      return '<div class="plan"><span class="tick period" aria-hidden="true" style="color:' + catColor(r.category, r.type) + '"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg></span>' +
        '<button type="button" class="body" data-rep="' + esc(r.id) + '"><div class="t1">' + esc(r.note || r.category) + '</div><div class="t2">' + esc(everyText(r)) + ' · next ' + esc(nd) + (r.remind != null ? " · 🔔" : "") + '</div></button>' +
        '<span class="amt num ' + (inc ? "in" : "out") + '">' + (inc ? "+" : "−") + esc(money(r.amount)) + '</span>' +
        '<button type="button" class="iconb" data-rstop="' + esc(r.id) + '" aria-label="Stop repeating ' + esc(r.note || r.category) + '">' + BIN + '</button></div>';
    }).join("");
  }
  $("repList").addEventListener("click", async e => {
    const o = e.target.closest("[data-rep]"); if (o) return openRepeat(o.dataset.rep);
    const b = e.target.closest("[data-rstop]"); if (!b) return;
    if (b.dataset.confirm !== "1") { b.dataset.confirm = "1"; b.classList.add("armed"); toast(T("Tap the bin again to stop it. Entries already added stay.")); setTimeout(() => { b.dataset.confirm = ""; b.classList.remove("armed"); }, 3000); return; }
    st.settings.recurring = reps().filter(r => r.id !== b.dataset.rstop);
    render();
    try { await saveSettings(); toast(T("Stopped. Entries already added stay in your journal.")); } catch (_) { toast("Couldn't save. Try again."); }
  });
  $("repChips").addEventListener("click", e => {
    const b = e.target.closest("[data-r]"); if (!b) return;
    ed.repeat = b.dataset.r; syncRepeat();
  });
  function syncRepeat() {
    document.querySelectorAll("#repChips [data-r]").forEach(c => c.setAttribute("aria-pressed", String(c.dataset.r === (ed.repeat || ""))));
    const d = $("fDate").value || today();
    $("repHint").classList.toggle("hidden", !ed.repeat);
    if (ed.repeat) $("repHint").textContent = everyText({ every: ed.repeat, start: d }) + ", starting " + new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + ". You can stop it in Plans.";
  }

  /* ---------- daily reminder (a notification, even when the app is closed) ---------- */
  const pushOK = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent), standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  (() => { const sel = $("rTime"); for (let h = 6; h <= 23; h++) for (const m of ["00", "30"]) { const v = String(h).padStart(2, "0") + ":" + m; sel.add(new Option(v, v)); } sel.value = "20:00"; })();
  function b64u(s) { const p = "=".repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); }
  // The app's background worker; gives up after a few seconds instead of waiting forever (e.g. private browsing).
  const swReady = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error("no service worker")), 4000))]);
  async function mySub() { try { const r = await swReady(); return await r.pushManager.getSubscription(); } catch (_) { return null; } }
  async function renderReminder() {
    const on = $("rOn"), note = $("rNote");
    if (!pushOK()) {
      on.disabled = true; on.checked = false; $("rTimeRow").classList.add("hidden");
      note.textContent = isIOS && !standalone ? "On iPhone, add My Money to your Home Screen first (Share → Add to Home Screen), then turn this on from there." : "This browser can't show reminders.";
      return;
    }
    on.disabled = false;
    const sub = await mySub();
    let row = null;
    if (sub) { const { data } = await sb.from("push_subs").select("remind_at, daily").eq("endpoint", sub.endpoint).maybeSingle(); row = data; }
    if (row && row.daily === false) row = null;
    on.checked = !!row; $("rTimeRow").classList.toggle("hidden", !row);
    if (row) $("rTime").value = row.remind_at;
    note.textContent = Notification.permission === "denied" ? "Notifications are blocked for My Money. Allow them in your phone's settings to use this." :
      row ? "Skipped on days you've already added something." : "";
  }
  async function saveReminder(sub, daily = true) {
    const j = sub.toJSON();
    const row = { endpoint: sub.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, remind_at: $("rTime").value, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "Indian/Mauritius", lang: (window.I18N && I18N.lang) || "en", user_id: st.user.id, daily };
    const { error } = await sb.from("push_subs").upsert(row, { onConflict: "endpoint" });
    if (error) throw error;
  }
  $("rOn").addEventListener("change", async () => {
    const on = $("rOn");
    try {
      if (on.checked) {
        const sub = await pushSub();
        if (!sub) { on.checked = false; return renderReminder(); }
        await saveReminder(sub, true);
        toast(T("Reminder on. See you at") + " " + $("rTime").value);
      } else {
        const sub = await mySub();
        if (sub) {
          // Rate alerts still need this phone, so keep it and only stop the daily reminder.
          const { data: al } = await sb.from("rate_alerts").select("id").is("fired_at", null);
          if (al && al.length) await sb.from("push_subs").update({ daily: false }).eq("endpoint", sub.endpoint);
          else { await sb.from("push_subs").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe().catch(() => {}); }
        }
        toast(T("Reminder off"));
      }
    } catch (_) { on.checked = !on.checked; toast(netMsg()); }
    renderReminder();
  });
  // Ask the phone for notifications and sign it up. Returns null if the person says no.
  async function pushSub() {
    if (!pushOK()) return null;
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return null;
    const { data, error } = await sb.functions.invoke("push", { method: "GET" });
    if (error || !data || !data.publicKey) throw error || new Error("no key");
    const reg = await swReady();
    return (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(data.publicKey) });
  }
  $("rTime").addEventListener("change", async () => { const sub = await mySub(); if (sub && $("rOn").checked) { try { await saveReminder(sub); toast(T("Reminder moved to") + " " + $("rTime").value); } catch (_) { toast(netMsg()); } } });
  // Added something today: no reminder needed tonight.
  let activeDay = "";
  function markActive() {
    const d = today(); if (activeDay === d || !st.user || !pushOK()) return; activeDay = d;
    sb.from("push_subs").update({ last_active: d }).eq("user_id", st.user.id).then(() => {}, () => {});
  }
  // Tapping the reminder opens the expense form.
  function openFromReminder() { if (st.key && !$("entryOv").classList.contains("open")) { showTab("home"); openEntry({ type: "expense" }); } }
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => { if (!e.data) return; if (e.data.type === "add-expense") openFromReminder(); if (e.data.type === "open-rates" && st.key) showTab("rates"); if (e.data.type === "open-tab" && st.key) showTab(e.data.tab); if (e.data.type === "open-recap" && st.key) openRecap(shiftMonth(ym(new Date()), -1)); });
  const tabM = location.search.match(/[?&]tab=(home|journal|plans|rates)/);
  let wantAdd = /[?&]add=expense/.test(location.search), wantRates = !!tabM, wantRates0 = tabM ? tabM[1] : "home", wantRecap = /[?&]recap=1/.test(location.search);
  if (wantAdd || wantRates || wantRecap) history.replaceState(null, "", location.pathname);

  /* ---------- accounts: cash, bank card, mobile money ---------- */
  const DEF_ACCTS = [{ id: "cash", name: "Cash", icon: "💵", start: 0 }, { id: "bank", name: "Bank", icon: "💳", start: 0 }];
  const accts = () => (st.settings.accounts && st.settings.accounts.length ? st.settings.accounts : DEF_ACCTS).map(a => (a.id === "cash" && a.name === "Cash") || (a.id === "bank" && a.name === "Bank") ? { ...a, name: T(a.name) } : a);
  const acctOf = id => accts().find(a => a.id === id);
  const acctLabel = id => { const a = acctOf(id); return a ? a.icon + " " + a.name : ""; };
  const ACCT_ICONS = ["💵", "💳", "🏦", "📱", "👛", "🐷", "💼", "🌍"];
  function acctBalance(id) {
    const a = acctOf(id); let b = a ? Number(a.start) || 0 : 0;
    for (const t of st.txs) if (t.acct === id) b += t.type === "income" ? t.amount : -t.amount;
    for (const m of st.moves) { if (m.from === id) b -= m.amount; if (m.to === id) b += m.amount; }
    for (const d of st.debts) {
      if (d.acct === id) b += d.dir === "lent" ? -d.amount : d.amount;
      for (const x of d.back || []) if (x.acct === id) b += d.dir === "lent" ? x.amount : -x.amount;
    }
    for (const g of st.goals) for (const x of g.ins || []) if (x.acct === id) b -= x.amount;
    return b;
  }
  // Cash and bank are optional: on if switched on, or (never chosen) if they already use it.
  const cashBankOn = () => st.settings.cashBank === true || (st.settings.cashBank !== false && acctsUsed());
  const acctsUsed = () => st.txs.some(t => t.acct) || st.moves.length || accts().some(a => Number(a.start)) || st.debts.some(d => d.acct) || st.goals.some(g => (g.ins || []).some(x => x.acct));
  // Each kind of money gets its own colour and picture: foreign savings green, cash blue, bank rose, others violet.
  const ACCT_SVG = {
    foreign: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/></svg>',
    cash: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="7" width="20" height="11" rx="2" fill="#2fa84f"/><rect x="2" y="5" width="20" height="11" rx="2" fill="#43c463"/><circle cx="12" cy="10.5" r="2.6" fill="#2a9147"/><rect x="10.6" y="5" width="2.8" height="11" fill="#f2c230"/></svg>',
    bank: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5 21.5 7.5v1.6h-19V7.5z"/><rect x="4.5" y="10.4" width="2.4" height="7"/><rect x="9" y="10.4" width="2.4" height="7"/><rect x="13.1" y="10.4" width="2.4" height="7"/><rect x="17.3" y="10.4" width="2.4" height="7"/><rect x="2.5" y="18.4" width="19" height="2.4" rx=".6"/></svg>',
    other: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="3.5" y="8" width="17" height="11" rx="2.5"/><circle cx="16" cy="13.5" r="1.3" fill="currentColor"/></svg>'
  };
  const acctKind = a => a.id === "cash" || /cash|liquide|kas/i.test(a.name) ? "cash" : a.id === "bank" || /bank|banque|mcb|sbm|absa|card|carte/i.test(a.name) ? "bank" : "other";
  const WAVE = '<svg class="awave" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 34 C50 34 80 30 110 22 C140 14 170 6 200 8 L200 40 L0 40 Z"/></svg>';
  function acctCard(kind, attrs, name, amt, neg) {
    return '<button type="button" class="acct k-' + kind + '" ' + attrs + '><span class="atop"><span class="aic">' + ACCT_SVG[kind] + '</span><span class="an">' + esc(name) + '</span></span><b class="num' + (neg ? " neg" : "") + '">' + esc(amt) + '</b>' + WAVE + '</button>';
  }
  // Money kept in other currencies, as one card on Home that opens the cards.
  function cardsChip() {
    const cs = st.cards || []; if (!cs.length) return "";
    let w = 0; for (const cd of cs) { const s = cardStats(cd); if (s.worth != null) w += s.worth; }
    return acctCard("foreign", 'data-cards="1"', T("Foreign savings"), "≈ " + fmtHome0(w), false);
  }
  function renderAccts() {
    if (!cashBankOn()) { $("acctStrip").innerHTML = cardsChip(); return; }
    $("acctStrip").innerHTML = cardsChip() + accts().map(a => { const b = acctBalance(a.id); return acctCard(acctKind(a), 'data-acct="' + esc(a.id) + '"', a.name, money(b), b < 0); }).join("") +
      '<button type="button" class="acct move" data-move="1" aria-label="' + esc(T("Move money")) + '"><span class="aic">⇄</span><span class="an">' + esc(T("Move money")) + '</span></button>';
  }
  function renderAcctChips() {
    $("acctChips").innerHTML = accts().map(a => '<button type="button" class="chip" data-a="' + esc(a.id) + '" aria-pressed="' + (ed.acct === a.id) + '">' + esc((acctKind(a) === "bank" ? "🏦" : acctKind(a) === "cash" ? "💵" : a.icon) + " " + a.name) + '</button>').join("");
  }
  // Every entry says where the money is: cash or bank. One is always picked: the last one used for this kind of entry.
  function defaultAcct(type) {
    const s = st.settings, want = (s.lastAcctBy || {})[type] || (type === "income" ? "bank" : "cash");
    return accts().some(a => a.id === want) ? want : (accts()[0] || {}).id || "";
  }
  $("acctChips").addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (!b) return; ed.acct = b.dataset.a; ed.acctTouched = true; renderAcctChips(); });
  $("acctStrip").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.cards) { showTab("rates"); setTimeout(() => $("cardsCard").scrollIntoView({ behavior: "smooth", block: "start" }), 80); } else if (b.dataset.move) openMove(); else openAcct(b.dataset.acct); });
  $("sCashBank").addEventListener("change", () => {
    st.settings.cashBank = $("sCashBank").checked;
    $("acctSetRow").classList.toggle("hidden", !st.settings.cashBank);
    saveSettings().catch(() => toast("Couldn't save. Check your connection.")); render();
  });
  $("openAccts").addEventListener("click", () => { $("setOv").classList.remove("open"); openAcctList(); });

  // A general sheet: html in, handlers out.
  let xh = {};
  function openX(html, handlers) { $("xSheet").innerHTML = html; xh = handlers || {}; $("xOv").classList.add("open"); const f = $("xSheet").querySelector("[autofocus]"); if (f) setTimeout(() => f.focus(), 60); }
  function closeX() { $("xOv").classList.remove("open"); xh = {}; }
  $("xOv").addEventListener("click", e => { if (e.target === $("xOv")) return closeX(); const b = e.target.closest("[data-x]"); if (!b) return; e.preventDefault(); if (b.dataset.x === "close") return closeX(); if (xh[b.dataset.x]) xh[b.dataset.x](b); });
  $("xSheet").addEventListener("submit", e => { e.preventDefault(); if (xh.submit) xh.submit(); });
  $("xSheet").addEventListener("input", e => { if (xh.input) xh.input(e.target); });
  $("xSheet").addEventListener("change", e => { if (xh.input) xh.input(e.target); });
  const xErr = m => { const el = $("xSheet").querySelector(".err"); if (el) el.textContent = m || ""; };
  const num = id => parseFloat(String(($(id) || {}).value || "").replace(/[^0-9.]/g, ""));
  const chipsHtml = (name, list, sel) => '<div class="chips" data-group="' + name + '">' + list.map(([v, l]) => '<button type="button" class="chip" data-x="pick" data-g="' + name + '" data-v="' + esc(v) + '" aria-pressed="' + (v === sel) + '">' + esc(l) + '</button>').join("") + '</div>';
  const picked = name => { const b = $("xSheet").querySelector('[data-g="' + name + '"][aria-pressed="true"]'); return b ? b.dataset.v : ""; };
  const pickHandler = b => { $("xSheet").querySelectorAll('[data-g="' + b.dataset.g + '"]').forEach(c => c.setAttribute("aria-pressed", String(c === b))); if (xh.picked) xh.picked(b.dataset.g, b.dataset.v); };
  const acctChoices = () => accts().map(a => [a.id, a.icon + " " + a.name]);
  async function saveKind(obj) { await putEnc("lists", obj); }

  function openAcct(id) {
    const a = acctOf(id); if (!a) return;
    const rows = [
      ...st.txs.filter(t => t.acct === id).map(t => ({ date: t.date, label: t.note || t.category, amt: t.type === "income" ? t.amount : -t.amount })),
      ...st.moves.filter(m => m.from === id || m.to === id).map(m => ({ date: m.date, label: (m.from === id ? "→ " + acctLabel(m.to) : "← " + acctLabel(m.from)) + (m.note ? " · " + m.note : ""), amt: m.from === id ? -m.amount : m.amount })),
      ...st.debts.filter(d => d.acct === id).map(d => ({ date: d.date, label: (d.dir === "lent" ? T("Lent to") + " " : T("Borrowed from") + " ") + d.who, amt: d.dir === "lent" ? -d.amount : d.amount })),
      ...st.goals.flatMap(g => (g.ins || []).filter(x => x.acct === id).map(x => ({ date: x.date, label: (g.emoji || "🎯") + " " + g.name, amt: -x.amount })))
    ].sort((p, q) => (q.date || "").localeCompare(p.date || "")).slice(0, 25);
    openX('<h2 id="xTitle">' + esc(a.icon + " " + a.name) + '</h2><div class="bigbal num">' + esc(money(acctBalance(id))) + '</div>' +
      '<div class="xlist">' + (rows.length ? rows.map(r => '<div class="xrow"><span><span class="t1">' + esc(r.label) + '</span><span class="sub">' + esc(new Date(r.date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })) + '</span></span><b class="num ' + (r.amt < 0 ? "out" : "in") + '">' + (r.amt < 0 ? "−" : "+") + esc(money(Math.abs(r.amt))) + '</b></div>').join("") : '<div class="empty">' + esc(T("Nothing in this account yet. Choose it under “Paid with” when you add an expense.")) + '</div>') + '</div>' +
      '<div class="actions"><button type="button" class="btn" data-x="edit">' + esc(T("Edit")) + '</button><button type="button" class="btn" data-x="move">⇄ ' + esc(T("Move money")) + '</button><div class="right"><button type="button" class="btn primary" data-x="close">' + esc(T("Close")) + '</button></div></div>',
      { edit: () => openAcctEdit(id), move: () => openMove(id) });
  }
  function openAcctList() {
    openX('<h2 id="xTitle">' + esc(T("Your accounts")) + '</h2><div class="xlist">' + accts().map(a => '<button type="button" class="xrow" data-x="one" data-id="' + esc(a.id) + '"><span><span class="t1">' + esc(a.icon + " " + a.name) + '</span></span><b class="num">' + esc(money(acctBalance(a.id))) + '</b></button>').join("") + '</div>' +
      '<p class="sub" style="margin-top:8px">' + esc(T("Entries from before accounts existed stay unassigned and still count in your totals.")) + '</p>' +
      '<div class="actions"><button type="button" class="btn" data-x="add">+ ' + esc(T("Add account")) + '</button><div class="right"><button type="button" class="btn primary" data-x="close">' + esc(T("Done")) + '</button></div></div>',
      { one: b => openAcctEdit(b.dataset.id), add: () => openAcctEdit(null) });
  }
  function openAcctEdit(id) {
    const a = id ? acctOf(id) : { id: null, name: "", icon: "📱", start: 0 };
    openX('<h2 id="xTitle">' + esc(id ? T("Edit account") : T("New account")) + '</h2>' +
      '<div class="field"><label for="xName">' + esc(T("Name")) + '</label><input id="xName" maxlength="24" value="' + esc(a.name) + '" placeholder="' + esc(T("e.g. Juice, MCB card")) + '" autofocus></div>' +
      '<div class="field"><label for="xStart">' + esc(T("How much is in it now")) + '</label><input id="xStart" inputmode="decimal" value="' + (id ? acctBalance(id).toFixed(2) : "") + '" placeholder="0.00"><span class="sub">' + esc(T("Type what your cash or bank really has. Your entries stay as they are.")) + '</span></div><div class="err"></div>' +
      '<div class="actions">' + (id && accts().length > 1 ? '<button type="button" class="btn danger" data-x="del">' + esc(T("Delete")) + '</button>' : "") + '<div class="right"><button type="button" class="btn ghost" data-x="back">' + esc(T("Cancel")) + '</button><button type="submit" class="btn primary">' + esc(T("Save")) + '</button></div></div>',
      { pick: pickHandler, back: openAcctList,
        del: async b => { if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = T("Tap again to delete"); return; } st.settings.accounts = (st.settings.accounts && st.settings.accounts.length ? st.settings.accounts : DEF_ACCTS).filter(x => x.id !== id); await saveSettings().catch(() => {}); render(); openAcctList(); toast(T("Account removed. Its entries stay, unassigned.")); },
        submit: async () => {
          const name = $("xName").value.trim(); if (!name) return xErr(T("Give it a name."));
          // The amount typed is what's in it now; keep the entries and work out the starting amount from them.
          const raw0 = String($("xStart").value).trim(), want = raw0 === "" ? null : parseFloat(raw0.replace(/[^0-9.-]/g, ""));
          if (raw0 !== "" && !isFinite(want)) return xErr(T("Enter an amount."));
          const moved = id ? acctBalance(id) - (Number(a.start) || 0) : 0;
          const start = want == null ? (Number(a.start) || 0) : Math.round((want - moved) * 100) / 100;
          const next = { id: id || uuid(), name, icon: a.icon || "💵", start };
          const raw = st.settings.accounts && st.settings.accounts.length ? st.settings.accounts : DEF_ACCTS;
          st.settings.accounts = id ? raw.map(x => x.id === id ? next : x) : [...raw, next];
          try { await saveSettings(); } catch (_) { return xErr(netMsg()); }
          render(); openAcctList();
        } });
  }
  function openMove(fromId) {
    const list = accts(), from = fromId || list[1 % list.length].id, to = (list.find(a => a.id !== from) || list[0]).id;
    openX('<h2 id="xTitle">' + esc(T("Move money")) + '</h2><p class="sub">' + esc(T("Like taking cash out at an ATM. It doesn't count as spending.")) + '</p>' +
      '<div class="ask" style="margin:8px 0">' + esc(T("From")) + '</div>' + chipsHtml("from", acctChoices(), from) +
      '<div class="ask" style="margin:8px 0">' + esc(T("To")) + '</div>' + chipsHtml("to", acctChoices(), to) +
      '<div class="field"><label for="xAmt">' + esc(T("How much")) + '</label><input id="xAmt" class="big" inputmode="decimal" placeholder="0.00" autofocus></div>' +
      '<div class="field"><label for="xNote">' + esc(T("Note (optional)")) + '</label><input id="xNote" maxlength="60"></div><div class="err"></div>' +
      '<div class="actions"><div class="right"><button type="button" class="btn ghost" data-x="close">' + esc(T("Cancel")) + '</button><button type="submit" class="btn primary">' + esc(T("Move")) + '</button></div></div>',
      { pick: pickHandler, submit: async () => {
        const f = picked("from"), t = picked("to"), amt = num("xAmt");
        if (!(amt > 0)) return xErr(T("Enter an amount above zero.")); if (f === t) return xErr(T("Pick two different accounts."));
        const m = { id: uuid(), kind: "move", from: f, to: t, amount: Math.round(amt * 100) / 100, note: $("xNote").value.trim().slice(0, 60), date: today(), created_at: new Date().toISOString() };
        try { await saveKind(m); } catch (_) { return xErr(netMsg()); }
        st.moves = [m, ...st.moves]; closeX(); render(); toast(T("Moved") + " " + money(m.amount) + " · " + acctLabel(f) + " → " + acctLabel(t));
      } });
  }

  /* ---------- lent & borrowed ---------- */
  const debtLeft = d => d.amount - (d.back || []).reduce((a, x) => a + x.amount, 0);
  function renderDebts() {
    const open = st.debts.filter(d => !d.done_at), done = st.debts.filter(d => d.done_at);
    const owed = open.filter(d => d.dir === "lent").reduce((a, d) => a + debtLeft(d), 0), owe = open.filter(d => d.dir === "borrowed").reduce((a, d) => a + debtLeft(d), 0);
    if (!st.debts.length) { $("debtList").innerHTML = '<div class="empty">' + esc(T("Lent a friend money, or borrowed some? Add it here and tick it off when it's paid back.")) + '</div>'; return; }
    const t = today();
    const row = d => { const left = debtLeft(d), lent = d.dir === "lent";
      return '<div class="debt' + (d.done_at ? " done" : "") + '"><span class="who" style="background:hsl(' + hueOf(d.who || "?") + ' 45% 42%)">' + esc((d.who || "?").charAt(0).toUpperCase()) + '</span>' +
        '<button type="button" class="body" data-debt="' + esc(d.id) + '"><div class="t1">' + esc(lent ? d.who + " " + T("owes you") : T("You owe") + " " + d.who) + '</div><div class="t2">' + esc([d.note, new Date(d.date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })].filter(Boolean).join(" · ")) +
        (d.remind && !d.done_at ? ' <span class="pill ' + (d.remind <= t ? "bad" : "accent") + '">' + esc(d.remind <= t ? T("due") : T("remind") + " " + new Date(d.remind + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })) + '</span>' : "") + (left < d.amount && !d.done_at ? ' <span class="pill">' + esc(money(d.amount - left)) + ' ' + esc(T("back")) + '</span>' : "") + '</div></button>' +
        '<b class="num ' + (lent ? "in" : "out") + '">' + esc(money(d.done_at ? d.amount : left)) + '</b>' +
        (d.done_at ? '<span class="tick on" aria-hidden="true">✓</span>' : '<button type="button" class="tick" data-dback="' + esc(d.id) + '" aria-label="' + esc(T("Paid back")) + '">✓</button>') + '</div>'; };
    $("debtList").innerHTML = '<div class="owed"><div class="in"><span>' + esc(T("Owed to you")) + '</span><b class="num">' + esc(money(owed)) + '</b></div><div class="out"><span>' + esc(T("You owe")) + '</span><b class="num">' + esc(money(owe)) + '</b></div></div>' +
      open.map(row).join("") + (done.length ? '<button type="button" class="donetoggle" id="debtDoneT">' + esc(st.showDebtDone ? T("Hide paid back") : T("Paid back") + " (" + done.length + ")") + '</button>' + (st.showDebtDone ? done.map(row).join("") : "") : "");
  }
  $("debtList").addEventListener("click", e => {
    if (e.target.closest("#debtDoneT")) { st.showDebtDone = !st.showDebtDone; return renderDebts(); }
    const b = e.target.closest("[data-dback]"); if (b) return openDebtBack(b.dataset.dback);
    const d = e.target.closest("[data-debt]"); if (d) openDebt(d.dataset.debt);
  });
  $("addDebt").addEventListener("click", () => openDebt(null));
  function openDebt(id) {
    const d = id ? st.debts.find(x => x.id === id) : { dir: "lent", who: "", amount: "", note: "", date: today(), remind: "", acct: st.settings.lastAcct || "" };
    openX('<h2 id="xTitle">' + esc(T("Lent or borrowed")) + '</h2>' + chipsHtml("dir", [["lent", T("I lent money")], ["borrowed", T("I borrowed")]], d.dir) +
      '<div class="field"><label for="xWho" id="xWhoL">' + esc(d.dir === "lent" ? T("To who") : T("From who")) + '</label><input id="xWho" maxlength="30" value="' + esc(d.who) + '" autofocus></div>' +
      '<div class="row2"><div class="field"><label for="xAmt">' + esc(T("How much")) + '</label><input id="xAmt" class="big" inputmode="decimal" value="' + (d.amount || "") + '" placeholder="0.00"></div><div class="field"><label for="xDate">' + esc(T("Date")) + '</label><input id="xDate" type="date" value="' + esc(d.date) + '"></div></div>' +
      '<div class="field"><label for="xNote">' + esc(T("What for (optional)")) + '</label><input id="xNote" maxlength="60" value="' + esc(d.note || "") + '"></div>' +
      '<div class="field"><label for="xRem">' + esc(T("Remind me on (optional)")) + '</label><input id="xRem" type="date" value="' + esc(d.remind || "") + '"></div>' +
      (cashBankOn() ? '<div class="ask" style="margin:8px 0" id="xAcL">' + esc(d.dir === "lent" ? T("Paid with") : T("Received in")) + '</div>' + chipsHtml("acct", acctChoices(), d.acct) : "") + '<div class="err"></div>' +
      '<div class="actions">' + (id ? '<button type="button" class="btn danger" data-x="del">' + esc(T("Delete")) + '</button>' : "") + '<div class="right"><button type="button" class="btn ghost" data-x="close">' + esc(T("Cancel")) + '</button><button type="submit" class="btn primary">' + esc(T("Save")) + '</button></div></div>',
      { pick: b => { if (b.dataset.g === "acct" && b.getAttribute("aria-pressed") === "true") { b.setAttribute("aria-pressed", "false"); return; } pickHandler(b); },
        picked: (g, v) => { if (g === "dir") { $("xWhoL").textContent = v === "lent" ? T("To who") : T("From who"); if ($("xAcL")) $("xAcL").textContent = v === "lent" ? T("Paid with") : T("Received in"); } },
        del: async b => { if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = T("Tap again to delete"); return; } const { error } = await delRow("lists", id); if (error) return xErr(netMsg()); st.debts = st.debts.filter(x => x.id !== id); closeX(); render(); updatePushJobs(); },
        submit: async () => {
          const who = $("xWho").value.trim(), amt = num("xAmt");
          if (!who) return xErr(T("Who is it?")); if (!(amt > 0)) return xErr(T("Enter an amount above zero."));
          const next = { ...(id ? d : { id: uuid(), kind: "debt", back: [], created_at: new Date().toISOString() }), dir: picked("dir") || "lent", who: who.slice(0, 30), amount: Math.round(amt * 100) / 100, note: $("xNote").value.trim().slice(0, 60), date: $("xDate").value || today(), remind: $("xRem").value || "", acct: picked("acct") || "" };
          try { await saveKind(next); } catch (_) { return xErr(netMsg()); }
          st.debts = id ? st.debts.map(x => x.id === id ? next : x) : [...st.debts, next]; closeX(); render();
          if (next.remind && !next.done_at) ensurePush().then(ok => { updatePushJobs(); if (!ok) toast(T("Allow notifications for My Money so it can tell you.")); }); else updatePushJobs();
          toast(next.dir === "lent" ? next.who + " " + T("owes you") + " " + money(next.amount) : T("You owe") + " " + next.who + " " + money(next.amount));
        } });
  }
  function openDebtBack(id) {
    const d = st.debts.find(x => x.id === id); if (!d) return; const left = debtLeft(d), lent = d.dir === "lent";
    openX('<h2 id="xTitle">' + esc(lent ? d.who + " " + T("paid you back?") : T("You paid") + " " + d.who + " " + T("back?")) + '</h2>' +
      '<div class="fconv">' + esc(money(left)) + (d.note ? " · " + esc(d.note) : "") + '</div>' +
      '<div class="ask" style="margin:8px 0">' + esc(T("How much")) + '</div>' + chipsHtml("how", [["all", T("All") + " " + money(left)], ["part", T("Part of it")]], "all") +
      '<div class="field hidden" id="xPartF"><label for="xAmt">' + esc(T("Amount")) + '</label><input id="xAmt" inputmode="decimal" placeholder="0.00"></div>' +
      (cashBankOn() ? '<div class="ask" style="margin:8px 0">' + esc(lent ? T("Into") : T("Paid with")) + '</div>' + chipsHtml("acct", acctChoices(), d.acct || "") : "") + '<div class="err"></div>' +
      '<div class="actions"><div class="right"><button type="button" class="btn ghost" data-x="close">' + esc(T("Not yet")) + '</button><button type="submit" class="btn primary">' + esc(T("Paid back")) + ' ✓</button></div></div>',
      { pick: pickHandler, picked: (g, v) => { if (g === "how") $("xPartF").classList.toggle("hidden", v !== "part"); },
        submit: async () => {
          const amt = picked("how") === "part" ? num("xAmt") : left;
          if (!(amt > 0)) return xErr(T("Enter an amount above zero."));
          const back = [...(d.back || []), { date: today(), amount: Math.round(Math.min(amt, left) * 100) / 100, acct: picked("acct") || "" }];
          const next = { ...d, back, done_at: amt >= left - 0.005 ? new Date().toISOString() : null };
          try { await saveKind(next); } catch (_) { return xErr(netMsg()); }
          st.debts = st.debts.map(x => x.id === id ? next : x); closeX(); render(); updatePushJobs();
          toast(next.done_at ? T("All paid back ✓") : money(amt) + " " + T("back") + " · " + money(debtLeft(next)) + " " + T("to go"));
        } });
  }

  /* ---------- savings goals ---------- */
  const goalSaved = g => (g.ins || []).reduce((a, x) => a + x.amount, 0);
  function goalPutThisMonth() { const m = ym(new Date()); return st.goals.reduce((a, g) => a + (g.ins || []).filter(x => (x.date || "").startsWith(m)).reduce((b, x) => b + x.amount, 0), 0); }
  function monthsTo(by) { if (!by) return null; const [y, m] = by.split("-").map(Number), n = new Date(); return Math.max(1, (y - n.getFullYear()) * 12 + (m - 1 - n.getMonth()) + 1); }
  function goalInfo(g) {
    const saved = goalSaved(g), left = Math.max(0, g.target - saved), pct = g.target > 0 ? Math.min(1, saved / g.target) : 0, months = monthsTo(g.by);
    let status = null;
    if (g.by && left > 0) {
      const start = new Date(g.created_at || Date.now()), [y, m] = g.by.split("-").map(Number), end = new Date(y, m, 0, 23), now = Date.now();
      const expected = g.target * Math.min(1, Math.max(0, (now - start) / ((end - start) || 1)));
      status = saved >= expected * 0.9 ? "on" : now - start < 21 * 86400e3 ? null : "behind";
    }
    return { saved, left, pct, months, perMonth: months && left > 0 ? left / months : null, status };
  }
  function ring(pct, col) { const c = 2 * Math.PI * 21; return '<svg class="ring" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="21" fill="none" stroke="var(--tile)" stroke-width="7"/><circle cx="26" cy="26" r="21" fill="none" stroke="' + col + '" stroke-width="7" stroke-linecap="round" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + (c * (1 - pct)).toFixed(1) + '" transform="rotate(-90 26 26)"/>' + (pct >= 1 ? '<text x="26" y="31" text-anchor="middle" font-size="16" fill="' + col + '">✓</text>' : '<text x="26" y="30" text-anchor="middle" font-size="11" font-weight="800" fill="var(--ink)">' + Math.round(pct * 100) + '%</text>') + '</svg>'; }
  function renderGoals() {
    if (!st.goals.length) { $("goalList").innerHTML = '<div class="empty">' + esc(T("Saving for something, like a laptop or a trip? Make it a goal and see how much to put away each month.")) + '</div>'; return; }
    $("goalList").innerHTML = st.goals.map(g => { const i = goalInfo(g), done = i.left <= 0, col = done ? "var(--good)" : i.status === "behind" ? "var(--warn)" : "var(--good)";
      return '<button type="button" class="goal" data-goal="' + esc(g.id) + '">' + ring(i.pct, col) + '<span><span class="t1">' + esc((g.emoji || "🎯") + " " + g.name) + '</span>' +
        '<span class="t2">' + esc(done ? T("Reached") + " · " + money(g.target) : money(i.saved) + " " + T("of") + " " + money(g.target) + (g.by ? " · " + T("by") + " " + new Date(g.by + "-15T12:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "")) + '</span>' +
        (!done && (i.status || i.perMonth) ? '<span class="t2">' + (i.status ? '<span class="pill ' + (i.status === "on" ? "good" : "warn") + '">' + esc(T(i.status === "on" ? "on track" : "a bit behind")) + '</span> ' : "") + (i.perMonth ? esc(T("save") + " " + money(Math.ceil(i.perMonth)) + "/" + T("month")) : "") + '</span>' : "") + '</span></button>'; }).join("");
  }
  $("goalList").addEventListener("click", e => { const b = e.target.closest("[data-goal]"); if (b) openGoalPut(b.dataset.goal); });
  $("addGoal").addEventListener("click", () => openGoal(null));
  const GOAL_EMOJI = ["💻", "✈️", "📱", "🎓", "🚗", "🏠", "🎁", "💍", "🎧", "🛟"];
  function openGoal(id) {
    const g = id ? st.goals.find(x => x.id === id) : { name: "", emoji: "🎯", target: "", by: "" };
    openX('<h2 id="xTitle">' + esc(id ? T("Edit goal") : T("New savings goal")) + '</h2>' +
      '<div class="field"><label for="xName">' + esc(T("What for")) + '</label><input id="xName" maxlength="30" value="' + esc(g.name) + '" placeholder="' + esc(T("e.g. Laptop")) + '" autofocus></div>' +
      chipsHtml("emoji", GOAL_EMOJI.map(x => [x, x]), g.emoji) +
      '<div class="row2"><div class="field"><label for="xAmt">' + esc(T("How much")) + '</label><input id="xAmt" class="big" inputmode="decimal" value="' + (g.target || "") + '" placeholder="0.00"></div><div class="field"><label for="xBy">' + esc(T("By when (optional)")) + '</label><input id="xBy" type="month" value="' + esc(g.by || "") + '"></div></div>' +
      '<div class="fconv hidden" id="xPer"></div><div class="err"></div>' +
      '<div class="actions">' + (id ? '<button type="button" class="btn danger" data-x="del">' + esc(T("Delete")) + '</button>' : "") + '<div class="right"><button type="button" class="btn ghost" data-x="close">' + esc(T("Cancel")) + '</button><button type="submit" class="btn primary">' + esc(id ? T("Save") : T("Create goal")) + '</button></div></div>',
      { pick: pickHandler,
        del: async b => { if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = T("Tap again to delete"); return; } const { error } = await delRow("lists", id); if (error) return xErr(netMsg()); st.goals = st.goals.filter(x => x.id !== id); closeX(); render(); toast(T("Goal deleted. The money in it is free to spend again.")); },
        submit: async () => {
          const name = $("xName").value.trim(), amt = num("xAmt");
          if (!name) return xErr(T("What are you saving for?")); if (!(amt > 0)) return xErr(T("Enter an amount above zero."));
          const next = { ...(id ? g : { id: uuid(), kind: "goal", ins: [], created_at: new Date().toISOString() }), name: name.slice(0, 30), emoji: picked("emoji") || "🎯", target: Math.round(amt * 100) / 100, by: $("xBy").value || "" };
          try { await saveKind(next); } catch (_) { return xErr(netMsg()); }
          st.goals = id ? st.goals.map(x => x.id === id ? next : x) : [...st.goals, next]; closeX(); render();
          toast(id ? T("Saved") : T("Goal created") + " · " + next.name);
        } });
    const per = () => { const a = num("xAmt"), mo = monthsTo($("xBy").value); const show = a > 0 && mo; $("xPer").classList.toggle("hidden", !show); if (show) $("xPer").innerHTML = T("That's about") + ' <b class="num">' + esc(money(Math.ceil((a - (id ? goalSaved(g) : 0)) / mo))) + '</b> ' + esc(T("a month from now.")); };
    $("xAmt").addEventListener("input", per); $("xBy").addEventListener("change", per); per();
  }
  function openGoalPut(id) {
    const g = st.goals.find(x => x.id === id); if (!g) return; const i = goalInfo(g);
    openX('<h2 id="xTitle">' + esc((g.emoji || "🎯") + " " + g.name) + '</h2>' +
      '<div class="bar" style="height:12px"><i style="width:' + Math.round(i.pct * 100) + '%;background:var(--good)"></i></div>' +
      '<p class="sub" style="margin-top:6px">' + esc(money(i.saved) + " " + T("saved") + " · " + money(i.left) + " " + T("to go") + (i.months ? " · " + i.months + " " + T(i.months === 1 ? "month left" : "months left") : "")) + '</p>' +
      chipsHtml("dir", [["in", T("Put in")], ["out", T("Take out")]], "in") +
      '<div class="field"><label for="xAmt">' + esc(T("Amount")) + '</label><input id="xAmt" class="big" inputmode="decimal" placeholder="0.00" value="' + (i.perMonth ? Math.ceil(i.perMonth) : "") + '" autofocus></div>' +
      (cashBankOn() ? '<div class="ask" style="margin:8px 0">' + esc(T("From")) + '</div>' + chipsHtml("acct", acctChoices(), st.settings.lastAcct || "") : "") + '<div class="err"></div>' +
      '<div class="actions"><button type="button" class="btn" data-x="edit">' + esc(T("Edit")) + '</button><div class="right"><button type="button" class="btn ghost" data-x="close">' + esc(T("Cancel")) + '</button><button type="submit" class="btn primary">' + esc(T("Save")) + '</button></div></div>',
      { edit: () => openGoal(id), pick: b => { if (b.dataset.g === "acct" && b.getAttribute("aria-pressed") === "true") { b.setAttribute("aria-pressed", "false"); return; } pickHandler(b); },
        submit: async () => {
          let amt = num("xAmt"); if (!(amt > 0)) return xErr(T("Enter an amount above zero."));
          const out = picked("dir") === "out"; if (out) amt = -Math.min(amt, i.saved);
          if (!amt) return xErr(T("There's nothing in this goal to take out."));
          const next = { ...g, ins: [...(g.ins || []), { date: today(), amount: Math.round(amt * 100) / 100, acct: picked("acct") || "" }] };
          try { await saveKind(next); } catch (_) { return xErr(netMsg()); }
          st.goals = st.goals.map(x => x.id === id ? next : x); closeX(); render();
          const ni = goalInfo(next); toast(ni.left <= 0 ? "🎉 " + T("Goal reached!") : (out ? T("Took out") : T("Added")) + " " + money(Math.abs(amt)) + " · " + Math.round(ni.pct * 100) + "%");
        } });
  }

  /* ---------- bill reminders ---------- */
  function openRepeat(id) {
    const r = reps().find(x => x.id === id); if (!r) return;
    const cur = r.remind == null ? "" : String(r.remind);
    openX('<h2 id="xTitle">' + esc((r.note || r.category) + " · " + money(r.amount)) + '</h2><p class="sub">' + esc(everyText(r)) + " · " + esc(T("next")) + " " + esc(new Date(nextDue(r) + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })) + '</p>' +
      '<div class="ask" style="margin:12px 0 8px">' + esc(T("Remind me")) + '</div>' + chipsHtml("rem", [["", T("Don't")], ["0", T("On the day")], ["1", T("1 day before")], ["3", T("3 days before")]], cur) +
      '<p class="sub" style="margin-top:8px">' + esc(T("The notification just says a bill is due. Names and amounts stay private on your phone.")) + '</p><div class="err"></div>' +
      '<div class="actions"><div class="right"><button type="button" class="btn primary" data-x="save">' + esc(T("Done")) + '</button></div></div>',
      { pick: pickHandler, save: async () => {
        const v = picked("rem"); const remind = v === "" ? null : Number(v);
        if (remind != null && !(await ensurePush())) return xErr(pushOK() ? T("Allow notifications for My Money so it can tell you.") : T("This browser can't show notifications."));
        r.remind = remind;
        try { await saveSettings(); } catch (_) { return xErr(netMsg()); }
        closeX(); render(); updatePushJobs();
        toast(remind == null ? T("No reminder") : T("Reminder set"));
      } });
  }
  // Notifications need the phone signed up; reuse the daily-reminder sign-up without turning the daily one on.
  async function ensurePush() {
    try {
      const sub = await pushSub(); if (!sub) return false;
      const { data: row } = await sb.from("push_subs").select("daily").eq("endpoint", sub.endpoint).maybeSingle();
      if (!row) await saveReminder(sub, false);
      return true;
    } catch (_) { return false; }
  }
  // Tell the server which days to send a reminder: only dates and kinds, no names or amounts.
  let jobsKey = "";
  async function updatePushJobs() {
    if (!st.user || !st.key) return;
    const t = today(), horizon = new Date(Date.now() + 70 * 86400e3).toISOString().slice(0, 10), jobs = [];
    for (const r of reps()) {
      if (r.remind == null) continue;
      let due = nextDue(r), guard = 0;
      while (due <= horizon && guard++ < 12) {
        const d = new Date(due + "T12:00:00"); d.setDate(d.getDate() - r.remind);
        const on = ym(d) + "-" + String(d.getDate()).padStart(2, "0");
        if (on >= t) jobs.push({ send_on: on, kind: "bill", days: r.remind });
        due = addPeriod(due, r.every, Number(r.start.slice(8, 10)));
      }
    }
    for (const d of st.debts) if (!d.done_at && d.remind && d.remind >= t) jobs.push({ send_on: d.remind, kind: "debt", days: 0 });
    const key = JSON.stringify(jobs.sort((a, b) => (a.send_on + a.kind).localeCompare(b.send_on + b.kind)));
    if (key === jobsKey) return;
    try {
      const { error } = await sb.from("push_jobs").delete().eq("user_id", st.user.id);
      if (error) return;
      if (jobs.length) { const { error: e2 } = await sb.from("push_jobs").insert(jobs.map(j => ({ ...j, user_id: st.user.id }))); if (e2) return; }
      jobsKey = key;
    } catch (_) {}
  }

  /* ---------- monthly recap ---------- */
  let rc = { m: null, page: 0, pages: [] };
  function recapData(m) {
    const txs = monthTx(m), s = sums(txs), prevM = shiftMonth(m, -1), p = sums(monthTx(prevM));
    const byCat = {}, byDay = {};
    for (const t of txs) if (t.type !== "income") { byCat[t.category || "Other"] = (byCat[t.category || "Other"] || 0) + t.amount; (byDay[t.date] = byDay[t.date] || { sum: 0, cats: {} }).sum += t.amount; byDay[t.date].cats[t.category] = (byDay[t.date].cats[t.category] || 0) + t.amount; }
    const prevCat = {}; for (const t of monthTx(prevM)) if (t.type !== "income") prevCat[t.category || "Other"] = (prevCat[t.category || "Other"] || 0) + t.amount;
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const big = Object.entries(byDay).sort((a, b) => b[1].sum - a[1].sum)[0];
    const changes = cats.slice(0, 5).map(([c, v]) => ({ c, v, was: prevCat[c] || 0, pct: prevCat[c] ? (v - prevCat[c]) / prevCat[c] * 100 : null }));
    const limits = Object.keys(st.settings.budgets || {}).map(c => ({ c, st: budgetState(c, m) })).filter(x => x.st);
    const goalIn = st.goals.map(g => ({ g, put: (g.ins || []).filter(x => (x.date || "").startsWith(m)).reduce((a, x) => a + x.amount, 0) })).filter(x => x.put);
    return { m, s, p, cats, big, changes, limits, goalIn, any: txs.length > 0 };
  }
  function recapPages(d) {
    const mName = new Date(d.m + "-15T12:00:00").toLocaleDateString("en-GB", { month: "long" }), prevName = new Date(shiftMonth(d.m, -1) + "-15T12:00:00").toLocaleDateString("en-GB", { month: "long" });
    const kept = d.s.i - d.s.o, diff = d.s.o - d.p.o;
    const head = (k, h) => '<div class="rcm">' + esc(k) + '</div><h2 class="rch">' + h + '</h2>';
    const box = (k, v, note) => '<div class="rcbox"><div class="k">' + esc(k) + '</div><div class="v num">' + esc(v) + '</div>' + (note ? '<div class="rn">' + note + '</div>' : "") + '</div>';
    const p1 = head(T("Your") + " " + mName, kept >= 0 ? esc(T("You kept")) + ' <span class="num">' + esc(money(kept)) + '</span> 🎉' : esc(T("You spent")) + ' <span class="num">' + esc(money(-kept)) + '</span> ' + esc(T("more than came in"))) +
      box(T("Money in"), money(d.s.i)) + box(T("Spent"), money(d.s.o), d.p.o ? (diff <= 0 ? "▼ " + esc(money(-diff)) + " " + esc(T("less than")) + " " + esc(prevName) : "▲ " + esc(money(diff)) + " " + esc(T("more than")) + " " + esc(prevName)) : "") +
      (d.big ? box(T("Biggest day"), new Date(d.big[0] + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) + " · " + money(d.big[1].sum), esc(T("Mostly")) + " " + esc(Object.entries(d.big[1].cats).sort((a, b) => b[1] - a[1])[0][0])) : "");
    const top = d.cats[0] ? d.cats[0][1] : 1;
    const ch = d.changes.filter(x => x.pct != null && Math.abs(x.pct) >= 10).slice(0, 3);
    const p2 = head(T("Where it went"), d.cats[0] ? esc(d.cats[0][0]) + " " + esc(T("led")) : esc(T("No spending recorded"))) +
      d.cats.slice(0, 5).map(([c, v]) => '<div class="rccat"><span>' + esc(c) + '</span><span class="rcbar"><i style="width:' + Math.max(4, v / top * 100) + '%"></i></span><span class="num">' + esc(money(v)) + '</span></div>').join("") +
      (d.p.o ? '<div class="rcbox" style="margin-top:12px"><div class="k">' + esc(T("Compared with")) + " " + esc(prevName) + '</div><div class="rn">' + (ch.length ? ch.map(x => esc(x.c) + " <b>" + (x.pct > 0 ? esc(T("up")) : esc(T("down"))) + " " + Math.abs(Math.round(x.pct)) + "%</b>").join("<br>") : esc(T("About the same as before."))) + '</div></div>' : "");
    const keptL = d.limits.filter(x => x.st.left >= 0).length;
    const worst = d.changes.filter(x => x.pct != null && x.pct >= 15).sort((a, b) => b.pct - a.pct)[0];
    const over = d.limits.find(x => x.st.left < 0);
    const tip = over ? T("Over the limit in") + " " + over.c + ". " + T("A limit of about") + " " + money(Math.ceil(over.st.spent / 100) * 100) + " " + T("would fit how you've been spending.") :
      worst ? worst.c + " " + T("went up by") + " " + Math.round(worst.pct) + "%. " + T("Keep an eye on it this month.") : kept >= 0 ? T("Nice month. Try putting part of what you kept into a savings goal.") : T("Spending was more than what came in. Setting a limit or two can help.");
    const p3 = head(T("How you did"), d.limits.length ? keptL + " " + esc(T("of")) + " " + d.limits.length + " " + esc(T("limits kept")) : esc(T("Your month in short"))) +
      (d.limits.length ? '<div class="rcbox"><div class="k">' + esc(T("Spending limits")) + '</div><div class="rn">' + d.limits.map(x => (x.st.left >= 0 ? "✓ " : "✗ ") + esc(x.c) + (x.st.left < 0 ? " (" + esc(T("over by")) + " " + esc(money(-x.st.left)) + ")" : "")).join("<br>") + '</div></div>' : "") +
      (d.goalIn.length ? '<div class="rcbox"><div class="k">' + esc(T("Savings goals")) + '</div><div class="rn">' + d.goalIn.map(x => esc((x.g.emoji || "🎯") + " " + x.g.name) + " +" + esc(money(x.put)) + " → " + Math.round(goalInfo(x.g).pct * 100) + "%").join("<br>") + '</div></div>' : "") +
      '<div class="rcbox"><div class="k">' + esc(T("For this month")) + '</div><div class="rn">' + esc(tip) + '</div></div>';
    return [p1, p2, p3];
  }
  function openRecap(m) {
    const d = recapData(m); if (!d.any) { toast(T("Nothing recorded that month yet.")); return; }
    rc = { m, page: 0, pages: recapPages(d) }; drawRecap();
    $("recapView").classList.remove("hidden"); document.body.classList.add("recapopen");
  }
  function drawRecap() {
    $("rcPage").innerHTML = rc.pages[rc.page];
    $("rcDots").innerHTML = rc.pages.map((_, i) => '<i class="' + (i <= rc.page ? "on" : "") + '"></i>').join("");
    $("rcPrev").classList.toggle("hidden", rc.page === 0);
    $("rcNext").textContent = rc.page === rc.pages.length - 1 ? T("Done") : T("Next") + " ›";
  }
  function closeRecap() { $("recapView").classList.add("hidden"); document.body.classList.remove("recapopen"); }
  $("rcNext").addEventListener("click", () => { if (rc.page < rc.pages.length - 1) { rc.page++; drawRecap(); } else closeRecap(); });
  $("rcPrev").addEventListener("click", () => { if (rc.page > 0) { rc.page--; drawRecap(); } });
  $("rcClose").addEventListener("click", closeRecap);
  $("openRecap").addEventListener("click", () => openRecap(st.month === ym(new Date()) && !monthTx(st.month).length ? shiftMonth(st.month, -1) : st.month));
  // Once a month: last month's recap, the first time the app is opened.
  function maybeRecap() {
    const now = ym(new Date()), last = shiftMonth(now, -1);
    if (st.settings.recapSeen === now) return;
    st.settings.recapSeen = now; saveSettings().catch(() => {});
    // The recap no longer opens by itself: a small "new month" card says it's a new month instead.
    if (false) setTimeout(() => { if ($("wback").classList.contains("hidden") || $("wback").classList.contains("out")) openRecap(last); else setTimeout(() => openRecap(last), 6500); }, 600);
  }

  /* ---------- app lock (this phone only) ---------- */
  // The PIN never leaves the phone: only a slow hash of it is kept, next to the person's id.
  const LOCK_KEY = "mm-lock";
  const lockCfg = () => { try { const c = JSON.parse(localStorage.getItem(LOCK_KEY) || "null"); return c && st.user && c.uid === st.user.id ? c : (c && !st.user ? c : null); } catch (_) { return null; } };
  const saveLock = c => { try { if (c) localStorage.setItem(LOCK_KEY, JSON.stringify(c)); else localStorage.removeItem(LOCK_KEY); } catch (_) {} };
  async function pinHash(pin, salt) {
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 150000, hash: "SHA-256" }, k, 256);
    return btoa(String.fromCharCode(...new Uint8Array(bits)));
  }
  const b64e = buf => btoa(String.fromCharCode(...new Uint8Array(buf))), b64d = s2 => Uint8Array.from(atob(s2), c => c.charCodeAt(0));
  const bioAvailable = async () => { try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (_) { return false; } };
  let lk = { mode: null, pin: "", first: "", fails: 0, until: 0, done: null };
  function showLock(mode, done) {
    lk = { mode, pin: "", first: "", fails: lk.fails || 0, until: lk.until || 0, done };
    let p = null; try { p = JSON.parse(localStorage.getItem("mm-pic") || "null"); } catch (_) {}
    const k = knownUser(), a = k.avatar.split("|");
    showPic($("lkPic"), p && p.src ? p : { src: avatarSrc(a[0], a[1]), img: false });
    $("lkName").textContent = mode === "unlock" ? (k.name ? T("Hi") + " " + k.name : "My Money") : T("App lock");
    $("lkMsg").textContent = mode === "unlock" ? T("Enter your PIN") : T("Choose a 4-digit PIN");
    $("lkCancel").classList.toggle("hidden", mode === "unlock");
    $("lkForgot").classList.toggle("hidden", mode !== "unlock");
    const c = lockCfg(); $("lkBio").classList.toggle("hidden", !(mode === "unlock" && c && c.bio));
    dots(); $("lockView").classList.remove("hidden"); document.body.classList.add("applocked");
  }
  function hideLock() { $("lockView").classList.add("hidden"); document.body.classList.remove("applocked"); lk.mode = null; try { localStorage.setItem("mm-lastuse", String(Date.now())); } catch (_) {} }
  function dots(shake) { $("lkDots").querySelectorAll("i").forEach((d, i) => d.classList.toggle("f", i < lk.pin.length)); if (shake) { $("lkDots").classList.remove("shake"); void $("lkDots").offsetWidth; $("lkDots").classList.add("shake"); } }
  $("lkPad").addEventListener("click", async e => {
    const b = e.target.closest("[data-p]"); if (!b || !lk.mode) return;
    if (Date.now() < lk.until) { $("lkMsg").textContent = T("Too many tries. Wait a moment."); return; }
    if (b.dataset.p === "del") { lk.pin = lk.pin.slice(0, -1); return dots(); }
    if (lk.pin.length >= 4) return;
    lk.pin += b.dataset.p; dots();
    if (lk.pin.length < 4) return;
    const pin = lk.pin;
    if (lk.mode === "set") { lk.first = pin; lk.pin = ""; lk.mode = "confirm"; $("lkMsg").textContent = T("Type it again"); return setTimeout(dots, 150); }
    if (lk.mode === "confirm") {
      if (pin !== lk.first) { lk.pin = ""; lk.mode = "set"; $("lkMsg").textContent = T("They didn't match. Choose a 4-digit PIN"); return dots(true); }
      const salt = b64e(crypto.getRandomValues(new Uint8Array(16)));
      saveLock({ uid: st.user.id, salt, hash: await pinHash(pin, salt), after: 300, v: 2, bio: null });
      hideLock(); toast(T("App lock is on")); if (lk.done) lk.done(true); return;
    }
    const c = lockCfg();
    if (c && await pinHash(pin, c.salt) === c.hash) { lk.fails = 0; hideLock(); markSeen(); if (lk.done) lk.done(true); return; }
    lk.fails++; lk.pin = ""; dots(true);
    if (lk.fails >= 5) { lk.until = Date.now() + 30000; lk.fails = 0; $("lkMsg").textContent = T("Too many tries. Wait 30 seconds."); }
    else $("lkMsg").textContent = T("Wrong PIN. Try again.");
  });
  $("lkCancel").addEventListener("click", () => { const d = lk.done; hideLock(); if (d) d(false); });
  $("lkForgot").addEventListener("click", async () => { saveLock(null); hideLock(); try { await Vault.forget(); } catch (_) {} await sb.auth.signOut(); });
  $("lkBio").addEventListener("click", async () => {
    const c = lockCfg(); if (!c || !c.bio) return;
    try {
      await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: "public-key", id: b64d(c.bio) }], userVerification: "required", timeout: 60000 } });
      hideLock(); markSeen(); if (lk.done) lk.done(true);
    } catch (_) { $("lkMsg").textContent = T("That didn't work. Use your PIN."); }
  });
  async function addBio() {
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: "My Money", id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "my-money", displayName: "My Money" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60000 } });
    return b64e(cred.rawId);
  }
  // Lock when the app opens, or when coming back after the chosen time away.
  // The lock asks for the PIN only after the app has gone unused for the chosen time (5 minutes unless changed),
  // whether it was in the background, closed, or left open untouched.
  const lastUse = () => Number(localStorage.getItem("mm-lastuse") || 0);
  const markUse = () => { try { localStorage.setItem("mm-lastuse", String(Date.now())); } catch (_) {} };
  let useMarked = 0;
  for (const ev of ["pointerdown", "keydown", "scroll"]) document.addEventListener(ev, () => { if (lk.mode) return; const n = Date.now(); if (n - useMarked > 10000) { useMarked = n; markUse(); } }, { passive: true, capture: true });
  function lockIfNeeded() {
    const c = lockCfg(); if (!c || !st.user || lk.mode) return;
    if (Date.now() - lastUse() >= (c.after || 0) * 1000) showLock("unlock");
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { if (!lk.mode) markUse(); } else lockIfNeeded(); });
  window.addEventListener("pagehide", () => { if (!lk.mode) markUse(); });
  setInterval(() => { const c = lockCfg(); if (c && c.after > 0 && document.visibilityState === "visible") lockIfNeeded(); }, 30000);
  async function renderSecurity() {
    const c = lockCfg();
    $("lockOn").checked = !!c; $("lockAfterRow").classList.toggle("hidden", !c);
    $("bioRow").classList.toggle("hidden", !c || !(await bioAvailable()));
    $("bioOn").checked = !!(c && c.bio);
    if (c) $("lockAfter").value = String(c.after || 0);
    $("hideAmts").checked = localStorage.getItem("mm-hide") === "1";
  }
  $("lockOn").addEventListener("change", () => {
    if ($("lockOn").checked) showLock("set", ok => { if (!ok) $("lockOn").checked = false; renderSecurity(); });
    else { saveLock(null); renderSecurity(); toast(T("App lock is off")); }
  });
  $("lockAfter").addEventListener("change", () => { const c = lockCfg(); if (c) { c.after = Number($("lockAfter").value); saveLock(c); } });
  $("bioOn").addEventListener("change", async () => {
    const c = lockCfg(); if (!c) return;
    if ($("bioOn").checked) { try { c.bio = await addBio(); saveLock(c); toast(T("Fingerprint or face unlock is on")); } catch (_) { $("bioOn").checked = false; toast(T("Couldn't set that up on this phone.")); } }
    else { c.bio = null; saveLock(c); }
  });
  // Hide amounts on Home until tapped.
  function applyHide() { document.body.classList.toggle("hideamts", localStorage.getItem("mm-hide") === "1"); }
  $("hideAmts").addEventListener("change", () => { try { localStorage.setItem("mm-hide", $("hideAmts").checked ? "1" : "0"); } catch (_) {} applyHide(); });
  document.addEventListener("click", e => { if (document.body.classList.contains("hideamts") && e.target.closest("#view-home .hero, #acctStrip, #view-home .io")) { document.body.classList.add("peek"); clearTimeout(applyHide._t); applyHide._t = setTimeout(() => document.body.classList.remove("peek"), 8000); } }, true);
  applyHide();

  $("errOn").addEventListener("change", () => { try { localStorage.setItem("mm-errs", $("errOn").checked ? "1" : "0"); } catch (_) {} });
  // Talk to the developer: opens the person's email app, addressed to Princess.
  $("talkDev").addEventListener("click", () => {
    $("setOv").classList.remove("open");
    openX('<h2 id="xTitle">' + esc(T("Talk to the developer")) + '</h2><p class="sub">' + esc(T("Princess reads every message.")) + '</p>' +
      '<div class="ask" style="margin:10px 0 8px">' + esc(T("It's about")) + '</div>' + chipsHtml("about", [["idea", "💡 " + T("An idea")], ["bug", "🐞 " + T("Something's broken")], ["other", "💬 " + T("Other")]], "idea") +
      '<div class="field"><label for="xMsg">' + esc(T("Your message")) + '</label><textarea id="xMsg" rows="5" maxlength="1500" autofocus></textarea></div>' +
      '<p class="sub">' + esc(T("We add the app version and phone type to help, nothing else.")) + '</p><div class="err"></div>' +
      '<div class="actions"><div class="right"><button type="button" class="btn ghost" data-x="close">' + esc(T("Cancel")) + '</button><button type="submit" class="btn primary">' + esc(T("Send")) + '</button></div></div>',
      { pick: pickHandler, submit: async () => {
        const msg = $("xMsg").value.trim(); if (!msg) return xErr(T("Write a message first."));
        const kind = picked("about") || "other";
        const meta = ("v" + APP_VER + " · " + deviceName() + " · " + ((window.I18N && I18N.lang) || "en")).slice(0, 200);
        // Sent straight to Princess inside the app; if that fails (offline), fall back to the email app.
        const btn = $("xSheet").querySelector('button[type="submit"]'); if (btn) btn.disabled = true;
        try {
          const { error } = await sb.from("feedback").insert({ kind, message: msg.slice(0, 1500), meta });
          if (error) throw error;
          closeX(); toast(T("Thank you! Princess will read it.")); track("feedback");
        } catch (_) {
          const about = { idea: "Idea", bug: "Something's broken", other: "Feedback" }[kind];
          location.href = "mailto:addaiprincessnhyira@gmail.com?subject=" + encodeURIComponent("My Money: " + about) + "&body=" + encodeURIComponent(msg + "\n\n—\nMy Money " + meta);
          closeX(); toast(T("Opening your email app…"));
        } finally { if (btn) btn.disabled = false; }
      } });
  });

  /* ---------- your data: download everything, delete the account ---------- */
  function csvCell(v) { const s2 = v == null ? "" : String(v); return /[",\n]/.test(s2) ? '"' + s2.replace(/"/g, '""') + '"' : s2; }
  function buildCsv() {
    const H = home(), rows = [["Record", "Date", "Type", "Category", "Description", "Amount", "Currency", "Account", "Original amount", "Original currency", "Details"]];
    const an = id => (acctOf(id) || {}).name || "";
    for (const t of [...st.txs].sort((a, b) => (a.date || "").localeCompare(b.date || ""))) rows.push(["Entry", t.date, t.type === "income" ? "Money in" : "Expense", t.category, t.note, (t.type === "income" ? 1 : -1) * t.amount, H, an(t.acct), t.orig ? t.orig.amount : "", t.orig ? t.orig.ccy : "", t.rep ? "repeating" : ""]);
    for (const m of st.moves) rows.push(["Money move", m.date, "Move", "", m.note, m.amount, H, an(m.from) + " → " + an(m.to), "", "", ""]);
    for (const x of st.plans) rows.push(["Set aside", x.due_date || x.start_date || "", isPeriod(x) ? "Limit" : "Plan", x.category, x.title, x.amount, H, "", "", "", x.done ? "paid" : ""]);
    for (const g of st.goals) rows.push(["Savings goal", g.by || "", "Goal", "", (g.emoji || "") + " " + g.name, g.target, H, "", "", "", "saved " + goalSaved(g)]);
    for (const d of st.debts) rows.push(["Lent & borrowed", d.date, d.dir === "lent" ? "Lent" : "Borrowed", "", d.who + (d.note ? " · " + d.note : ""), d.amount, H, an(d.acct), "", "", d.done_at ? "paid back" : "still owed " + debtLeft(d)]);
    for (const r of reps()) rows.push(["Repeating", r.start, r.every === "week" ? "Every week" : "Every month", r.category, r.note, (r.type === "income" ? 1 : -1) * r.amount, H, "", "", "", ""]);
    for (const cd of st.cards || []) for (const x of cd.ins || []) rows.push(["Card", x.date, x.amount < 0 ? "Taken out" : "Added", "", ((cd.bank || "") + " · " + (cd.name || "")).replace(/^ · /, "") + (x.note ? " · " + x.note : ""), x.amount, cd.ccy, "", "", "", x.cost ? "paid " + x.cost + " " + (x.home || "MUR") : ""]);
    for (const a of accts()) rows.push(["Account", "", "Account", "", a.icon + " " + a.name, acctBalance(a.id), H, a.name, "", "", "started at " + (a.start || 0)]);
    return "﻿" + rows.map(r => r.map(csvCell).join(",")).join("\r\n");
  }
  async function shareOrDownload(blob, name) {
    const file = new File([blob], name, { type: blob.type });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function downloadData() { await shareOrDownload(new Blob([buildCsv()], { type: "text/csv;charset=utf-8" }), "my-money-data-" + today() + ".csv"); }
  $("dlData").addEventListener("click", () => downloadData().catch(() => toast(T("Couldn't make the file. Try again."))));
  $("delAcct").addEventListener("click", () => {
    $("setOv").classList.remove("open");
    openX('<h2 id="xTitle">' + esc(T("Delete your account?")) + '</h2><div class="warnbox">' + esc(T("This deletes your account and every entry, plan, goal, receipt photo and setting. It can't be undone, and nobody can bring it back.")) + '</div>' +
      '<div class="actions"><button type="button" class="btn" data-x="dl">⬇️ ' + esc(T("Download my data first")) + '</button></div>' +
      '<div class="field"><label for="xDel">' + esc(T("Type DELETE to confirm")) + '</label><input id="xDel" autocomplete="off" autocapitalize="characters" spellcheck="false"></div><div class="err"></div>' +
      '<div class="actions"><div class="right"><button type="button" class="btn ghost" data-x="close">' + esc(T("Keep my account")) + '</button><button type="submit" class="btn danger" id="xDelGo">' + esc(T("Delete forever")) + '</button></div></div>',
      { dl: () => downloadData().catch(() => {}),
        submit: async () => {
          if ($("xDel").value.trim().toUpperCase() !== "DELETE") return xErr(T("Type DELETE in capitals to confirm."));
          $("xDelGo").disabled = true; xErr("");
          try {
            const { data, error } = await sb.functions.invoke("delete-account", { body: { confirm: "DELETE" } });
            if (error || !data || !data.deleted) throw error || new Error("not deleted");
            const sub = await mySub().catch(() => null); if (sub) await sub.unsubscribe().catch(() => {});
            await Vault.forget().catch(() => {}); saveLock(null);
            try { Object.keys(localStorage).filter(k => /^(mm-|sb-)/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (_) {}
            closeX(); await sb.auth.signOut().catch(() => {}); location.reload();
          } catch (_) { $("xDelGo").disabled = false; xErr(T("Couldn't delete right now. Check your connection and try again.")); }
        } });
  });
  /* ---------- gentle setup cards on Home (instead of forcing setup at sign-up) ---------- */
  let rcodeShown = false;
  function renderSetupCards() {
    const s = st.settings, out = [];
    if (st.key && s.rcode && !s.rsaved) {
      out.push('<section class="card setupcard" aria-labelledby="scR"><div class="schead"><span class="scic" aria-hidden="true">' +
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>' +
        '<div><b id="scR">Save your recovery code</b><p class="sub">If you ever forget your password, this code is the only way to open your records. Write it down somewhere safe.</p></div></div>' +
        '<div class="reccode num' + (rcodeShown ? "" : " blur") + '" id="scCode">' + esc(rcodeShown ? s.rcode : "XXXX-XXXX-XXXX-XXXX-XXXX") + '</div>' +
        '<div class="scbtns">' + (rcodeShown ? '<button type="button" class="btn" data-sc="copy">Copy</button><button type="button" class="btn" data-sc="mail">' + esc(T("Email it to myself")) + '</button><button type="button" class="btn primary" data-sc="saved">I\'ve saved it</button>'
          : '<button type="button" class="btn primary" data-sc="show">Show code</button>') + '</div></section>');
    }
    if (st.key && !s.skipSetup && (!s.name || s.autoName)) {
      out.push('<section class="card setupcard" aria-labelledby="scP"><div class="schead"><img class="scav" src="' + esc(picOf(s).src) + '" alt="">' +
        '<div><b id="scP">Make it yours</b><p class="sub">Add your name and picture, and choose your currency and colours.</p></div>' +
        '<button type="button" class="iconb scx" data-sc="skip" aria-label="Not now">✕</button></div>' +
        '<div class="scbtns"><button type="button" class="btn primary" data-sc="profile">Set up my profile</button></div></section>');
    }
    if (st.key) out.push(...potCards());
    $("setupCards").innerHTML = out.join("");
  }
  // Monday for weekly money, and the start of a month for money still left in a plan.
  function potSeen(k) { try { return localStorage.getItem("mm-seen-" + k) === "1"; } catch (_) { return false; } }
  function markPotSeen(k) { try { localStorage.setItem("mm-seen-" + k, "1"); } catch (_) {} }
  function potCards() {
    const out = [], t = today(), d = (a, b) => rangeLabel(a, b);
    const ic = '<span class="scic" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg></span>';
    for (const x of st.plans.filter(p => isPeriod(p) && p.repeat === "weekly")) {
      const w = planWindow(x);
      if (w.status !== "active" || weekIdx(x, w.s) < 1 || dayDiff(w.s, t) > 2) continue;
      const k = "wk-" + x.id + "-" + w.s; if (potSeen(k)) continue;
      const prev = { s: shiftDay(w.s, -7), e: shiftDay(w.e, -7) }, spent = planSpent(x, prev), left = x.amount - spent;
      const last = left > 0.005 ? "<b class=\"num\">" + esc(money(left)) + "</b> " + esc(T("was left from last week. It's back in your free money."))
        : left < -0.005 ? esc(T("Last week you spent")) + " <b class=\"num\">" + esc(money(spent)) + "</b>, " + esc(money(-left)) + " " + esc(T("more than planned. The extra came from your free money."))
        : esc(T("You used all of last week's money."));
      const lastWk = x.weeks > 0 && weekIdx(x, w.s) === x.weeks - 1;
      out.push('<section class="card setupcard" aria-labelledby="pc' + esc(x.id) + '"><div class="schead">' + ic + '<div><b id="pc' + esc(x.id) + '">' + esc(T("New week for")) + " " + esc(x.category) + '</b>' +
        '<p class="sub">' + last + '</p><p class="sub">' + (fundingPot(x) ? '<b class="num">' + esc(money(x.amount)) + '</b> ' + esc(T("for this week")) + " (" + esc(d(w.s, w.e)) + ") " + esc(T("came from your")) + " " + esc(fundingPot(x).title) + " " + esc(T("money")) + ". <b class=\"num\">" + esc(money(planLeft(fundingPot(x)))) + "</b> " + esc(T("still set aside")) + "." :
          '<b class="num">' + esc(money(x.amount)) + '</b> ' + esc(T("set aside for this week")) + " (" + esc(d(w.s, w.e)) + ").") + (lastWk ? " " + esc(T("This is the last week.")) : "") + '</p></div></div>' +
        '<div class="scbtns"><button type="button" class="btn" data-pc="edit" data-id="' + esc(x.id) + '">' + esc(T("Change amount")) + '</button><button type="button" class="btn primary" data-pc="ok" data-k="' + esc(k) + '">OK</button></div></section>');
    }
    // Once someone has used the app a bit, ask once what they think.
    if (st.txs.length >= 10 && !potSeen("fb-ask")) {
      out.push('<section class="card setupcard" aria-labelledby="fbh"><div class="schead"><span class="scic" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg></span>' + '<div><b id="fbh">' + esc(T("How's My Money working for you?")) + '</b>' +
        '<p class="sub">' + esc(T("Tell Princess what you like, what's confusing, or what's missing. It takes a minute.")) + '</p></div></div>' +
        '<div class="scbtns"><button type="button" class="btn" data-pc="ok" data-k="fb-ask">' + esc(T("Not now")) + '</button><button type="button" class="btn primary" data-sc="fb">' + esc(T("Tell us")) + '</button></div></section>');
    }
    // A new month: just say so. Money and plans carry on exactly as they are.
    const nm = t.slice(0, 7), nk = "nm-" + nm;
    if (Number(t.slice(8)) <= 7 && !potSeen(nk) && st.txs.some(x => (x.date || "") < nm)) {
      const mn = new Date(nm + "-15T12:00:00").toLocaleDateString("en-GB", { month: "long" });
      out.push('<section class="card setupcard" aria-labelledby="nmh"><div class="schead">' + ic + '<div><b id="nmh">' + esc(T("It's")) + " " + esc(mn) + '</b>' +
        '<p class="sub">' + esc(T("A new month has started. Your money and plans carry on as they are.")) + '</p></div></div>' +
        '<div class="scbtns"><button type="button" class="btn primary" data-pc="ok" data-k="' + esc(nk) + '">OK</button></div></section>');
    }
    return out;
  }
  $("setupCards").addEventListener("click", async e => {
    const c = e.target.closest("[data-pc]");
    if (c) {
      const a = c.dataset.pc, x = c.dataset.id && st.plans.find(p => p.id === c.dataset.id);
      if (a === "ok" || a === "keep") { markPotSeen(c.dataset.k); renderSetupCards(); }
      else if (a === "edit" && x) openBudget({ plan: x });
      else if (a === "top" && x) { openPlan(x); $("pTopRow").classList.remove("hidden"); setTimeout(() => $("pTopAmt").focus(), 50); }
      else if (a === "free" && x) { try { await potToFree(x.id); markPotSeen(c.dataset.k); render(); } catch (_) { toast("Couldn't save. Check your connection."); } }
      return;
    }
    const b = e.target.closest("[data-sc]"); if (!b) return;
    const a = b.dataset.sc;
    if (a === "show") { rcodeShown = true; renderSetupCards(); }
    else if (a === "copy") { try { await navigator.clipboard.writeText(st.settings.rcode); toast("Recovery code copied"); } catch (_) { toast("Copy was blocked. Write it down instead."); } }
    else if (a === "mail") mailCode(st.settings.rcode);
    else if (a === "saved") { st.settings.rsaved = true; rcodeShown = false; renderSetupCards(); saveSettings().catch(() => {}); toast("Kept safe. You can see it again in Settings."); }
    else if (a === "profile") openSettings(true);
    else if (a === "fb") { markPotSeen("fb-ask"); renderSetupCards(); $("talkDev").click(); }
    else if (a === "skip") { st.settings.skipSetup = true; renderSetupCards(); saveSettings().catch(() => {}); }
  });

  function render() {
    if (placeScroll && st.key) { const y = placeScroll; placeScroll = 0; requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y))); }
    renderSetupCards();
    document.querySelectorAll(".curLbl").forEach(e => e.textContent = st.settings.currency);
    $("monthLabel").textContent = monthName(st.month, true);
    const nowM = ym(new Date());
    const cur = monthTx(nowM), prev = monthTx(shiftMonth(nowM, -1));
    const s = sums(cur), p = sums(prev);
    const net = s.i - s.o;
    const jcur = monthTx(st.month), js = sums(jcur), jnet = js.i - js.o;
    const planned = plannedTotal();
    // What was left at the end of earlier months stays yours: it carries into this month.
    const before = sums(st.txs.filter(t => (t.date || "") < nowM)), goalsBefore = st.goals.reduce((a, g) => a + (g.ins || []).filter(x => (x.date || "") < nowM).reduce((b, x) => b + x.amount, 0), 0);
    const carried = Math.round((before.i - before.o - goalsBefore) * 100) / 100;
    const free = carried + net - planned;
    // home hero
    $("freeLbl").textContent = "Free to spend · " + monthName(nowM, true).split(" ")[0];
    $("freeAmt").innerHTML = (free < 0 ? "−" : "") + esc(money(Math.abs(free))).replace(/(\.\d\d)$/, "<small>$1</small>");
    $("freeAmt").style.color = free < 0 ? "var(--bad)" : "";
    const nP = openPlans().length, gPut = goalPutThisMonth();
    const carryTxt = carried ? (carried > 0 ? "includes " + money(carried) + " left from " + monthName(shiftMonth(nowM, -1), true).split(" ")[0] : "includes " + money(-carried) + " overspent before " + monthName(nowM, true).split(" ")[0]) + " · " : "";
    $("freeSub").textContent = carryTxt + (planned > 0 ? "after " + money(planned) + " set aside" + (nP ? " for " + nP + (nP === 1 ? " plan" : " plans") + (gPut > 0 ? " and goals" : "") : gPut > 0 ? " for goals" : "") : (cur.length || carried ? "money in minus what you spent" : "Add money in or an expense to get started"));
    $("keptPill").innerHTML = s.i > 0 && !carried ? (free >= 0 ? '<span class="pill accent">' + Math.round(free / s.i * 100) + '% kept</span>' : '<span class="pill bad">Short ' + esc(money(-free)) + '</span>') : "";
    $("kIn").textContent = money(s.i);
    $("kOut").textContent = money(s.o);
    const top = Math.max(s.i, s.o, 1);
    $("ioInBar").style.width = (s.i / top * 100) + "%";
    $("ioOutBar").style.width = (s.o / top * 100) + "%";
    renderRing(s);
    const none = !s.i && !s.o;
    $("ioEmpty").classList.toggle("hidden", !none);
    document.querySelectorAll(".io .iotiles, .io .iorow").forEach(el => el.classList.toggle("hidden", none));
    const diff = s.o - p.o;
    $("kOutHint").innerHTML = p.o > 0 && cur.length ? (diff > 0 ? 'Spending is <span class="bad">' + esc(money(diff)) + ' higher</span> than last month' : 'Spending is <span class="good">' + esc(money(-diff)) + ' lower</span> than last month') : "";
    // journal summary
    $("jNet").textContent = (jnet < 0 ? "− " : "+ ") + money(Math.abs(jnet));
    $("jIn").textContent = "+" + money(js.i) + " in";
    $("jOut").textContent = "−" + money(js.o) + " out";
    renderDue();
    renderCatChart(cur);
    renderHomeBudgets();
    renderRecent();
    renderPlans(net); arrangePlans();
    renderAccts();
    renderGoals();
    renderDebts();
    renderRepeats();
    renderLists();
    renderBudgets(cur);
    renderFx(net);
    renderCats(jcur, js.o);
    renderTrend();
    renderList(jcur);
  }

  function renderDue() {
    const t = today();
    const due = sortPlans(openPlans()).filter(x => !isPeriod(x) && x.due_date && x.due_date <= shiftDay(t, 3));
    if (!due.length) { $("dueAlert").innerHTML = ""; return; }
    const x = due[0], late = x.due_date < t;
    $("dueAlert").innerHTML = '<div class="due"><span class="ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>' +
      '<div><b>' + esc(x.title) + ' · ' + esc(money(x.amount)) + '</b><span>' + (late ? "Plan was due " : "Plan due ") + esc(new Date(x.due_date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })) + (due.length > 1 ? " · " + (due.length - 1) + " more" : "") + '</span></div>' +
      '<button type="button" data-paid="' + esc(x.id) + '">Mark paid</button></div>';
  }
  function shiftDay(d, n) { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return ym(x) + "-" + String(x.getDate()).padStart(2, "0"); }
  $("dueAlert").addEventListener("click", async e => {
    const b = e.target.closest("[data-paid]"); if (!b) return;
    const x = st.plans.find(p => p.id === b.dataset.paid); if (!x) return;
    try { await setPlanDone(x.id, true); render(); toast("Paid · " + x.title); } catch (_) { toast("Couldn't update. Check your connection."); }
  });

  // The ring in "Money in vs Expense": how much of this month's money in you still have.
  function renderRing(s) {
    const kept = s.i > 0 ? Math.max(0, (s.i - s.o) / s.i) : 0, pct = Math.round(kept * 100), short = s.i > 0 && s.o > s.i;
    const C = 2 * Math.PI * 42, on = C * kept;
    $("ioRing").innerHTML = '<svg viewBox="0 0 100 100" role="img" aria-label="' + (s.i > 0 ? pct + "% kept" : "No money in yet") + '">' +
      '<defs><linearGradient id="ringG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--ring-a)"/><stop offset="1" stop-color="var(--ring-b)"/></linearGradient></defs>' +
      '<circle cx="50" cy="50" r="42" fill="none" stroke="var(--tile)" stroke-width="11"/>' +
      (on > 0 ? '<circle cx="50" cy="50" r="42" fill="none" stroke="url(#ringG)" stroke-width="11" stroke-linecap="round" stroke-dasharray="' + on.toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 50 50)"/>' : "") +
      '</svg><div class="ringtxt"><b class="num' + (short ? " bad" : "") + '">' + (s.i > 0 ? pct + "%" : "—") + '</b><span>' + (short ? "Over" : "Kept") + '</span></div>';
  }
  // Bars for this month's spending, biggest categories first, with each category's icon underneath.
  // Which period the chart shows (kept on this phone).
  let catP = (() => { try { return localStorage.getItem("mm-catp") || "this"; } catch (_) { return "this"; } })();
  function catTxs(cur) {
    const nowM = ym(new Date());
    if (catP === "last") return monthTx(shiftMonth(nowM, -1));
    if (catP === "3m") { const from = shiftMonth(nowM, -2); return st.txs.filter(t => (t.date || "").slice(0, 7) >= from && (t.date || "").slice(0, 7) <= nowM); }
    if (catP === "year") return st.txs.filter(t => (t.date || "").startsWith(nowM.slice(0, 4)));
    return cur;
  }
  $("catPeriod").addEventListener("change", () => { catP = $("catPeriod").value; try { localStorage.setItem("mm-catp", catP); } catch (_) {} render(); });
  // Bright bar colours, biggest first: the theme colour, then lime, green, yellow, purple, pink.
  const VIVID = { emerald: "#12B76A", blush: "#EC4899", sky: "#3B82F6", ember: "#FF6A1A", midnight: "#34D399", onyx: "#A855F7" };
  const brightList = () => { const v = VIVID[document.documentElement.dataset.theme] || VIVID.emerald; return [v, "#8BD94F", "#22C55E", "#FBBF24", v === "#A855F7" ? "#3B82F6" : "#A855F7", v === "#EC4899" ? "#38BDF8" : "#F472B6", "#FB923C", "#14B8A6", "#60A5FA", "#F43F5E", "#84CC16", "#E879F9"]; };
  function renderCatChart(cur0) {
    const by = {}, cur = catTxs(cur0), BRIGHT = brightList();
    if ($("catPeriod").value !== catP) $("catPeriod").value = catP;
    for (const t of cur) if (t.type !== "income") by[t.category || "Other"] = (by[t.category || "Other"] || 0) + t.amount;
    // Every category gets its own bar; with many, the chart scrolls sideways.
    const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
    if (!rows.length) { $("catChart").innerHTML = '<div class="empty">' + esc(T(catP === "this" ? "No spending yet this month." : "No spending in this period.")) + '</div>'; return; }
    const rawMax = rows[0][1], mag = Math.pow(10, Math.floor(Math.log10(rawMax || 1)));
    const max = [1, 2, 2.5, 4, 5, 10].map(x => x * mag).find(x => x >= rawMax) || rawMax;
    const ticks = [max, max * 0.75, max * 0.5, max * 0.25, 0], many = rows.length > 6;
    $("catChart").innerHTML = '<div class="cchart' + (many ? " many" : "") + '" role="img" aria-label="' + esc(rows.map(r => I18N.t(r[0]) + " " + money(r[1])).join(", ")) + '">' +
      '<div class="cax">' + ticks.map(v => '<span>' + esc(shortMoney(v)) + '</span>').join("") + '</div>' +
      '<div class="cscroll"><div class="cinner" style="--n:' + rows.length + '"><div class="cplot">' + ticks.map(() => '<i class="cgrid"></i>').join("") +
      '<div class="ccols">' + rows.map(([c, v], i) => '<div class="ccol" style="--cc:' + BRIGHT[i % BRIGHT.length] + '"><span class="cbar' + (i ? "" : " top") + '" style="height:' + Math.max(3, v / max * 100).toFixed(1) + '%"><span class="ctip num">' + esc(shortMoney(v)) + '</span></span></div>').join("") + '</div></div>' +
      '<div class="clabels">' + rows.map(([c], i) => '<div style="--cc:' + BRIGHT[i % BRIGHT.length] + '"><span class="cic">' + catIcon(c) + '</span><span class="cname">' + esc(I18N.t(c)) + '</span></div>').join("") + '</div></div></div></div>' +
      (many ? '<div class="sub cmore">' + esc(T("Swipe the chart to see all")) + ' ' + rows.length + ' ' + esc(T("categories")) + ' →</div>' : "");
  }
  function renderWeek() {
    const t = today(), days = [];
    for (let k = 6; k >= 0; k--) { const d = shiftDay(t, -k); days.push({ d, v: st.txs.filter(x => x.type !== "income" && x.date === d).reduce((a, x) => a + x.amount, 0) }); }
    const total = days.reduce((a, x) => a + x.v, 0);
    $("weekSub").textContent = money(total) + " spent";
    const W = 330, top = 10, base = 88, rawMax = Math.max(1, ...days.map(x => x.v));
    const mag = Math.pow(10, Math.floor(Math.log10(rawMax))), max = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= rawMax);
    const pts = days.map((x, i) => [i * (W / 6), base - (x.v / max) * (base - top)]);
    let d = "M" + pts[0][0].toFixed(1) + " " + pts[0][1].toFixed(1);
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2; d += " C" + cx.toFixed(1) + " " + y0.toFixed(1) + " " + cx.toFixed(1) + " " + y1.toFixed(1) + " " + x1.toFixed(1) + " " + y1.toFixed(1); }
    let pk = 0; days.forEach((x, i) => { if (x.v > days[pk].v) pk = i; });
    const label = total > 0 ? "Spending over the last 7 days, highest " + new Date(days[pk].d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long" }) + " at " + money(days[pk].v) : "No spending in the last 7 days";
    $("weekChart").innerHTML = '<div class="week"><svg viewBox="-6 0 342 98" role="img" aria-label="' + esc(label) + '">' +
      '<line x1="0" x2="330" y1="' + base + '" y2="' + base + '" stroke="var(--line)"/><line x1="0" x2="330" y1="' + ((base + top) / 2) + '" y2="' + ((base + top) / 2) + '" stroke="var(--line)" stroke-dasharray="3 4"/>' +
      '<text x="330" y="' + ((base + top) / 2 - 4) + '" text-anchor="end" font-size="10" fill="var(--muted)">' + esc(shortMoney(max / 2)) + '</text>' +
      '<path d="' + d + ' L330 ' + base + ' L0 ' + base + ' Z" fill="var(--accent)" opacity="0.13"/>' +
      '<path d="' + d + '" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>' +
      (total > 0 ? '<circle cx="' + pts[pk][0].toFixed(1) + '" cy="' + pts[pk][1].toFixed(1) + '" r="5" fill="var(--surface)" stroke="var(--accent)" stroke-width="2.4"><title>' + esc(money(days[pk].v)) + '</title></circle>' : "") +
      '</svg><div class="weekdays">' + days.map((x, i) => '<span' + (i === pk && total > 0 ? ' class="on"' : "") + '>' + new Date(x.d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short" }) + '</span>').join("") + '</div></div>';
  }

  function renderHomeBudgets() {
    const rows = limitRows().filter(r => r.status === "active").sort((a, z) => z.pct - a.pct).slice(0, 4);
    if (!rows.length) { $("homeBudgets").innerHTML = '<div class="empty">No spending limits yet. <button type="button" class="link" data-go="plans">Set one in Plans</button></div>'; return; }
    $("homeBudgets").innerHTML = rows.map(r => limitRowHtml(r, true)).join("");
  }
  function renderRecent() {
    const list = [...st.txs].sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.created_at || "").localeCompare(a.created_at || "")).slice(0, 4);
    $("recent").innerHTML = list.length ? list.map(txRow).join("") : '<div class="empty">Nothing yet. Tap + to add money in, an expense or a receipt.</div>';
  }
  $("recent").addEventListener("click", e => { const b = e.target.closest(".tx"); if (!b) return; const t = st.txs.find(x => x.id === b.dataset.id); if (t) openEntry({ tx: t }); });

  function renderCats(cur, total) {
    const by = {};
    for (const t of cur) if (t.type !== "income") by[t.category || "Other"] = (by[t.category || "Other"] || 0) + t.amount;
    const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
    $("catSub").textContent = rows.length ? rows.length + " categories" : "";
    if (!rows.length) { $("cats").innerHTML = '<div class="empty">No spending logged for ' + esc(monthName(st.month, true)) + '. Snap a receipt or add an expense to see your breakdown.</div>'; return; }
    const max = rows[0][1];
    $("cats").innerHTML = rows.map(([c, v]) => {
      const col = catColor(c, "expense");
      return '<div class="catrow"><div class="name">' + catDot(c, "expense") + '<span title="' + esc(c) + '">' + esc(c) + '</span></div>' +
        '<div class="bar"><i style="width:' + Math.max(2, v / max * 100) + '%;background:' + col + '"></i></div>' +
        '<div class="amt num">' + esc(money(v)) + '<span class="pct">' + Math.round(v / total * 100) + '%</span></div></div>';
    }).join("");
  }

  function renderTrend() {
    const months = []; for (let k = 5; k >= 0; k--) months.push(shiftMonth(st.month, -k));
    const data = months.map(m => ({ m, ...sums(monthTx(m)) }));
    const rawMax = Math.max(1, ...data.map(d => Math.max(d.i, d.o)));
    const mag = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const max = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= rawMax);
    const W = 560, H = 220, L = 44, R = 8, T = 10, B = 28, cw = (W - L - R) / 6, bw = Math.min(22, cw * 0.3);
    const y = v => T + (H - T - B) * (1 - v / max);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Money in and spent over the last six months">';
    for (const f of [0, .5, 1]) {
      const yy = y(max * f);
      svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)" stroke-width="1"/>';
      svg += '<text x="' + (L - 6) + '" y="' + (yy + 4) + '" text-anchor="end" font-size="11" fill="var(--muted)" font-family="IBM Plex Mono, monospace">' + shortMoney(max * f) + '</text>';
    }
    data.forEach((d, idx) => {
      const cx = L + cw * idx + cw / 2, sel = d.m === st.month;
      if (sel) svg += '<rect x="' + (L + cw * idx + 2) + '" y="' + T + '" width="' + (cw - 4) + '" height="' + (H - T - B) + '" rx="6" fill="var(--accent-soft)"/>';
      const hi = Math.max(d.i > 0 ? 2 : 0, y(0) - y(d.i)), ho = Math.max(d.o > 0 ? 2 : 0, y(0) - y(d.o));
      svg += '<rect x="' + (cx - bw - 1) + '" y="' + (y(0) - hi) + '" width="' + bw + '" height="' + hi + '" rx="3" fill="var(--income)"><title>' + esc(monthName(d.m) + " in: " + money(d.i)) + '</title></rect>';
      svg += '<rect x="' + (cx + 1) + '" y="' + (y(0) - ho) + '" width="' + bw + '" height="' + ho + '" rx="3" fill="var(--expense)"><title>' + esc(monthName(d.m) + " spent: " + money(d.o)) + '</title></rect>';
      svg += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" font-size="12" fill="' + (sel ? "var(--accent)" : "var(--muted)") + '" font-weight="' + (sel ? 700 : 500) + '">' + monthName(d.m).split(" ")[0] + '</text>';
    });
    $("trend").innerHTML = svg + '</svg>';
  }

  function renderList(cur) {
    const q = st.q.trim().toLowerCase();
    const list = cur.filter(t => (st.filter === "all" || (st.filter === "income") === (t.type === "income")) &&
      (!q || (t.note || "").toLowerCase().includes(q) || (t.category || "").toLowerCase().includes(q)))
      .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.created_at || "").localeCompare(a.created_at || ""));
    $("txCount").textContent = plural(list.length);
    if (!list.length) {
      $("txList").innerHTML = '<div class="empty">' + (cur.length ? "Nothing matches that filter." : "No entries in " + esc(monthName(st.month, true)) + " yet.<br>Tap + to add money in, an expense or a receipt.") + '</div>';
      return;
    }
    const groups = new Map();
    for (const t of list) { if (!groups.has(t.date)) groups.set(t.date, []); groups.get(t.date).push(t); }
    // Each day folds up. The newest day starts open; a search opens every day it finds something in.
    const first = groups.keys().next().value, searching = !!q;
    if (st.jOpenFor !== st.month) { st.jOpenFor = st.month; st.jOpen = new Set(); st.jFirst = null; }
    if (st.jFirst !== first) { st.jFirst = first; st.jOpen.add(first); }
    const allOpen = [...groups.keys()].every(d => st.jOpen.has(d));
    $("jAll").textContent = T(allOpen || searching ? "Close all" : "Open all");
    $("jAll").classList.toggle("hidden", groups.size < 2 || searching);
    const t0 = new Date(today() + "T12:00:00");
    let html = "";
    for (const [date, items] of groups) {
      const d = new Date(date + "T12:00:00"), ago = Math.round((t0 - d) / 86400e3), open = searching || st.jOpen.has(date);
      const wd = d.toLocaleDateString("en-GB", { weekday: "long" }), dm = d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
      const label = ago === 0 ? T("Today") : ago === 1 ? T("Yesterday") : ago > 1 && ago < 7 ? wd : ago >= 7 && ago < 14 ? T("Last") + " " + wd : wd + " " + dm;
      const cnt = items.length + " " + T(items.length === 1 ? "entry" : "entries");
      const when = ago < 7 ? dm + " · " + cnt : ago < 14 ? dm + " · " + T("1 week ago") : Math.floor(ago / 7) + " " + T("weeks ago") + " · " + cnt;
      const out = items.filter(t => t.type !== "income").reduce((a, t) => a + t.amount, 0), inn = items.filter(t => t.type === "income").reduce((a, t) => a + t.amount, 0);
      html += '<section class="daycard' + (open ? " open" : "") + '"><button type="button" class="dayhead2" data-day="' + esc(date) + '" aria-expanded="' + open + '">' +
        '<span class="dbadge' + (ago === 0 ? " now" : "") + '" aria-hidden="true"><b>' + d.getDate() + '</b><i>' + esc(d.toLocaleDateString("en-GB", { weekday: "short" }).toUpperCase()) + '</i></span>' +
        '<span class="dmid"><b>' + esc(label) + '</b><span>' + esc(when) + '</span></span>' +
        '<span class="dsum">' + (out ? '<b class="num">−' + esc(money(out)) + '</b>' : "") + (inn ? '<i class="num">+' + esc(money(inn)) + '</i>' : "") + '</span>' +
        '<svg class="dchev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>' +
        (open ? '<div class="dayitems">' + items.map(txRow).join("") + '</div>' : "") + '</section>';
    }
    $("txList").innerHTML = html;
  }




  /* ---------- currencies ---------- */
  // Every rate is stored as "MUR per 1 unit". MCB's board is used where MCB lists the currency, otherwise the market rate.
  const CCY = [
    { ccy: "MUR", name: "Mauritian rupee", sym: "Rs" }, { ccy: "GHS", name: "Ghana cedi", sym: "GH₵" },
    { ccy: "USD", name: "US dollar", sym: "$" }, { ccy: "EUR", name: "Euro", sym: "€" }, { ccy: "GBP", name: "British pound", sym: "£" },
    { ccy: "ZAR", name: "South African rand", sym: "R" }, { ccy: "NGN", name: "Nigerian naira", sym: "₦" }, { ccy: "KES", name: "Kenyan shilling", sym: "KSh" },
    { ccy: "XOF", name: "West African CFA franc", sym: "CFA" }, { ccy: "INR", name: "Indian rupee", sym: "₹" }, { ccy: "AED", name: "UAE dirham", sym: "AED" },
    { ccy: "CAD", name: "Canadian dollar", sym: "C$" }, { ccy: "AUD", name: "Australian dollar", sym: "A$" }, { ccy: "CHF", name: "Swiss franc", sym: "CHF" },
    { ccy: "CNY", name: "Chinese yuan", sym: "CN¥" }, { ccy: "JPY", name: "Japanese yen", sym: "JP¥" }
  ];
  // Any currency code: name and symbol from the browser, so all ~160 currencies work.
  const ccyNames = {};
  function ccyName(c) {
    const lang = (window.I18N && I18N.lang === "en") || !window.I18N ? "en" : "fr";
    const k = lang + c; if (ccyNames[k]) return ccyNames[k];
    let n = c; try { n = new Intl.DisplayNames([lang], { type: "currency" }).of(c) || c; } catch (_) {}
    return (ccyNames[k] = n.charAt(0).toUpperCase() + n.slice(1));
  }
  function ccySym(c) {
    try { const p = new Intl.NumberFormat("en", { style: "currency", currency: c, currencyDisplay: "narrowSymbol" }).formatToParts(1).find(x => x.type === "currency"); return p ? p.value : c; } catch (_) { return c; }
  }
  const ccyMeta = c => { const k = CCY.find(x => x.ccy === c); return k ? { ...k, name: (window.I18N && I18N.lang !== "en") ? ccyName(c) : k.name } : { ccy: c, name: ccyName(c), sym: ccySym(c) }; };
  const home = () => (st.settings.home && ccyMeta(st.settings.home).ccy) || "MUR";
  const WATCH = ["MUR", "USD", "EUR", "GBP", "GHS"];
  // Currencies shown on the Rates tab: the usual five, plus any the person tracks or holds, minus their home currency.
  function myCcys() {
    const base = Array.isArray(st.settings.myCcy) ? st.settings.myCcy : [...WATCH, ...st.track.map(e => e.ccy), ...st.holds.map(h => h.ccy)];
    const favs = st.settings.favCcy || [];
    const list = [...new Set(base)].filter(c => c !== home());
    return [...favs.filter(c => list.includes(c)), ...list.filter(c => !favs.includes(c))];
  }
  function watched() { return myCcys().filter(c => murRate(c) > 0); }
  const FX = CCY.filter(c => c.ccy !== "MUR");
  function muToday() { return new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10); }
  // Today's rates for every currency (for the converter and "add new"), plus ~3 months of history for the person's own currencies.
  const fxNorm = rows => rows.map(r => ({ ...r, buy: r.buy == null ? null : Number(r.buy), sell: r.sell == null ? null : Number(r.sell), mid: Number(r.mid) }));
  function histList() { return [...new Set([...myCcys(), home(), ...st.track.map(e => e.ccy), ...st.holds.map(h => h.ccy), "USD", "EUR", "GBP"])].filter(c => c && c !== "MUR"); }
  async function fetchFx() {
    const dayAgo = n => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);
    const [recent, hist] = await Promise.all([
      sb.from("fx_rates").select("day,ccy,source,buy,sell,mid").gte("day", dayAgo(3)).order("day", { ascending: true }),
      sb.from("fx_rates").select("day,ccy,source,buy,sell,mid").gte("day", dayAgo(95)).in("ccy", histList()).order("day", { ascending: true })
    ]);
    if (recent.error || hist.error) return false;
    const seen = new Set(), rows = [];
    for (const r of [...hist.data, ...recent.data]) { const k = r.day + r.ccy + r.source; if (!seen.has(k)) { seen.add(k); rows.push(r); } }
    rows.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
    st.fx = fxNorm(rows); st.fxHist = histList().join(); st.fxFetched = true;
    return true;
  }
  async function loadRates() {
    if (!(await fetchFx())) return;
    render();
    const t = muToday();
    if (!st.fxTried && [...new Set([...myCcys(), home()])].filter(c => c !== "MUR").some(c => !st.fx.some(r => r.ccy === c && r.day === t))) {
      st.fxTried = true;
      try { const { data: res } = await sb.functions.invoke("fetch-rates", { body: {} }); st.fxStatus = res || null; } catch (_) {}
      if (await fetchFx()) render();
    }
  }
  // A currency's rate history: MCB's board when MCB lists it, otherwise market rates.
  function seriesC(c) {
    const pref = home() === "MUR" ? "mcb" : "market", other = pref === "mcb" ? "market" : "mcb";
    const m = st.fx.filter(r => r.ccy === c && r.source === pref);
    return m.length ? m : st.fx.filter(r => r.ccy === c && r.source === other);
  }
  function series(f) { return seriesC(f.ccy || f); }
  const isMcb = c => st.fx.some(r => r.ccy === c && r.source === "mcb");
  const mcbLast = c => { const m = st.fx.filter(r => r.ccy === c && r.source === "mcb"); return m[m.length - 1]; };
  // Rate history of 1 unit of c, priced in the home currency (mid rates).
  function seriesHome(c) {
    const h = home(), sc = c === "MUR" ? null : seriesC(c), sh = h === "MUR" ? null : seriesC(h);
    const days = [...new Set([...(sc || []).map(r => r.day), ...(sh || []).map(r => r.day)])].sort();
    return days.map(day => { const a = murRate(c, day), b = murRate(h, day); return a > 0 && b > 0 ? { day, mid: a / b } : null; }).filter(Boolean);
  }
  function changeSince(ser, days) {
    if (ser.length < 2) return null;
    const last = ser[ser.length - 1];
    const target = new Date(new Date(last.day + "T12:00:00").getTime() - days * 86400e3).toISOString().slice(0, 10);
    let base = null; for (const r of ser) { if (r.day <= target) base = r; }
    if (!base) { if (days > 7 && ser[0].day < last.day) base = ser[0]; else return null; }
    if (base === last) return null;
    return { pct: (last.mid - base.mid) / base.mid * 100, from: base.day };
  }
  function spark(ser) {
    if (ser.length < 2) return "";
    const W = 96, H = 28, vals = ser.map(r => r.mid), min = Math.min(...vals), max = Math.max(...vals), rng = max - min || 1;
    const t0 = new Date(ser[0].day).getTime(), t1 = new Date(ser[ser.length - 1].day).getTime() || t0 + 1;
    const pts = ser.map(r => [((new Date(r.day).getTime() - t0) / ((t1 - t0) || 1)) * (W - 4) + 2, H - 3 - ((r.mid - min) / rng) * (H - 6)]);
    const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    const up = vals[vals.length - 1] >= vals[0], col = up ? "var(--expense)" : "var(--income)";
    const last = pts[pts.length - 1];
    return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><path d="' + d + ' L' + last[0].toFixed(1) + ' ' + H + ' L2 ' + H + ' Z" fill="' + col + '" opacity=".12"/><path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="1.6" stroke-linejoin="round"/><circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2.4" fill="' + col + '"/></svg>';
  }
  function pctPill(c, label) {
    if (!c || Math.abs(c.pct) < 0.005) return c ? '<span class="pill">' + label + ' no change</span>' : "";
    // A foreign currency going up means the home currency got weaker against it.
    return '<span class="pill ' + (c.pct > 0 ? "bad" : "good") + '">' + (c.pct > 0 ? "▲ " : "▼ ") + Math.abs(c.pct).toFixed(2) + "% " + label + '</span>';
  }
  function fmtF(n, f) { const m = ccyMeta(f.ccy || f); return m.sym + (m.sym.length > 1 ? " " : "") + (Math.round(n * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function latest(f) { const s = series(f); return s.length ? s[s.length - 1] : null; }
  /* ---------- the Currencies tab ---------- */
  const fxDp = v => v >= 1 ? 2 : 4;
  const hueOf = c => [...c].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  // "$1", "€1", "GH₵1": one unit written with its symbol.
  const oneOf = c => { const m = ccyMeta(c); return m.sym + (m.sym.length > 1 && /[A-Za-z]$/.test(m.sym) ? " " : "") + "1"; };
  function cflag(c) {
    if (c === "GHS") return '<span class="cflag ghflag" aria-hidden="true"><i></i><i></i><i></i><svg viewBox="0 0 24 24"><path d="M12 3l2.6 6.2 6.7.5-5.1 4.4 1.6 6.5L12 17.1l-5.8 3.5 1.6-6.5-5.1-4.4 6.7-.5z"/></svg></span>';
    const m = ccyMeta(c), t = m.sym.length <= 3 ? m.sym : c.slice(0, 2);
    return '<span class="cflag" style="background:hsl(' + hueOf(c) + ' 45% 42%)" aria-hidden="true">' + esc(t) + '</span>';
  }
  // Price of 1 unit of c in the home currency (mid), today or on a day.
  const inHome = (c, day) => { const a = murRate(c, day), b = murRate(home(), day); return a > 0 && b > 0 ? a / b : null; };
  const allCcys = () => [...new Set(st.fx.map(r => r.ccy))].filter(c => murRate(c) > 0);
  const fmtRate = (v, c) => { const m = ccyMeta(c); return m.sym + (m.sym.length > 1 ? " " : "") + v.toLocaleString("en-US", { minimumFractionDigits: fxDp(v), maximumFractionDigits: fxDp(v) }); };

  // Converter state (kept on this phone).
  const cv = (() => { try { return JSON.parse(localStorage.getItem("mm-cv")) || {}; } catch (_) { return {}; } })();
  const saveCv = () => { try { localStorage.setItem("mm-cv", JSON.stringify(cv)); } catch (_) {} };
  function cvPair() {
    const ok = c => c === "MUR" || murRate(c) > 0, mine = watched();
    if (!cv.from || !ok(cv.from)) cv.from = mine[0] || "USD";
    if (!cv.to || !ok(cv.to)) cv.to = home();
    if (cv.from === cv.to) cv.to = cv.from === home() ? (mine[0] || "USD") : home();
    if (cv.amt == null) cv.amt = "100";
  }
  // What you'd actually get. Into rupees at MCB = MCB buys; out of rupees at MCB = MCB sells; otherwise market mid.
  function convertAmt(amt, from, to) {
    let mur, bank = null;
    if (from === "MUR") mur = amt;
    else if (to === "MUR" && isMcb(from)) { const r = mcbLast(from); mur = amt * r.buy; bank = { c: from, rate: r.buy, word: "buys" }; }
    else mur = amt * murRate(from);
    let out;
    if (to === "MUR") out = mur;
    else if (from === "MUR" && isMcb(to)) { const r = mcbLast(to); out = mur / r.sell; bank = { c: to, rate: r.sell, word: "sells" }; }
    else out = mur / murRate(to);
    const market = (from === "MUR" ? amt : amt * murRate(from)) / (to === "MUR" ? 1 : murRate(to));
    return { out, bank, market };
  }
  const fmtAmt = (v, c) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function renderConverter() {
    cvPair();
    const pill = c => cflag(c) + '<span>' + c + '</span><span class="caret">▾</span>';
    $("cvFromBtn").innerHTML = pill(cv.from); $("cvToBtn").innerHTML = pill(cv.to);
    const a = parseFloat(cv.amt) || 0;
    $("cvIn").textContent = cv.amt ? Number(cv.amt.split(".")[0] || 0).toLocaleString("en-US") + (cv.amt.includes(".") ? "." + cv.amt.split(".")[1] : "") : "0";
    if (!(murRate(cv.from) > 0 || cv.from === "MUR") || !(murRate(cv.to) > 0 || cv.to === "MUR")) { $("cvOut").textContent = "—"; $("cvRate").textContent = ""; return; }
    const r = convertAmt(a, cv.from, cv.to);
    $("cvOut").textContent = fmtAmt(r.out, cv.to);
    const one = convertAmt(1, cv.from, cv.to);
    $("cvRate").innerHTML = r.bank
      ? '<span>At MCB · ' + esc(fmtRate(1, r.bank.c).replace(/[\d.,]+$/, "1")) + ' = Rs <b>' + r.bank.rate.toFixed(2) + '</b></span><span>Market: ' + esc(fmtAmt(r.market, cv.to)) + '</span>'
      : '<span>Market rate · 1 ' + cv.from + ' = <b>' + esc(fmtRate(one.out, cv.to)) + '</b></span>';
  }
  $("cvSwap").addEventListener("click", () => { [cv.from, cv.to] = [cv.to, cv.from]; saveCv(); renderConverter(); });
  $("cvIn").addEventListener("click", () => {
    $("cvIn").classList.add("typing"); let fresh = true;
    openPad({ quick: true, onKey: k => {
      let v = fresh ? "" : (cv.amt || ""); fresh = false;
      if (k === "del") v = v.slice(0, -1);
      else if (k === ".") v = v.includes(".") ? v : (v || "0") + ".";
      else if (/^\d+$/.test(k) && k.length > 1) v = k;
      else { if (v.includes(".") && v.split(".")[1].length >= 2) return; if (v.replace(".", "").length >= 10) return; v = v === "0" ? k : v + k; }
      cv.amt = v; saveCv(); renderConverter();
    }, onClose: () => { $("cvIn").classList.remove("typing"); if (!cv.amt) { cv.amt = "0"; renderConverter(); } } });
  });
  $("cvFromBtn").addEventListener("click", () => openCcy({ pick: c => { cv.from = c; if (cv.to === c) cv.to = c === home() ? (watched()[0] || "USD") : home(); saveCv(); renderConverter(); } }));
  $("cvToBtn").addEventListener("click", () => openCcy({ pick: c => { cv.to = c; if (cv.from === c) cv.from = c === home() ? (watched()[0] || "USD") : home(); saveCv(); renderConverter(); } }));

  // The app's own number keypad.
  let pad = null;
  function openPad(o) {
    pad = o; $("kQuick").classList.toggle("noquick", !o.quick);
    $("kpad").classList.toggle("insheet", !!o.inSheet);
    $("kpad").classList.remove("hidden"); document.body.classList.add("padopen"); document.body.classList.toggle("padsheet", !!o.inSheet);
  }
  function closePad() { if (!pad) return; const p = pad; pad = null; $("kpad").classList.add("hidden"); document.body.classList.remove("padopen", "padsheet"); if (p.onClose) p.onClose(); }
  $("kpad").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b || !pad) return;
    if (b.id === "kDone") return closePad();
    pad.onKey(b.dataset.q || b.dataset.k);
  });
  document.addEventListener("click", e => { if (pad && !e.target.closest("#kpad") && !e.target.closest("[data-padtarget]") && !e.target.closest("#cvIn")) closePad(); }, true);

  // Your currencies.
  function renderFx(net) {
    const H = home(), hm = ccyMeta(H);
    renderConverter();
    const list = watched().map(c => ({ c, m: ccyMeta(c), ser: seriesHome(c) })).filter(x => x.ser.length);
    if (!st.fx.length) {
      const miss = st.fxStatus && st.fxStatus.missing_keys && st.fxStatus.missing_keys.length;
      $("fxSub").textContent = "";
      $("fxList").innerHTML = '<div class="empty">' + (miss ? "Exchange rates switch on once the rate API keys are added in Supabase." : st.fxTried ? "Couldn't get today's rates yet. They update every morning." : "Loading exchange rates…") + '</div>';
      $("fxWorth").innerHTML = "";
      renderCards();
      return;
    }
    const newest = st.fx[st.fx.length - 1].day;
    $("fxSub").textContent = (H === "MUR" ? "MCB · " : "") + new Date(newest + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    const favs = st.settings.favCcy || [];
    let html = list.map(({ c, m, ser }) => {
      const last = ser[ser.length - 1], ch = changeSince(ser, 7) || changeSince(ser, 30);
      const line = esc(oneOf(c)) + ' ≈ <b class="num">' + esc(fmtRate(last.mid, H)) + '</b>';
      const pill = ch && Math.abs(ch.pct) >= 0.05 ? '<span class="pill ' + (ch.pct > 0 ? "bad" : "good") + '">' + (ch.pct > 0 ? "▲ " : "▼ ") + Math.abs(ch.pct).toFixed(1) + '%</span>' : '<span class="pill">0%</span>';
      return '<button type="button" class="fxrow2" data-cd="' + c + '" style="--h:' + hueOf(c) + '">' + cflag(c) +
        '<span class="fxmid"><span class="fxn"><b>' + esc(m.name) + '</b> <span class="fxcode">(' + c + ')</span>' + (favs.includes(c) ? ' <span class="star">★</span>' : "") + '</span><span class="fxln">' + line + '</span></span>' +
        spark(ser.slice(-31)) + pill + '<span class="fxchev" aria-hidden="true">›</span></button>';
    }).join("");
    if (!list.length) html = '<div class="empty">Add the currencies you care about with “+ Add”.</div>';
    html += '<div class="fxtip"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span>' + esc(T(H === "MUR" ? "Tap a currency to see what you'd pay or get at the bank." : "Tap a currency to see its chart and what it's worth.")) + '</span></div>';
    $("fxList").innerHTML = html;
    $("fxWorth").innerHTML = net > 0 && list.length ? '<div class="fxworth">This month\'s left over <b class="num">' + esc(money(net)) + '</b> is worth about <b class="num">' + esc(list.slice(0, 4).map(({ c, ser }) => fmtF(net / ser[ser.length - 1].mid, c)).join(" · ")) + '</b></div>' : "";
    renderCards();
  }
  $("fxList").addEventListener("click", e => { const b = e.target.closest("[data-cd]"); if (b) openDetail(b.dataset.cd); });
  $("addCcy").addEventListener("click", () => openCcy({}));

  // Pick or manage currencies.
  let ccyMode = null;
  function openCcy(o) { ccyMode = o; $("ccySearch").value = ""; renderCcy(); $("ccyOv").classList.add("open"); }
  function renderCcy() {
    const mine = myCcys(), q = $("ccySearch").value.trim().toLowerCase(), pick = ccyMode && ccyMode.pick;
    const row = (c, act) => '<div class="ccyrow">' + '<button type="button" class="ccysel" data-pick="' + c + '">' + cflag(c) + '<span><b>' + esc(ccyMeta(c).name) + '</b> <span class="sub">' + c + '</span></span></button>' +
      (act ? '<button type="button" class="pm ' + act + '" data-' + act + '="' + c + '" aria-label="' + (act === "minus" ? "Remove " : "Add ") + esc(ccyMeta(c).name) + '">' + (act === "minus" ? "−" : "+") + '</button>' : "") + '</div>';
    $("ccyMine").innerHTML = (pick ? row(home(), null).replace("</span></button>", ' · ' + esc(T("your currency")) + '</span></button>') : "") + mine.map(c => row(c, "minus")).join("") || '<div class="sub">None yet.</div>';
    const others = allCcys().filter(c => c !== home() && !mine.includes(c)).map(c => ({ c, n: ccyMeta(c).name })).filter(x => !q || x.c.toLowerCase().includes(q) || x.n.toLowerCase().includes(q)).sort((a, b) => a.n.localeCompare(b.n));
    $("ccyAll").innerHTML = others.slice(0, q ? 60 : 25).map(x => row(x.c, "plus")).join("") + (!q && others.length > 25 ? '<div class="sub" style="margin-top:6px">' + others.length + ' ' + esc(T("currencies. Search to find the others.")) + '</div>' : "") + (q && !others.length ? '<div class="sub">' + esc(T("No currency matches that.")) + '</div>' : "");
  }
  $("ccySearch").addEventListener("input", renderCcy);
  async function setMine(list) {
    st.settings.myCcy = list; render();
    try { await saveSettings(); } catch (_) {}
    if (histList().join() !== st.fxHist) { await fetchFx(); render(); }
  }
  $("ccyOv").addEventListener("click", e => {
    const t = e.target.closest("button"); if (!t) { if (e.target === $("ccyOv")) $("ccyOv").classList.remove("open"); return; }
    if (t.id === "ccyClose") return $("ccyOv").classList.remove("open");
    const mine = myCcys();
    if (t.dataset.minus) { st.settings.favCcy = (st.settings.favCcy || []).filter(c => c !== t.dataset.minus); setMine(mine.filter(c => c !== t.dataset.minus)); renderCcy(); return; }
    if (t.dataset.plus) { setMine([...mine, t.dataset.plus]); if (!(ccyMode && ccyMode.pick)) { toast(T("Added") + " · " + ccyMeta(t.dataset.plus).name); renderCcy(); return; } }
    const c = t.dataset.pick || t.dataset.plus;
    if (c && ccyMode && ccyMode.pick) { $("ccyOv").classList.remove("open"); ccyMode.pick(c); }
    else if (c) { $("ccyOv").classList.remove("open"); openDetail(c); }
  });

  // One currency in detail.
  let cdCcy = null, cdDays = 30;
  function openDetail(c) { cdCcy = c; const ser = seriesHome(c); cdDays = ser.length > 1 ? 30 : 7; renderDetail(); $("ccyDetOv").classList.add("open"); }
  function renderDetail() {
    const c = cdCcy, H = home(), m = ccyMeta(c), full = seriesHome(c);
    if (!full.length) return;
    const last = full[full.length - 1], cut = new Date(new Date(last.day + "T12:00:00").getTime() - cdDays * 86400e3).toISOString().slice(0, 10);
    const ser = full.filter(r => r.day >= cut), first = ser[0];
    $("cdName").textContent = m.name + " · " + c;
    $("cdBig").textContent = "1 " + c + " = " + fmtRate(last.mid, H);
    const pct = ser.length > 1 ? (last.mid - first.mid) / first.mid * 100 : null;
    $("cdChg").innerHTML = pct == null || Math.abs(pct) < 0.005 ? "" : '<span class="pill ' + (pct > 0 ? "bad" : "good") + '">' + (pct > 0 ? "▲ " : "▼ ") + Math.abs(pct).toFixed(1) + "% " + esc(T("since")) + " " + esc(new Date(first.day + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })) + '</span>';
    const spanDays = (new Date(last.day) - new Date(full[0].day)) / 86400e3;
    $("cdRange").innerHTML = [[7, "1 week"], [30, "1 month"], [90, "3 months"]].map(([d, l]) => '<button type="button" class="chip" data-days="' + d + '" aria-pressed="' + (cdDays === d) + '"' + (d > 7 && spanDays < d / 3 && d !== 30 ? " disabled" : "") + '>' + esc(T(l)) + '</button>').join("");
    // MCB's two prices when MCB lists it (and home is rupees); otherwise the market line.
    const bank = H === "MUR" && isMcb(c);
    const lines = bank
      ? [{ k: "sell", col: "var(--warn)", label: "Bank charges you" }, { k: "buy", col: "var(--accent)", label: "Bank pays you" }].map(L => ({ ...L, pts: st.fx.filter(r => r.ccy === c && r.source === "mcb" && r.day >= cut).map(r => ({ day: r.day, v: r[L.k] })) }))
      : [{ col: "var(--accent)", label: "Market rate", pts: ser.map(r => ({ day: r.day, v: r.mid })) }];
    $("cdChart").innerHTML = bigChart(lines);
    $("cdLegend").innerHTML = lines.map(L => '<span><i style="background:' + L.col + '"></i>' + esc(T(L.label)) + '</span>').join("");
    const one = oneOf(c), hundred = fmtF(100, c).replace(/\.00$/, ""), hs = n => fmtF(n, H).replace(/\.00$/, "");
    const flow = (title, give, get, foot) => '<div class="cdflow"><div class="cdft">' + esc(title) + '</div><div class="cdfr"><span class="cdbox"><i>' + esc(T("You give")) + '</i><b class="num">' + esc(give) + '</b></span><span class="cdarr" aria-hidden="true">→</span><span class="cdbox get"><i>' + esc(T("You get")) + '</i><b class="num">' + esc(get) + '</b></span></div><div class="sub">' + esc(foot) + '</div></div>';
    if (bank) {
      const r = mcbLast(c);
      $("cdExplain").innerHTML = '<div class="shlbl">' + esc(T("At the bank (MCB)")) + '</div>' +
        flow(T("You have") + " " + c + " → " + T("you want") + " " + H, one, fmtF(r.buy, H), T("So") + " " + hundred + " " + T("gets you") + " " + hs(Math.round(r.buy * 100)) + ".") +
        flow(T("You have") + " " + H + " → " + T("you want") + " " + c, fmtF(r.sell, H), one, T("So") + " " + hundred + " " + T("costs you") + " " + hs(Math.round(r.sell * 100)) + ".") +
        '<p class="sub cdwhy">' + esc(T("Why two prices? The bank buys a little lower and sells a little higher. That gap is how it makes money.")) + ' (' + esc(fmtF(r.sell - r.buy, H)) + ' ' + esc(T("per")) + ' ' + c + ')</p>';
    }
    else $("cdExplain").innerHTML = flow(T("Market rate"), one, fmtRate(last.mid, H), T("So") + " " + hundred + " ≈ " + hs(Math.round(last.mid * 100)) + ". " + T("Banks and exchange shops add a margin, so expect a little less."));
    $("cdSay").textContent = pct == null || Math.abs(pct) < 0.05 ? "" : pct < 0
      ? m.name + " " + T("got cheaper. A good time to buy it, not so good to sell it.")
      : m.name + " " + T("got more expensive. A good time to sell it, not so good to buy it.");
    const fav = (st.settings.favCcy || []).includes(c), mine = myCcys().includes(c);
    $("cdFav").textContent = !mine ? T("+ Add to your currencies") : fav ? "★ " + T("Favourite") : "☆ " + T("Favourite");
  }
  function bigChart(lines) {
    const W = 320, H = 150, P = 10, all = lines.flatMap(L => L.pts.map(p => p.v)).filter(v => v > 0);
    if (all.length < 2) return '<div class="sub cdempty">' + esc(T("The chart fills in as rates are saved each day.")) + '</div>';
    const days = [...new Set(lines.flatMap(L => L.pts.map(p => p.day)))].sort(), t0 = new Date(days[0]).getTime(), t1 = new Date(days[days.length - 1]).getTime() || t0 + 1;
    const mn = Math.min(...all), mx = Math.max(...all), pad = (mx - mn) * 0.12 || mx * 0.01, lo = mn - pad, hi = mx + pad;
    const x = d => P + (W - 2 * P - 36) * ((new Date(d).getTime() - t0) / ((t1 - t0) || 1)), y = v => P + (H - 2 * P - 14) * (1 - (v - lo) / (hi - lo));
    let g = "";
    for (let i = 0; i < 4; i++) { const v = hi - (hi - lo) * i / 3, yy = y(v); g += '<line x1="' + P + '" x2="' + (W - 36) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)"/><text x="' + (W - 2) + '" y="' + (yy + 3) + '" text-anchor="end" font-size="10" fill="var(--muted)">' + v.toFixed(fxDp(v)) + '</text>'; }
    for (const L of lines) { const pts = L.pts.filter(p => p.v > 0); if (pts.length) g += '<path d="' + pts.map((p, i) => (i ? "L" : "M") + x(p.day).toFixed(1) + " " + y(p.v).toFixed(1)).join(" ") + '" fill="none" stroke="' + L.col + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'; }
    const lab = d => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    g += '<text x="' + P + '" y="' + (H - 2) + '" font-size="10" fill="var(--muted)">' + lab(days[0]) + '</text><text x="' + (W - 36) + '" y="' + (H - 2) + '" text-anchor="end" font-size="10" fill="var(--muted)">' + lab(days[days.length - 1]) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="cdsvg" role="img" aria-label="Rate chart">' + g + '</svg>';
  }
  $("cdRange").addEventListener("click", e => { const b = e.target.closest("[data-days]"); if (b && !b.disabled) { cdDays = Number(b.dataset.days); renderDetail(); } });
  $("cdClose").addEventListener("click", () => $("ccyDetOv").classList.remove("open"));
  $("ccyDetOv").addEventListener("click", e => { if (e.target === $("ccyDetOv")) $("ccyDetOv").classList.remove("open"); });
  // Rate alerts.
  const al = { ccy: null, op: "above", val: "" };
  async function openAlert(c) {
    al.ccy = c; const now = inHome(c) || 0;
    al.op = "above"; al.val = String(Math.round(now * 1.01 * (now >= 1 ? 100 : 10000)) / (now >= 1 ? 100 : 10000));
    $("alTitle").textContent = T("Tell me when 1") + " " + c + " " + T("is…");
    $("alNow").textContent = T("Right now") + ": 1 " + c + " = " + fmtRate(now, home());
    $("alErr").textContent = ""; $("alList").innerHTML = "";
    syncAlert(); $("alertOv").classList.add("open");
    const { data } = await sb.from("rate_alerts").select("*").eq("ccy", c);
    renderAlertList((data || []).filter(a => a.user_id === undefined || a.user_id === st.user.id));
  }
  function renderAlertList(list) {
    $("alList").innerHTML = list.length ? '<div class="shlbl" style="margin-top:12px">' + esc(T("Your alerts")) + '</div>' + list.map(a => '<div class="alrow"><span>' + esc(T(a.op === "above" ? "Above" : "Below")) + ' <b class="num">' + esc(fmtRate(Number(a.value), a.home)) + '</b>' + (a.fired_at ? ' <span class="pill good">' + esc(T("happened")) + '</span>' : "") + '</span><button type="button" class="iconb" data-aldel="' + esc(a.id) + '" aria-label="Delete alert">' + BIN + '</button></div>').join("") : "";
  }
  function syncAlert() {
    document.querySelectorAll("#alOp button").forEach(b => b.classList.toggle("on", b.dataset.op === al.op));
    $("alVal").textContent = (ccyMeta(home()).sym) + " " + (al.val || "0");
  }
  $("alOp").addEventListener("click", e => { const b = e.target.closest("[data-op]"); if (b) { al.op = b.dataset.op; syncAlert(); } });
  $("alVal").addEventListener("click", () => {
    let fresh = true; $("alVal").classList.add("typing");
    openPad({ quick: false, inSheet: true, onKey: k => {
      let v = fresh ? "" : al.val; fresh = false;
      if (k === "del") v = v.slice(0, -1); else if (k === ".") v = v.includes(".") ? v : (v || "0") + "."; else { if (v.includes(".") && v.split(".")[1].length >= 4) return; if (v.length >= 10) return; v = v === "0" ? k : v + k; }
      al.val = v; syncAlert();
    }, onClose: () => $("alVal").classList.remove("typing") });
  });
  $("alCancel").addEventListener("click", () => { closePad(); $("alertOv").classList.remove("open"); });
  $("alList").addEventListener("click", async e => {
    const b = e.target.closest("[data-aldel]"); if (!b) return;
    await sb.from("rate_alerts").delete().eq("id", b.dataset.aldel);
    b.closest(".alrow").remove(); toast(T("Alert removed"));
  });
  $("alSet").addEventListener("click", async () => {
    closePad();
    const v = parseFloat(al.val);
    if (!(v > 0)) { $("alErr").textContent = T("Type a rate above zero."); return; }
    $("alSet").disabled = true;
    try {
      const sub = await pushSub();
      if (!sub) { $("alErr").textContent = pushOK() ? T("Allow notifications for My Money so it can tell you.") : (isIOS && !standalone ? T("On iPhone, add My Money to your Home Screen first (Share → Add to Home Screen), then set alerts from there.") : T("This browser can't show notifications.")); return; }
      const { data: row } = await sb.from("push_subs").select("daily").eq("endpoint", sub.endpoint).maybeSingle();
      await saveReminder(sub, row ? row.daily !== false : false);
      const { error } = await sb.from("rate_alerts").insert({ ccy: al.ccy, home: home(), op: al.op, value: v, lang: (window.I18N && I18N.lang) || "en", user_id: st.user.id });
      if (error) throw error;
      $("alertOv").classList.remove("open");
      toast(T("Alert set. You'll get a notification when it happens."));
    } catch (_) { $("alErr").textContent = netMsg(); }
    finally { $("alSet").disabled = false; }
  });
  $("cdAlert").addEventListener("click", () => { $("ccyDetOv").classList.remove("open"); openAlert(cdCcy); });

  $("cdFav").addEventListener("click", async () => {
    const c = cdCcy, mine = myCcys();
    if (!mine.includes(c)) { await setMine([...mine, c]); toast(T("Added") + " · " + ccyMeta(c).name); }
    else { const f = st.settings.favCcy || []; st.settings.favCcy = f.includes(c) ? f.filter(x => x !== c) : [c, ...f]; render(); saveSettings().catch(() => {}); }
    renderDetail();
  });




  /* ---------- import from bank screenshots ---------- */
  const imp = { rows: [], busy: false };
  const normDesc = d => String(d || "").toLowerCase().replace(/[0-9#*\/.:-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 24);
  function learnedCat(desc, type) {
    const k = normDesc(desc); if (!k) return null;
    const hit = st.txs.find(t => t.type === type && t.imported && normDesc(t.note) === k);
    return hit ? hit.category : null;
  }
  function isDup(r) {
    const type = r.direction === "in" ? "income" : "expense";
    return st.txs.some(t => t.type === type && t.date === r.date && Math.abs(t.amount - r.amount) < 0.01);
  }
  function renderImp() {
    if (!imp.rows.length) { $("impList").innerHTML = ""; $("impSave").disabled = true; $("impSave").textContent = "Add"; return; }
    const groups = [["out", "Money out"], ["in", "Money in"]];
    $("impList").innerHTML = groups.map(([dir, label]) => {
      const rows = imp.rows.filter(r => r.direction === dir); if (!rows.length) return "";
      const cats = dir === "in" ? st.settings.incomeCats : st.settings.expenseCats;
      return '<div class="impgroup">' + label.toUpperCase() + '</div>' + rows.map(r => {
        const k = imp.rows.indexOf(r), opts = cats.includes(r.category) ? cats : [...cats, r.category];
        return '<div class="improw' + (r.dup ? " dup" : "") + '"><input type="checkbox" data-ik="' + k + '"' + (r.on ? " checked" : "") + ' aria-label="Import ' + esc(r.description) + '">' +
          '<div class="d"><b>' + esc(r.description || "Transaction") + '</b><span>' + esc(new Date(r.date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })) + (r.dup ? " · already logged" : "") + (r.currency && !/^(rs|mur)$/i.test(r.currency) ? " · " + esc(r.currency) : "") + '</span></div>' +
          '<span class="a num ' + (dir === "in" ? "good" : "") + '">' + (dir === "in" ? "+" : "−") + esc(money(r.amount)) + '</span>' +
          '<select data-ic="' + k + '" aria-label="Category for ' + esc(r.description) + '">' + opts.map(c => '<option' + (c === r.category ? " selected" : "") + '>' + esc(c) + '</option>').join("") + '</select></div>';
      }).join("");
    }).join("");
    const n = imp.rows.filter(r => r.on).length;
    $("impSave").disabled = n === 0 || imp.busy; $("impSave").textContent = n ? "Add " + n + (n === 1 ? " transaction" : " transactions") : "Add";
  }
  async function readShots(files) {
    files = Array.from(files || []).filter(f => /^image\//.test(f.type)).slice(0, 8);
    if (!files.length) return;
    $("impOv").classList.add("open"); $("impErr").textContent = "";
    imp.busy = true; renderImp();
    $("impStatus").innerHTML = '<span class="spinner"></span>Reading ' + files.length + (files.length === 1 ? " screenshot" : " screenshots") + '…';
    try {
      const imgs = [];
      for (const f of files) { const im = await loadImage(f); imgs.push(toCanvas(im, 2000).toDataURL("image/jpeg", 0.85).split(",")[1]); }
      let found = [];
      for (let b = 0; b < imgs.length; b += 4) {
        const { data, error } = await sb.functions.invoke("read-statement", { body: { images: imgs.slice(b, b + 4), expenseCats: st.settings.expenseCats, incomeCats: st.settings.incomeCats, today: today() } });
        if (error) { let code = ""; try { code = (await error.context.json()).error; } catch (_) {} throw new Error(code || "failed"); }
        found = found.concat((data && data.result && data.result.transactions) || []);
      }
      let added = 0;
      for (const t of found) {
        if (imp.rows.some(r => r.date === t.date && r.direction === t.direction && Math.abs(r.amount - t.amount) < 0.01 && normDesc(r.description) === normDesc(t.description))) continue;
        const type = t.direction === "in" ? "income" : "expense";
        const cats = type === "income" ? st.settings.incomeCats : st.settings.expenseCats;
        const sib = imp.rows.find(o => o.direction === t.direction && normDesc(o.description) && normDesc(o.description) === normDesc(t.description));
        const cat = learnedCat(t.description, type) || (sib && sib.category) || (cats.includes(t.category) ? t.category : (cats.includes("Other") ? "Other" : cats[cats.length - 1]));
        const r = { ...t, category: cat, touched: false }; r.dup = isDup(r); r.on = !r.dup && t.date <= today();
        imp.rows.push(r); added++;
      }
      imp.rows.sort((a, b) => b.date.localeCompare(a.date));
      const total = imp.rows.length, dups = imp.rows.filter(r => r.dup).length;
      $("impStatus").textContent = total ? "Found " + total + (total === 1 ? " transaction" : " transactions") + (dups ? " · " + dups + " already in your journal (unticked)" : "") + ". Check each one and its category, then add them." :
        "I couldn't find any transactions. Try a clearer screenshot of your transaction list.";
      if (!added && found.length) toast("Those were already on the list");
    } catch (e) {
      const m = e && e.message;
      $("impStatus").textContent = "";
      $("impErr").textContent = m === "no_key" ? "Screenshot reading isn't switched on yet (the Gemini key is missing)." : m === "rate_limited" ? "Too many reads in a short time. Wait a minute and try again." : "Couldn't read the screenshots. Check your connection and try again.";
    } finally { imp.busy = false; renderImp(); }
  }
  $("impBtn").addEventListener("click", () => { imp.rows = []; $("impStatus").textContent = ""; $("impIn").value = ""; $("impIn").click(); });
  $("impMore").addEventListener("click", () => { $("impIn").value = ""; $("impIn").click(); });
  $("impIn").addEventListener("change", () => readShots($("impIn").files));
  $("impCancel").addEventListener("click", () => { $("impOv").classList.remove("open"); imp.rows = []; });
  $("impList").addEventListener("change", e => {
    const cb = e.target.closest("[data-ik]"); if (cb) { imp.rows[+cb.dataset.ik].on = cb.checked; renderImp(); return; }
    const sel = e.target.closest("[data-ic]");
    if (sel) {
      const r = imp.rows[+sel.dataset.ic]; r.category = sel.value; r.touched = true;
      // Apply the same category to similar, untouched rows (e.g. every "WINNERS").
      const k = normDesc(r.description);
      if (k) imp.rows.forEach(o => { if (o !== r && !o.touched && o.direction === r.direction && normDesc(o.description) === k) o.category = sel.value; });
      renderImp();
    }
  });
  $("impSave").addEventListener("click", async () => {
    const pick = imp.rows.filter(r => r.on); if (!pick.length) return;
    imp.busy = true; renderImp(); $("impSave").textContent = "Adding…";
    let ok = 0;
    try {
      for (const r of pick) {
        const t = { id: uuid(), type: r.direction === "in" ? "income" : "expense", amount: r.amount, category: r.category, note: String(r.description || "").slice(0, 120), date: r.date, receipt_path: null, imported: true, created_at: new Date().toISOString() };
        await putEnc("transactions", t); st.txs.push(t); ok++;
      }
      $("impOv").classList.remove("open"); imp.rows = []; render();
      toast("Added " + ok + (ok === 1 ? " transaction" : " transactions"));
    } catch (_) {
      imp.rows = imp.rows.filter(r => !(r.on && pick.indexOf(r) < ok)); render();
      $("impErr").textContent = "Added " + ok + " of " + pick.length + ", then the connection dropped. Tap Add again for the rest.";
    } finally { imp.busy = false; renderImp(); }
  });

  /* ---------- currency tracker ---------- */
  const trkMeta = ccyMeta;
  // MUR value of 1 unit of ccy (mid rate), on a given day (latest known on or before it), or now.
  function murRate(ccy, day) {
    if (ccy === "MUR") return 1;
    const ser = seriesC(ccy); if (!ser.length) return null;
    if (!day) return ser[ser.length - 1].mid;
    let r = null; for (const x of ser) { if (x.day <= day) r = x; }
    return r ? r.mid : null;
  }
  function fmtC(n, ccy) {
    return fmtF(n, ccy);
  }
  function trkBalances() {
    const by = {};
    for (const e of st.track) by[e.ccy] = (by[e.ccy] || 0) + e.amount;
    const order = [];
    for (const e of st.track) if (!order.includes(e.ccy)) order.push(e.ccy);
    return order.map(c => ({ ccy: c, bal: Math.round(by[c] * 100) / 100 }));
  }
  function renderTracker() {
    const bals = trkBalances();
    if (!bals.length) {
      $("trackList").innerHTML = '<div class="empty">Enter an amount once, like €200, and keep watching what it\'s worth in other currencies as rates change. Add more whenever you receive it.</div>';
      return;
    }
    const newest = st.fx.length ? st.fx[st.fx.length - 1].day : null;
    const weekAgo = newest ? shiftDay(newest, -7) : null;
    $("trackList").innerHTML = bals.map(({ ccy, bal }) => {
      const m = trkMeta(ccy), rNow = murRate(ccy), entries = st.track.filter(e => e.ccy === ccy);
      const targets = [home(), ...watched()].filter((c, k, a) => c !== ccy && a.indexOf(c) === k).map(ccyMeta);
      const tiles = targets.map(t => {
        const tNow = murRate(t.ccy);
        if (!(rNow > 0) || !(tNow > 0)) return '<div class="trkv"><span>' + esc(t.ccy) + '</span><b class="sub">no rate yet</b></div>';
        const v = bal * rNow / tNow;
        const rOld = weekAgo ? murRate(ccy, weekAgo) : null, tOld = weekAgo ? murRate(t.ccy, weekAgo) : null;
        let ch = "";
        if (rOld > 0 && tOld > 0 && bal !== 0) {
          const old = bal * rOld / tOld, pct = (v - old) / Math.abs(old) * 100;
          ch = Math.abs(pct) < 0.005 ? '<i class="sub">no change this week</i>' :
            '<i class="' + (pct > 0 ? "good" : "bad") + '">' + (pct > 0 ? "▲ +" : "▼ −") + esc(fmtC(Math.abs(v - old), t.ccy)) + ' this week</i>';
        }
        return '<div class="trkv"><span>in ' + esc(t.name) + '</span><b class="num">' + esc(fmtC(v, t.ccy)) + '</b>' + ch + '</div>';
      }).join("");
      const hist = [...entries].reverse().map(e => '<button type="button" class="trkrow" data-trk="' + esc(e.id) + '"><span>' + esc(new Date(e.date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })) + (e.note ? " · " + esc(e.note) : "") + '</span><b class="num ' + (e.amount > 0 ? "good" : "bad") + '">' + (e.amount > 0 ? "+" : "−") + esc(fmtC(Math.abs(e.amount), ccy)) + '</b></button>').join("");
      return '<div class="trk"><div class="trkhead"><div class="trkbal"><span class="sub">' + esc(m.name) + ' balance</span><b class="display num">' + esc(fmtC(bal, ccy)) + '</b></div>' +
        '<div class="trkbtns"><button type="button" class="addbtn" data-trkadd="' + ccy + '" aria-label="Add ' + esc(m.name) + ' received">+ Add</button><button type="button" data-trkout="' + ccy + '" aria-label="Take ' + esc(m.name) + ' out">−</button></div></div>' +
        '<div class="trkgrid">' + tiles + '</div>' +
        '<details class="trkhist"><summary>History (' + entries.length + ')</summary>' + hist + '</details></div>';
    }).join("") + '<div class="sub" style="margin-top:8px;font-size:12px">Values use mid rates (MCB\'s rates where MCB lists the currency, market rates for the rest). "This week" compares with rates from 7 days earlier.</div>';
  }
  const tk = { id: null, ccy: "EUR", dir: "in" };
  function renderTrkChips() {
    $("trkCcy").innerHTML = CCY.filter(t => t.ccy === tk.ccy || murRate(t.ccy) > 0).map(t => '<button type="button" class="chip" data-c="' + t.ccy + '" aria-pressed="' + (t.ccy === tk.ccy) + '">' + t.ccy + '</button>').join("");
    document.querySelectorAll("#trkDir button").forEach(b => b.classList.toggle("on", b.dataset.d === tk.dir));
    $("trkAmtLbl").textContent = "Amount (" + tk.ccy + ")";
    trkHint();
  }
  function trkHint() {
    const bal = (trkBalances().find(b => b.ccy === tk.ccy) || { bal: 0 }).bal;
    const orig = tk.id ? st.track.find(e => e.id === tk.id) : null;
    const base = bal - (orig ? orig.amount : 0);
    const amt = parseFloat(String($("trkAmt").value).replace(/[^0-9.]/g, "")) || 0;
    const after = base + (tk.dir === "in" ? amt : -amt);
    $("trkHint").textContent = (base !== 0 || amt > 0) ? "Balance " + fmtC(base, tk.ccy) + (amt > 0 ? " → " + fmtC(after, tk.ccy) : "") : "";
  }
  function openTrk(opts) {
    const e = opts && opts.entry;
    tk.id = e ? e.id : null;
    tk.ccy = e ? e.ccy : (opts && opts.ccy) || (trkBalances()[0] || {}).ccy || "EUR";
    tk.dir = e ? (e.amount > 0 ? "in" : "out") : (opts && opts.dir) || "in";
    $("trkTitle").textContent = e ? "Edit entry" : tk.dir === "out" ? "Take out of your tracker" : "Add to your tracker";
    $("trkAmt").value = e ? String(Math.abs(e.amount)) : "";
    $("trkDate").value = e ? e.date : today();
    $("trkNote").value = e ? e.note : "";
    $("trkErr").textContent = "";
    $("trkDel").classList.toggle("hidden", !e);
    renderTrkChips();
    $("trkOv").classList.add("open");
    if (!e) setTimeout(() => $("trkAmt").focus(), 50);
  }
  function closeTrk() { $("trkOv").classList.remove("open"); }
  $("trkCcy").addEventListener("click", e => { const b = e.target.closest("[data-c]"); if (!b) return; tk.ccy = b.dataset.c; renderTrkChips(); });
  $("trkDir").addEventListener("click", e => { const b = e.target.closest("[data-d]"); if (!b) return; tk.dir = b.dataset.d; renderTrkChips(); });
  $("trkAmt").addEventListener("input", trkHint);
  $("trkCancel").addEventListener("click", closeTrk);
  $("trkOv").addEventListener("click", e => { if (e.target === $("trkOv")) closeTrk(); });
  $("trkForm").addEventListener("submit", async e => {
    e.preventDefault();
    const amt = parseFloat(String($("trkAmt").value).replace(/[^0-9.]/g, ""));
    if (!(amt > 0)) { $("trkErr").textContent = "Enter an amount above zero."; $("trkAmt").focus(); return; }
    if (!$("trkDate").value) { $("trkErr").textContent = "Pick the date."; return; }
    const bal = (trkBalances().find(b => b.ccy === tk.ccy) || { bal: 0 }).bal;
    const orig = tk.id ? st.track.find(x => x.id === tk.id) : null;
    const signed = Math.round((tk.dir === "in" ? amt : -amt) * 100) / 100;
    if (bal - (orig ? orig.amount : 0) + signed < -0.004) { $("trkErr").textContent = "That's more than your " + tk.ccy + " balance of " + fmtC(bal - (orig ? orig.amount : 0), tk.ccy) + "."; return; }
    const row = { ccy: tk.ccy, amount: signed, date: $("trkDate").value, note: $("trkNote").value.trim().slice(0, 80) };
    $("trkSave").disabled = true;
    try {
      const saved = { ...(orig || {}), ...row, id: tk.id || uuid(), created_at: orig ? orig.created_at : new Date().toISOString() };
      await putEnc("fx_tracker", saved);
      st.track = (tk.id ? st.track.map(x => x.id === tk.id ? saved : x) : [...st.track, saved]).sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || "").localeCompare(b.created_at || ""));
      closeTrk(); render();
      const nb = trkBalances().find(b => b.ccy === saved.ccy);
      toast((tk.id ? "Updated" : signed > 0 ? "Added " + fmtC(signed, saved.ccy) : "Took out " + fmtC(-signed, saved.ccy)) + " · balance " + fmtC(nb ? nb.bal : 0, saved.ccy));
    } catch (err) { $("trkErr").textContent = "Couldn't save. Check your connection and try again."; }
    finally { $("trkSave").disabled = false; }
  });
  $("trkDel").addEventListener("click", async () => {
    if ($("trkDel").dataset.confirm !== "1") { $("trkDel").dataset.confirm = "1"; $("trkDel").textContent = "Tap again to delete"; setTimeout(() => { $("trkDel").dataset.confirm = ""; $("trkDel").textContent = "Delete entry"; }, 3000); return; }
    $("trkDel").dataset.confirm = ""; $("trkDel").textContent = "Delete entry";
    const { error } = await delRow("fx_tracker", tk.id);
    if (error) { $("trkErr").textContent = "Couldn't delete. Try again."; return; }
    st.track = st.track.filter(x => x.id !== tk.id); closeTrk(); render(); toast("Entry deleted");
  });

  /* ---------- my foreign money ---------- */
  // Value today, in the person's home currency. With a rupee home and an MCB currency, use MCB's buy rate (what MCB pays you).
  function valueNow(hd) {
    const H = home();
    if (H === "MUR" && isMcb(hd.ccy)) { const r = latest({ ccy: hd.ccy }); return r ? { rate: r.buy, value: hd.amount * r.buy, src: "mcb" } : null; }
    const a = murRate(hd.ccy), b = murRate(H); if (!(a > 0) || !(b > 0)) return null;
    return { rate: a / b, value: hd.amount * a / b, src: "market" };
  }
  // What was paid, converted into today's home currency if it was recorded in a different one.
  function holdCost(hd) {
    const from = hd.home || "MUR", H = home();
    if (from === H) return hd.cost_mur;
    const a = murRate(from), b = murRate(H); return a > 0 && b > 0 ? hd.cost_mur * a / b : hd.cost_mur;
  }
  function gainHtml(g, base) {
    if (Math.abs(g) < 0.005) return '<span class="pill">no change</span>';
    return '<span class="pill ' + (g > 0 ? "good" : "bad") + '">' + (g > 0 ? "▲ +" : "▼ −") + esc(money(Math.abs(g))) + " (" + (g > 0 ? "+" : "−") + Math.abs(g / base * 100).toFixed(1) + '%)</span>';
  }
  function renderHolds() {
    if (!st.holds.length) { $("holdList").innerHTML = '<div class="empty" style="padding:8px 0">When you change your money into another currency, add it here to see each day if it has gained or lost value.</div>'; return; }
    let totCost = 0, totVal = 0, allValued = true;
    const rows = st.holds.map(hd => {
      const f = ccyMeta(hd.ccy), cost = holdCost(hd);
      const v = valueNow(hd), boughtAt = cost / hd.amount;
      totCost += cost; if (v) totVal += v.value; else allValued = false;
      const when = new Date(hd.date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
      return '<button type="button" class="holdrow" data-h="' + esc(hd.id) + '">' +
        '<div class="hr1"><b class="num">' + esc(fmtF(hd.amount, f)) + '</b>' + (v ? '<span>now worth <b class="num">' + esc(money(v.value)) + '</b></span>' : '<span class="sub">no rate yet</span>') + '</div>' +
        '<div class="hr2">' + (v ? gainHtml(v.value - cost, cost) : "") + '<span class="sub">paid ' + esc(money(cost)) + ' on ' + esc(when) + ' (' + esc(fmtF(boughtAt, home())) + ' each)' + (v ? ' · today ' + esc(fmtF(v.rate, home())) + (v.src === "mcb" ? " at MCB" : " market") : "") + (hd.note ? " · " + esc(hd.note) : "") + '</span></div></button>';
    }).join("");
    const g = totVal - totCost;
    const total = st.holds.length > 1 && allValued ? '<div class="plansum"><span>Paid <b class="num">' + esc(money(totCost)) + '</b></span><span>Worth now <b class="num">' + esc(money(totVal)) + '</b></span><span class="free">' + gainHtml(g, totCost) + '</span></div>' : "";
    $("holdList").innerHTML = total + rows + '<div class="sub" style="margin-top:6px">"Worth now" is what it would be worth today in your home currency' + (home() === "MUR" ? " (MCB's buy rate for currencies MCB lists)" : " (market rate)") + '.</div>';
  }
  const he = { id: null, ccy: "USD" };
  function renderHoldChips() {
    $("hCcy").innerHTML = FX.filter(f => f.ccy !== home() && (f.ccy === he.ccy || murRate(f.ccy) > 0)).map(f => '<button type="button" class="chip" data-c="' + f.ccy + '" aria-pressed="' + (f.ccy === he.ccy) + '">' + f.ccy + ' · ' + esc(f.name) + '</button>').join("");
    $("hAmtLbl").textContent = "I got (" + he.ccy + ")";
    holdHint();
  }
  function holdHint() {
    const cost = parseFloat(String($("hCost").value).replace(/[^0-9.]/g, "")), amt = parseFloat(String($("hAmt").value).replace(/[^0-9.]/g, ""));
    const H = home(), c = he.ccy, parts = [];
    if (cost > 0 && amt > 0) parts.push("You paid " + fmtF(cost / amt, H) + " per " + c + ".");
    let rate = null, how = "the market rate is ";
    if (H === "MUR" && isMcb(c)) { const r = latest({ ccy: c }); if (r) { rate = r.sell; how = "MCB sells " + c + " at "; } }
    else { const a = murRate(c), b = murRate(H); if (a > 0 && b > 0) { rate = a / b; how = "the market rate is "; } }
    if (rate) parts.push("Today " + how + fmtF(rate, H) + (cost > 0 && !(amt > 0) ? ", so about " + fmtF(cost / rate, c) + " for that amount" : "") + ".");
    $("hHint").textContent = parts.join(" ");
  }
  function openHold(hd) {
    he.id = hd ? hd.id : null; he.ccy = hd ? hd.ccy : (he.ccy && he.ccy !== home() ? he.ccy : (home() === "USD" ? "EUR" : "USD"));
    $("hCostLbl").textContent = "I paid (" + home() + ")";
    $("holdTitle").textContent = hd ? "Edit exchange" : "Record an exchange";
    $("hCost").value = hd ? String(Math.round(holdCost(hd) * 100) / 100) : ""; $("hAmt").value = hd ? String(hd.amount) : "";
    $("hDate").value = hd ? hd.date : today(); $("hNote").value = hd ? hd.note : "";
    $("hErr").textContent = ""; $("hDel").classList.toggle("hidden", !hd);
    renderHoldChips();
    $("holdOv").classList.add("open");
    if (!hd) setTimeout(() => $("hCost").focus(), 50);
  }
  function closeHold() { $("holdOv").classList.remove("open"); }
  $("hCcy").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; he.ccy = b.dataset.c; renderHoldChips(); });
  $("hCost").addEventListener("input", holdHint); $("hAmt").addEventListener("input", holdHint);
  $("hCancel").addEventListener("click", closeHold);
  $("holdOv").addEventListener("click", e => { if (e.target === $("holdOv")) closeHold(); });
  $("holdForm").addEventListener("submit", async e => {
    e.preventDefault();
    const cost = parseFloat(String($("hCost").value).replace(/[^0-9.]/g, "")), amt = parseFloat(String($("hAmt").value).replace(/[^0-9.]/g, ""));
    if (!(cost > 0)) { $("hErr").textContent = "Enter how much you paid."; $("hCost").focus(); return; }
    if (!(amt > 0)) { $("hErr").textContent = "Enter how much " + he.ccy + " you got."; $("hAmt").focus(); return; }
    if (!$("hDate").value) { $("hErr").textContent = "Pick the date."; return; }
    const row = { ccy: he.ccy, amount: Math.round(amt * 100) / 100, cost_mur: Math.round(cost * 100) / 100, home: home(), date: $("hDate").value, note: $("hNote").value.trim().slice(0, 80) };
    $("hSave").disabled = true;
    try {
      const prev = he.id ? st.holds.find(x => x.id === he.id) : null;
      const saved = { ...row, id: he.id || uuid(), created_at: prev ? prev.created_at : new Date().toISOString() };
      await putEnc("fx_holdings", saved);
      st.holds = (he.id ? st.holds.map(x => x.id === he.id ? saved : x) : [saved, ...st.holds]).sort((a, b) => b.date.localeCompare(a.date));
      closeHold(); render(); toast(he.id ? "Updated" : "Saved · " + fmtF(saved.amount, FX.find(f => f.ccy === saved.ccy)));
    } catch (err) { $("hErr").textContent = "Couldn't save. Try again."; }
    finally { $("hSave").disabled = false; }
  });
  $("hDel").addEventListener("click", async () => {
    if ($("hDel").dataset.confirm !== "1") { $("hDel").dataset.confirm = "1"; $("hDel").textContent = "Tap again to delete"; setTimeout(() => { $("hDel").dataset.confirm = ""; $("hDel").textContent = "Delete"; }, 3000); return; }
    $("hDel").dataset.confirm = ""; $("hDel").textContent = "Delete";
    const { error } = await delRow("fx_holdings", he.id);
    if (error) { $("hErr").textContent = "Couldn't delete. Try again."; return; }
    st.holds = st.holds.filter(x => x.id !== he.id); closeHold(); render(); toast("Deleted");
  });


  /* ---------- my cards: money kept in another currency, by bank account ---------- */
  const CARD_COLS = { green: ["#04211B", "#2E9A74"], wine: ["#3B0A1A", "#B4456A"], navy: ["#0A1636", "#3A5BB8"], black: ["#0B0B0D", "#55555E"], gold: ["#3A2A08", "#B8912F"], purple: ["#1E0F3A", "#7A52C9"] };
  const CARD_COL_NAMES = { green: "Green", wine: "Wine", navy: "Navy", black: "Black", gold: "Gold", purple: "Purple" };
  const BANKS = ["MCB", "SBM", "Absa", "MauBank", "AfrAsia", "Bank One", "Cash"];
  const r2 = n => Math.round(n * 100) / 100;
  const fmtHome = n => fmtF(n, home());
  const fmtHome0 = n => fmtF(Math.round(n), home()).replace(/\.00$/, "");
  // What 1 unit of c is worth in the home currency if you changed it today: MCB's buying price when MCB lists it, otherwise the market rate.
  function cardRate(c) {
    const H = home(); if (c === H) return 1;
    if (H === "MUR" && isMcb(c)) { const r = mcbLast(c); if (r && r.buy > 0) return r.buy; }
    return inHome(c);
  }
  // A paid amount in today's home currency, if it was recorded in another one.
  function inHomeNow(amount, from) {
    const H = home(); if (!from || from === H) return amount;
    const a = murRate(from), b = murRate(H); return a > 0 && b > 0 ? amount * a / b : amount;
  }
  function cardStats(cd) {
    const ins = cd.ins || [], bal = r2(ins.reduce((a, x) => a + x.amount, 0)), rate = cardRate(cd.ccy);
    const adds = ins.filter(x => x.amount > 0), totIn = adds.reduce((a, x) => a + x.amount, 0);
    const costed = adds.filter(x => x.cost > 0), cAmt = costed.reduce((a, x) => a + x.amount, 0), cCost = costed.reduce((a, x) => a + inHomeNow(x.cost, x.home), 0);
    let g = null;
    if (cAmt > 0 && rate > 0 && totIn > 0 && bal > 0) {
      // Money taken out leaves the rest at the same average price.
      const keep = Math.min(1, bal / totIn), amt = cAmt * keep, paid = cCost * keep;
      g = { amt, paid, worth: amt * rate, gain: amt * rate - paid, part: cAmt < totIn - 0.004 };
    }
    return { bal, rate, worth: rate > 0 ? bal * rate : null, g };
  }
  const cardCols = cd => CARD_COLS[cd.color] || CARD_COLS.green;
  function cardSince(cd) { const d = new Date(cd.created_at || Date.now()); return String(d.getMonth() + 1).padStart(2, "0") + "/" + String(d.getFullYear()).slice(2); }
  function cardHtml(cd, tag) {
    const [c1, c2] = cardCols(cd), m = ccyMeta(cd.ccy), bank = (cd.bank || "").trim() || T("My card");
    const nm = (st.settings.name || "").trim().toUpperCase().slice(0, 22);
    const t = tag || "div";
    return '<' + t + (t === "button" ? ' type="button" data-card="' + esc(cd.id) + '" aria-label="' + esc(bank + " " + (cd.name || "") + ", " + T("open")) + '"' : "") + ' class="bcard" style="--c1:' + c1 + ';--c2:' + c2 + '">' +
      '<svg class="bcwave" viewBox="0 0 358 226" preserveAspectRatio="none" aria-hidden="true"><path d="M-10 170C80 120 160 220 370 130M-10 185C90 135 170 235 370 145M-10 200C100 150 180 250 370 160" fill="none" stroke="#fff"/><circle cx="330" cy="20" r="70" fill="none" stroke="#fff"/><circle cx="330" cy="20" r="95" fill="none" stroke="#fff"/></svg>' +
      '<span class="bcr1"><span class="bcbank"><span class="bcmono" aria-hidden="true">' + esc(bank.slice(0, 1).toUpperCase()) + '</span><b>' + esc(bank) + '</b></span><span class="bcacct">' + esc(cd.name || "") + '</span></span>' +
      '<span class="bcr2"><span class="bcchip" aria-hidden="true"></span><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8.5 8.5a5 5 0 0 1 0 7M12 6a8.5 8.5 0 0 1 0 12M15.5 3.5a12 12 0 0 1 0 17"/></svg></span>' +
      '<span class="bcnum"><i>••••</i><i>••••</i><i>••••</i><i>' + (cd.last4 ? esc(cd.last4) : "••••") + '</i></span>' +
      '<span class="bcr4"><span class="bcwho"><i>' + esc(T("SINCE")) + ' <b>' + cardSince(cd) + '</b></i>' + (nm ? '<span>' + esc(nm) + '</span>' : "") + '</span><span class="bcccy"><span>' + esc(m.sym.length <= 3 ? m.sym : cd.ccy.slice(0, 1)) + '</span><b>' + esc(cd.ccy) + '</b></span></span>' +
      '</' + t + '>';
  }
  function gainBadge(gain, base) {
    if (Math.abs(gain) < 0.5) return '<span class="pill">' + esc(T("no change")) + '</span>';
    return '<span class="pill ' + (gain > 0 ? "good" : "bad") + '">' + (gain > 0 ? "▲ +" : "▼ −") + esc(fmtHome0(Math.abs(gain))) + (base ? " (" + (gain > 0 ? "+" : "−") + Math.abs(gain / base * 100).toFixed(1) + "%)" : "") + '</span>';
  }
  function renderCards() {
    const el = $("cardsList"); if (!el) return;
    const list = st.cards || [];
    if (!list.length) { el.innerHTML = '<div class="empty">' + esc(T("Keep euros, dollars or any other currency in a bank? Add a card for each account and see what it's worth in your money every day.")) + '</div>'; $("cardsTotal").innerHTML = ""; return; }
    let worth = 0, paid = 0, gw = 0, valued = true;
    for (const cd of list) { const s = cardStats(cd); if (s.worth == null) valued = false; else worth += s.worth; if (s.g) { paid += s.g.paid; gw += s.g.worth; } }
    $("cardsTotal").innerHTML = valued && list.length > 1 ? '<div class="cardtot"><span><span class="sub">' + esc(T("All cards together, worth today")) + '</span><b class="num">' + esc(fmtHome0(worth)) + '</b></span>' + (paid > 0 ? gainBadge(gw - paid) : "") + '</div>' : "";
    el.innerHTML = list.map(cd => {
      const s = cardStats(cd);
      return '<div class="cardwrap">' + cardHtml(cd, "button") + '</div>';
    }).join("") + '<div class="sub cardhint">' + esc(T("Tap a card to see how much is in it.")) + '</div>';
  }
  $("cardsList").addEventListener("click", e => { const b = e.target.closest("[data-card]"); if (b) openCard(b.dataset.card); });
  $("addCard").addEventListener("click", () => openCardEdit(null));

  const cardOf = id => (st.cards || []).find(x => x.id === id);
  async function saveCard(cd) { await putEnc("lists", cd); st.cards = (st.cards || []).some(x => x.id === cd.id) ? st.cards.map(x => x.id === cd.id ? cd : x) : [...(st.cards || []), cd]; }
  function openCard(id) {
    const cd = cardOf(id); if (!cd) return;
    const s = cardStats(cd), m = ccyMeta(cd.ccy), ins = [...(cd.ins || [])].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const rate = s.rate, dd = d => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    const adds = (cd.ins || []).filter(x => x.amount > 0).length;
    let overall = "";
    const SV = d => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
    const IC = { bars: '<path d="M6 20v-6M12 20V8M18 20V4"/>', wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>', coins: '<ellipse cx="14" cy="6" rx="6" ry="2.5"/><path d="M8 6v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V6M4 13c0-1.4 2.7-2.5 6-2.5M4 13v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5"/>',
      down: '<path d="M12 5v14M6 13l6 6 6-6"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
      minus: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>', swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>', pen: '<path d="M4 20l4-1 11-11-3-3L5 16z"/>', chev: '<path d="M9 6l6 6-6 6"/>' };
    if (s.g) {
      const g = s.g, pct = g.paid ? g.gain / g.paid * 100 : 0, flat = Math.abs(g.gain) < 0.5, upish = g.gain >= 0;
      overall = '<div class="cshead"><span class="csic">' + SV(IC.bars) + '</span><h3>' + esc(T("Overall")) + '</h3></div>' +
        '<div class="cardsum2"><div><span class="csic">' + SV(IC.wallet) + '</span><span><i>' + esc(T("You paid in total")) + '</i><b class="num">' + esc(fmtHome0(g.paid)) + '</b></span></div>' +
        '<div><span class="csic">' + SV(IC.coins) + '</span><span><i>' + esc(T("Worth today")) + '</i><b class="num">' + esc(fmtHome0(g.worth)) + '</b></span></div></div>' +
        '<div class="cardres2 ' + (flat ? "flat" : upish ? "up" : "down") + '"><svg class="crwave" viewBox="0 0 120 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60 C20 40 30 50 45 30 C60 12 72 34 88 22 C100 12 110 18 120 4 L120 60Z"/></svg>' +
        '<span class="csic">' + SV(upish ? IC.up : IC.down) + '</span><span class="crtxt"><b class="num">' + (flat ? esc(T("No change")) : (g.gain > 0 ? "+" : "−") + esc(fmtHome0(Math.abs(g.gain))) + " (" + (g.gain > 0 ? "+" : "−") + Math.abs(pct).toFixed(1) + "%)") + '</b><span>' +
        esc(flat ? T("It's worth about what you paid.") : g.gain > 0 ? T("You've gained this much overall, because") + " " + m.name + " " + T("is worth more now than when you bought it.") : T("You've lost this much overall, because") + " " + m.name + " " + T("is cheaper now than when you bought it.")) +
        (g.part ? " " + esc(T("This counts only the money you entered a price for.")) : "") + '</span></span></div>' +
        (rate > 0 ? '<div class="crinfo">' + SV(IC.info) + '<span>' + esc(T("“Worth today” is what you'd get if you changed it all now")) + " (" + esc(fmtHome(rate)) + " " + esc(T("per")) + " " + esc(cd.ccy) + (home() === "MUR" && isMcb(cd.ccy) ? ", MCB" : "") + ').</span></div>' : "");
    } else if (adds) overall = '<p class="sub">' + esc(T("Add what you paid when you add money, and you'll see here if you gained or lost.")) + '</p>';
    const symT = esc(m.sym.length <= 3 ? m.sym : cd.ccy.slice(0, 1));
    const rows = ins.map(x => {
      let right = "", line = dd(x.date);
      if (x.amount > 0 && x.cost > 0 && rate > 0) { const paid = inHomeNow(x.cost, x.home), now = x.amount * rate; right = gainBadge(now - paid); line += " · " + T("paid") + " " + fmtHome0(paid) + ", " + T("now") + " " + fmtHome0(now); }
      else if (x.amount < 0 && !x.move) line += " · " + T("taken out");
      if (x.move) { const o = cardOf(x.peer); line += " · " + (x.amount < 0 ? T("moved to") : T("moved from")) + " " + (o ? cardLabel(o) : T("a deleted card")); }
      if (x.note) line += " · " + x.note;
      return '<button type="button" class="cerow" data-x="entry" data-id="' + esc(x.id) + '"><span class="cesym' + (x.amount < 0 ? " out" : "") + '" aria-hidden="true">' + symT + '</span><span class="cemid"><b class="num">' + (x.amount < 0 ? "−" : "+") + esc(fmtF(Math.abs(x.amount), cd.ccy)) + '</b><span>' + esc(line) + '</span></span>' + right + '<span class="cechev">' + SV(IC.chev) + '</span></button>';
    }).join("");
    openX('<h2 id="xTitle" class="vh">' + esc((cd.bank || "") + " " + (cd.name || "")) + '</h2><div class="cardwrap">' + cardHtml(cd) + '</div>' +
      '<div class="cardin1"><span class="sub">' + esc(T("In this card")) + '</span><b class="display num">' + esc(fmtF(s.bal, cd.ccy)) + '</b><span class="sub">' + (s.worth != null ? "≈ " + esc(fmtHome0(s.worth)) + " " + esc(T("today")) + " · " : "") + adds + " " + esc(T(adds === 1 ? "addition" : "additions")) + '</span></div>' +
      '<button type="button" class="btn primary wide" data-x="add">+ ' + esc(T("Add money to this card")) + '</button>' +
      overall +
      (rows ? '<div class="cshead"><span class="csic plain">' + SV(IC.layers) + '</span><h3>' + esc(T("Each time")) + '</h3></div><div class="celist">' + rows + '</div>' : "") +
      '<div class="cardacts">' + (s.bal > 0 ? '<button type="button" class="btn" data-x="out">' + SV(IC.minus) + esc(T("Take out")) + '</button>' : "") + (s.bal > 0 && st.cards.length > 1 ? '<button type="button" class="btn" data-x="move">' + SV(IC.swap) + esc(T("Move")) + '</button>' : "") + '<button type="button" class="btn" data-x="edit">' + SV(IC.pen) + esc(T("Edit card")) + '</button><button type="button" class="btn primary" data-x="close">' + esc(T("Close")) + '</button></div>',
      { add: () => openCardMoney(id, "in"), out: () => openCardMoney(id, "out"), move: () => openCardMove(id), edit: () => openCardEdit(id), entry: b => openCardMoney(id, null, b.dataset.id) });
  }
  // Add money to a card, take some out, or change an earlier entry.
  function openCardMoney(id, dir, entryId) {
    const cd = cardOf(id); if (!cd) return;
    const x = entryId ? (cd.ins || []).find(e => e.id === entryId) : null;
    const out = x ? x.amount < 0 : dir === "out", H = home(), c = cd.ccy, sym = ccyMeta(c).sym;
    const amt0 = x ? Math.abs(x.amount) : "", cost0 = x && x.cost ? r2(inHomeNow(x.cost, x.home)) : "";
    openX('<h2 id="xTitle">' + esc(x ? T("Change entry") : out ? T("Take money out") : T("Add money")) + '</h2><p class="sub">' + esc(((cd.bank || "") + " · " + (cd.name || "")).replace(/^ · /, "")) + '</p>' +
      '<div class="field"><label for="xAmt">' + esc(out ? T("How much did you take out?") : T("How much did you add?")) + ' (' + esc(c) + ')</label><input id="xAmt" class="big" inputmode="decimal" placeholder="' + esc(sym) + ' 0.00" value="' + amt0 + '"' + (x ? "" : " autofocus") + '></div>' +
      (out ? "" : '<div class="field"><label for="xCost">' + esc(T("How much did you pay for it?")) + ' (' + esc(H) + ', ' + esc(T("optional")) + ')</label><input id="xCost" class="big" inputmode="decimal" placeholder="0.00" value="' + cost0 + '"></div>') +
      '<div class="sub cardhint2" id="xHint"></div>' +
      '<div class="row2"><div class="field"><label for="xDate">' + esc(T("Date")) + '</label><input type="date" id="xDate" value="' + esc(x ? x.date : today()) + '"></div><div class="field"><label for="xNote">' + esc(T("Note (optional)")) + '</label><input id="xNote" maxlength="60" value="' + esc(x ? x.note || "" : "") + '"></div></div><div class="err"></div>' +
      '<div class="actions">' + (x ? '<button type="button" class="btn danger" data-x="del">' + esc(T("Delete")) + '</button>' : "") + '<div class="right"><button type="button" class="btn ghost" data-x="back">' + esc(T("Cancel")) + '</button><button type="submit" class="btn primary">' + esc(x ? T("Save") : out ? T("Take out") : T("Add")) + '</button></div></div>',
      { back: () => openCard(id),
        input: () => {
          const a = num("xAmt"), p = out ? 0 : num("xCost"), rate = cardRate(c), bits = [];
          if (a > 0 && p > 0) bits.push(T("That's") + " " + fmtHome(p / a) + " " + T("for each") + " " + c + ".");
          if (rate > 0) bits.push(T("Today") + (H === "MUR" && isMcb(c) ? " MCB " + T("would give you") + " " : " " + T("it's worth") + " ") + fmtHome(rate) + (a > 0 ? ", " + T("so") + " " + fmtF(a, c) + " ≈ " + fmtHome0(a * rate) : "") + ".");
          $("xHint").textContent = bits.join(" ");
        },
        del: async b => {
          if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = T("Tap again to delete"); return; }
          const next = { ...cd, ins: (cd.ins || []).filter(e => e.id !== entryId) };
          // A move has two sides: deleting one deletes the other too.
          const peer = x.move ? cardOf(x.peer) : null, peerNext = peer ? { ...peer, ins: (peer.ins || []).filter(e => e.move !== x.move) } : null;
          try { await saveCard(next); if (peerNext) await saveCard(peerNext); } catch (_) { return xErr(netMsg()); }
          render(); openCard(id); toast(T("Deleted"));
        },
        submit: async () => {
          const a = num("xAmt"), p = out ? 0 : num("xCost");
          if (!(a > 0)) return xErr(T("Enter an amount above zero."));
          if (!$("xDate").value) return xErr(T("Pick the date."));
          const bal = cardStats(cd).bal - (x ? x.amount : 0);
          if (out && a > bal + 0.004) return xErr(T("That's more than what's in this card") + " (" + fmtF(bal, c) + ").");
          const e = { ...(x && x.move ? { move: x.move, peer: x.peer } : {}), id: x ? x.id : uuid(), amount: r2(out ? -a : a), date: $("xDate").value, note: $("xNote").value.trim().slice(0, 60) };
          if (p > 0) { e.cost = r2(p); e.home = H; }
          const next = { ...cd, ins: x ? (cd.ins || []).map(y => y.id === x.id ? e : y) : [...(cd.ins || []), e] };
          try { await saveCard(next); } catch (_) { return xErr(netMsg()); }
          render(); openCard(id);
          toast(x ? T("Updated") : (out ? T("Took out") : T("Added")) + " " + fmtF(a, c));
        } });
    xh.input();
  }
  const cardLabel = cd => ((cd.bank || "").trim() + " · " + (cd.name || "").trim()).replace(/^ · | · $/g, "") || T("My card");
  // Move money from one card to another, in the same or another currency. The price paid moves with it.
  function openCardMove(id) {
    const from = cardOf(id); if (!from) return;
    const others = st.cards.filter(x => x.id !== id), s0 = cardStats(from);
    const to0 = (others.find(x => x.ccy === from.ccy) || others[0]).id;
    openX('<h2 id="xTitle">' + esc(T("Move money")) + '</h2><p class="sub">' + esc(T("From")) + ' ' + esc(cardLabel(from)) + ' · ' + esc(fmtF(s0.bal, from.ccy)) + ' ' + esc(T("in it")) + '</p>' +
      '<div class="ask" style="margin:8px 0">' + esc(T("To")) + '</div>' + chipsHtml("to", others.map(x => [x.id, cardLabel(x) + " (" + x.ccy + ")"]), to0) +
      '<div class="field"><label for="xAmt">' + esc(T("How much are you moving?")) + ' (' + esc(from.ccy) + ')</label><input id="xAmt" class="big" inputmode="decimal" placeholder="0.00" autofocus></div>' +
      '<div class="field hidden" id="xGotF"><label for="xGot" id="xGotL"></label><input id="xGot" class="big" inputmode="decimal" placeholder="0.00"></div>' +
      '<div class="sub cardhint2" id="xHint"></div>' +
      '<div class="row2"><div class="field"><label for="xDate">' + esc(T("Date")) + '</label><input type="date" id="xDate" value="' + today() + '"></div><div class="field"><label for="xNote">' + esc(T("Note (optional)")) + '</label><input id="xNote" maxlength="60"></div></div><div class="err"></div>' +
      '<div class="actions"><div class="right"><button type="button" class="btn ghost" data-x="back">' + esc(T("Cancel")) + '</button><button type="submit" class="btn primary">' + esc(T("Move")) + '</button></div></div>',
      { back: () => openCard(id),
        pick: b => { pickHandler(b); $("xGot").dataset.typed = ""; xh.input(); },
        input: t => {
          const to = cardOf(picked("to")), a = num("xAmt"), cross = to && to.ccy !== from.ccy;
          if (t && t.id === "xGot") $("xGot").dataset.typed = "1";
          $("xGotF").classList.toggle("hidden", !cross);
          if (cross) {
            $("xGotL").textContent = T("How much arrived?") + " (" + to.ccy + ")";
            const ra = murRate(from.ccy), rb = murRate(to.ccy);
            if (!$("xGot").dataset.typed && a > 0 && ra > 0 && rb > 0) $("xGot").value = String(r2(a * ra / rb));
          }
          $("xHint").textContent = a > s0.bal + 0.004 ? T("That's more than what's in this card") + " (" + fmtF(s0.bal, from.ccy) + ")." : cross ? T("The amount that arrived is filled in at today's market rate. Change it to what your bank actually gave you.") : "";
        },
        submit: async () => {
          const to = cardOf(picked("to")), a = num("xAmt");
          if (!to) return xErr(T("Pick the card to move it to."));
          if (!(a > 0)) return xErr(T("Enter an amount above zero."));
          if (a > s0.bal + 0.004) return xErr(T("That's more than what's in this card") + " (" + fmtF(s0.bal, from.ccy) + ").");
          const got = to.ccy === from.ccy ? a : num("xGot");
          if (!(got > 0)) return xErr(T("Enter how much arrived."));
          if (!$("xDate").value) return xErr(T("Pick the date."));
          const mv = uuid(), date = $("xDate").value, note = $("xNote").value.trim().slice(0, 60);
          const outE = { id: uuid(), amount: r2(-a), date, note, move: mv, peer: to.id }, inE = { id: uuid(), amount: r2(got), date, note, move: mv, peer: from.id };
          // What was paid for the money that moves goes with it, when the whole card has a price.
          if (s0.g && !s0.g.part && s0.g.amt > 0) { inE.cost = r2(a * s0.g.paid / s0.g.amt); inE.home = home(); }
          try { await saveCard({ ...from, ins: [...(from.ins || []), outE] }); await saveCard({ ...to, ins: [...(to.ins || []), inE] }); } catch (_) { return xErr(netMsg()); }
          render(); openCard(to.id); toast(T("Moved") + " " + fmtF(a, from.ccy) + " → " + cardLabel(to));
        } });
    xh.input();
  }
  // Create or edit a card.
  function openCardEdit(id) {
    const cd = id ? cardOf(id) : { id: null, bank: "", name: "", ccy: (watched()[0] || (home() === "USD" ? "EUR" : "USD")), color: "green", last4: "", created_at: new Date().toISOString() };
    if (!cd) return;
    const ccys = [...new Set([cd.ccy, ...watched(), ...allCcys().filter(c => c !== home()).sort((a, b) => ccyMeta(a).name.localeCompare(ccyMeta(b).name))])];
    const preview = () => ({ ...cd, bank: $("xBank").value.trim(), name: $("xName").value.trim(), ccy: $("xCcy").value, color: picked("color") || "green", last4: ($("xLast4").value.match(/\d/g) || []).join("").slice(-4) });
    openX('<h2 id="xTitle">' + esc(id ? T("Edit card") : T("Add a card")) + '</h2><div id="xPrev">' + cardHtml(cd) + '</div>' +
      '<div class="field"><label for="xBank">' + esc(T("Bank")) + '</label><input id="xBank" maxlength="16" value="' + esc(cd.bank || "") + '" placeholder="' + esc(T("e.g. MCB")) + '"' + (id ? "" : " autofocus") + '></div>' +
      '<div class="chips" style="margin:-4px 0 10px">' + BANKS.map(b => '<button type="button" class="chip" data-x="bank" data-v="' + esc(b) + '">' + esc(T(b)) + '</button>').join("") + '</div>' +
      '<div class="field"><label for="xName">' + esc(T("Account name")) + '</label><input id="xName" maxlength="22" value="' + esc(cd.name || "") + '" placeholder="' + esc(T("e.g. Euro savings")) + '"></div>' +
      '<div class="field"><label for="xCcy">' + esc(T("Currency")) + '</label><select id="xCcy"' + (id && (cd.ins || []).length ? " disabled" : "") + '>' + ccys.map(c => '<option value="' + c + '"' + (c === cd.ccy ? " selected" : "") + '>' + esc(ccyMeta(c).name) + ' (' + c + ')</option>').join("") + '</select></div>' +
      '<div class="ask" style="margin:8px 0">' + esc(T("Card colour")) + '</div><div class="chips swatches" data-group="color">' + Object.keys(CARD_COLS).map(k => '<button type="button" class="chip swatch" data-x="pick" data-g="color" data-v="' + k + '" aria-pressed="' + ((cd.color || "green") === k) + '" aria-label="' + esc(T(CARD_COL_NAMES[k])) + '" style="--c1:' + CARD_COLS[k][0] + ';--c2:' + CARD_COLS[k][1] + '"></button>').join("") + '</div>' +
      '<div class="field"><label for="xLast4">' + esc(T("Last 4 digits on the card (optional)")) + '</label><input id="xLast4" inputmode="numeric" maxlength="4" value="' + esc(cd.last4 || "") + '" placeholder="1234"></div>' +
      '<p class="sub">' + esc(T("Only the last 4 digits. Never type your full card number here.")) + '</p><div class="err"></div>' +
      '<div class="actions">' + (id ? '<button type="button" class="btn danger" data-x="del">' + esc(T("Delete card")) + '</button>' : "") + '<div class="right"><button type="button" class="btn ghost" data-x="' + (id ? "back" : "close") + '">' + esc(T("Cancel")) + '</button><button type="submit" class="btn primary">' + esc(id ? T("Save") : T("Create card")) + '</button></div></div>',
      { back: () => openCard(id),
        bank: b => { $("xBank").value = b.dataset.v === "Cash" ? T("Cash") : b.dataset.v; xh.input(); },
        pick: b => { pickHandler(b); xh.input(); },
        input: () => { $("xPrev").innerHTML = cardHtml(preview()); },
        del: async b => {
          if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = T("Tap again: deletes the card and its entries"); return; }
          const { error } = await delRow("lists", id); if (error) return xErr(netMsg());
          st.cards = st.cards.filter(x => x.id !== id); closeX(); render(); toast(T("Card deleted"));
        },
        submit: async () => {
          const p = preview();
          if (!p.bank && !p.name) return xErr(T("Give it a bank or a name."));
          const next = { ...(id ? cd : { id: uuid(), kind: "fxcard", ins: [], created_at: new Date().toISOString() }), bank: p.bank.slice(0, 16), name: p.name.slice(0, 22), ccy: id && (cd.ins || []).length ? cd.ccy : p.ccy, color: p.color, last4: p.last4 };
          try { await saveCard(next); } catch (_) { return xErr(netMsg()); }
          if (!myCcys().includes(next.ccy)) setMine([...myCcys(), next.ccy]);
          render(); openCard(next.id); if (!id) toast(T("Card created. Add money to it."));
        } });
  }
  // Once: the old "Currency tracker" and "My foreign money" entries become cards. The old rows are left as they were.
  let cardsMoving = false;
  async function migrateCards() {
    if ((st.settings.cardsV || 0) >= 2 || cardsMoving || !st.key) return;
    cardsMoving = true;
    try {
      let changed = false;
      const moneyName = c => (ccyMeta(c).name + " " + T("money")).slice(0, 22), exName = c => (ccyMeta(c).name + " " + T("exchanges")).slice(0, 22);
      if (!st.settings.cardsV) {
        // One card per currency, holding both the tracker amounts and the recorded exchanges (with what was paid).
        const made = [], cols = ["green", "wine", "navy", "purple", "gold", "black"], by = {};
        for (const e of st.track || []) (by[e.ccy] = by[e.ccy] || []).push({ id: e.id, amount: r2(e.amount), date: e.date, note: e.note || "" });
        for (const h of st.holds || []) (by[h.ccy] = by[h.ccy] || []).push({ id: h.id, amount: r2(h.amount), cost: r2(h.cost_mur), home: h.home || "MUR", date: h.date, note: h.note || "" });
        for (const c in by) {
          const first = by[c].map(x => x.date).sort()[0] || today();
          made.push({ id: uuid(), kind: "fxcard", bank: "", name: moneyName(c), ccy: c, color: cols[made.length % cols.length], last4: "", ins: by[c], created_at: new Date(first + "T12:00:00").toISOString() });
        }
        for (const cd of made) await putEnc("lists", cd);
        st.cards = [...(st.cards || []), ...made]; changed = made.length > 0;
      } else {
        // Accounts moved by the first version got a separate "… exchanges" card: fold it into that currency's other card.
        for (const ex of (st.cards || []).filter(x => !x.bank && x.name === exName(x.ccy))) {
          const target = st.cards.find(x => x.id !== ex.id && x.ccy === ex.ccy && x.name === moneyName(x.ccy)) || st.cards.find(x => x.id !== ex.id && x.ccy === ex.ccy && x.name !== exName(x.ccy));
          if (target) {
            const ids = new Set((target.ins || []).map(e => e.id));
            const next = { ...target, ins: [...(target.ins || []), ...(ex.ins || []).filter(e => !ids.has(e.id))] };
            if (new Date(ex.created_at) < new Date(next.created_at)) next.created_at = ex.created_at;
            await putEnc("lists", next);
            const { error } = await delRow("lists", ex.id); if (error) throw error;
            st.cards = st.cards.filter(x => x.id !== ex.id).map(x => x.id === next.id ? next : x);
          } else {
            const next = { ...ex, name: moneyName(ex.ccy) };
            await putEnc("lists", next);
            st.cards = st.cards.map(x => x.id === ex.id ? next : x);
          }
          changed = true;
        }
      }
      // Only write when something moved: new accounts have nothing to move, and an extra settings write could race with their first edits.
      st.settings.cardsV = 2;
      if (changed) { await saveSettings(); render(); }
    } catch (_) {} finally { cardsMoving = false; }
  }

  /* ---------- budgets ---------- */
  function spentIn(cat, m) { return monthTx(m).filter(t => t.type !== "income" && t.category === cat).reduce((a, t) => a + t.amount, 0); }
  function budgetState(cat, m) {
    const limit = Number((st.settings.budgets || {})[cat]); if (!(limit > 0)) return null;
    const spent = spentIn(cat, m), left = limit - spent, pct = spent / limit;
    return { limit, spent, left, pct, level: pct > 1 ? "over" : pct >= 0.8 ? "warn" : "ok" };
  }
  // Spending limits: monthly budgets (kept in settings) and weekly / specific-day limits (kept as period plans).
  function limitRows() {
    const b = st.settings.budgets || {}, bm = ym(new Date());
    const [y, mo] = bm.split("-").map(Number);
    const mDays = new Date(y, mo, 0).getDate() - new Date().getDate() + 1;
    const rows = Object.keys(b).filter(c => Number(b[c]) > 0).map(c => {
      const r = budgetState(c, bm);
      return { key: "b:" + c, cat: c, name: c, limit: r.limit, spent: r.spent, left: r.left, pct: r.pct, when: "Every month", daysLeft: mDays, status: "active" };
    });
    for (const x of st.plans.filter(isPeriod)) {
      const w = planWindow(x), spent = w.status === "upcoming" ? 0 : planSpent(x, w), left = x.amount - spent;
      const fp = fundingPot(x);
      const when = x.repeat === "weekly" ? "Every week · " + rangeLabel(w.s, w.e) + " · " + weeksLeftText(x) + (fp ? " · " + T("from") + " " + fp.title + " (" + money(planLeft(fp)) + " " + T("left") + ")" : "") : rangeLabel(w.s, w.e);
      const custom = x.title && x.title !== x.category + " limit" && !/ · /.test(x.title);
      rows.push({ key: "p:" + x.id, cat: x.category, name: custom ? x.title : x.category, start: w.s, limit: x.amount, spent, left, pct: x.amount > 0 ? spent / x.amount : 0, when, daysLeft: w.status === "active" ? dayDiff(today(), w.e) + 1 : 0, status: w.status });
    }
    return rows;
  }
  function limitRowHtml(r, link) {
    const ended = r.status === "ended", upcoming = r.status === "upcoming";
    const col = r.left < 0 ? "var(--expense)" : r.pct >= 0.8 ? "#d48a12" : "var(--income)";
    const status = upcoming ? '<b class="num">' + esc(money(r.limit)) + '</b>' : r.left >= 0 ? '<b class="num" style="color:' + (ended ? "var(--muted)" : col) + '">' + esc(money(r.left)) + '</b> left' : '<b class="num" style="color:var(--expense)">Over by ' + esc(money(-r.left)) + '</b>';
    const perDay = !ended && !upcoming && r.left > 0 && r.daysLeft > 1 ? ' · about ' + esc(money(r.left / r.daysLeft)) + '/day for ' + r.daysLeft + ' days' : "";
    const sub = upcoming ? "Starts " + esc(new Date(r.start + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" })) : ended ? "Ended · " + esc(money(r.spent)) + " of " + esc(money(r.limit)) + " used" : esc(money(r.spent)) + " of " + esc(money(r.limit)) + " used" + perDay;
    return '<button type="button" class="budget' + (ended ? " ended" : "") + '" ' + (link ? 'data-go="plans"' : 'data-l="' + esc(r.key) + '"') + '>' +
      '<div class="bt"><span class="name">' + catDot(r.cat, "expense") + '<span>' + esc(r.name) + '<span class="lwhen">' + esc(r.when) + '</span></span></span><span class="st">' + status + '</span></div>' +
      (upcoming ? "" : '<div class="bar"><i style="width:' + Math.min(100, Math.max(r.spent > 0 ? 2 : 0, r.pct * 100)) + '%;background:' + (ended ? "var(--muted)" : col) + '"></i></div>') +
      '<div class="bs num">' + sub + '</div></button>';
  }
  function renderBudgets() {
    const shownWithPot = r => { const x = r.key.startsWith("p:") && st.plans.find(p => p.id === r.key.slice(2)); return !!(x && r.status !== "ended" && fundingPot(x)); };
    const every = limitRows(), all = every.filter(r => !shownWithPot(r)), live = all.filter(r => r.status !== "ended").sort((a, z) => z.pct - a.pct), ended = all.filter(r => r.status === "ended");
    if (!all.length && every.length) { $("budgetList").innerHTML = '<div class="empty">' + esc(T("Your weekly money is shown with the money you set aside for it, above.")) + '</div>'; return; }
    if (!all.length) { $("budgetList").innerHTML = '<div class="empty">No limits yet. Set one for something like Transport, every month or just Monday to Friday, and every expense in it will count down automatically.</div>'; return; }
    let html = live.map(r => limitRowHtml(r)).join("") || '<div class="empty">No limits running right now.</div>';
    if (ended.length) {
      html += '<button type="button" class="donetoggle" id="endedToggle">' + (st.showEnded ? "Hide ended limits" : "Show ended limits (" + ended.length + ")") + '</button>';
      if (st.showEnded) html += ended.map(r => limitRowHtml(r)).join("");
    }
    $("budgetList").innerHTML = html;
  }
  const be = { cat: null, existing: false, mode: "month", planId: null, origCat: null, origMode: null, weekLen: 7 };
  function renderBudgetChips() {
    const b = st.settings.budgets || {};
    $("bChips").innerHTML = st.settings.expenseCats.map(c => '<button type="button" class="chip" data-c="' + esc(c) + '" aria-pressed="' + (c === be.cat) + '">' + catDot(c, "expense") + '' + esc(c) + (Number(b[c]) > 0 && c !== be.cat ? ' <span class="num" style="color:var(--muted);font-size:12px">' + esc(shortMoney(Number(b[c]))) + '</span>' : "") + '</button>').join("") +
      '<button type="button" class="chip add" data-new="1">+ New</button>';
  }
  function setLimitMode(m) {
    be.mode = m;
    document.querySelectorAll("#lKind button").forEach(b => b.classList.toggle("on", b.dataset.k === m));
    $("lWeek").classList.toggle("hidden", m !== "week");
    $("lDates").classList.toggle("hidden", m !== "dates");
    $("bAmtLbl").textContent = m === "month" ? "Amount per month" : m === "week" ? "Amount per week" : "Amount for these days";
    document.querySelectorAll("#lWeekDays .chip").forEach(c => c.setAttribute("aria-pressed", String(Number(c.dataset.w) === be.weekLen)));
    limitHint();
  }
  function limitHint() {
    const amt = parseFloat(String($("bAmt").value).replace(/[^0-9.]/g, ""));
    let days = 0;
    if (be.mode === "week") days = be.weekLen;
    else if (be.mode === "dates") { const a = $("lStart").value, z = $("lEnd").value; if (a && z && z >= a) days = dayDiff(a, z) + 1; }
    document.querySelectorAll("#lQuick .chip").forEach(c => c.setAttribute("aria-pressed", String(c.dataset.s === $("lStart").value && c.dataset.e === $("lEnd").value)));
    $("lHint").textContent = be.mode === "month" ? "Starts fresh on the 1st of every month." :
      days ? days + (days === 1 ? " day" : " days") + (amt > 0 ? " · about " + money(amt / days) + " a day" : "") + (be.mode === "week" ? weeksHint() : "") : "";
  }
  function weeksHint() {
    const n = parseInt($("lWeeks").value, 10);
    if (!(n > 0)) return " · " + T("set aside again every Monday until you stop it");
    const last = shiftDay(weekMonday(today()), 7 * (n - 1) + be.weekLen - 1);
    return " · " + (n === 1 ? T("this week only") : T("for") + " " + n + " " + T("weeks") + ", " + T("last day") + " " + new Date(last + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
  }
  // opts: null (new), { cat } (a monthly limit) or { plan } (a weekly or specific-days limit)
  function openBudget(opts) {
    const p = opts && opts.plan, cat = opts && (opts.cat || (p && p.category));
    be.cat = cat || null; be.existing = !!opts; be.planId = p ? p.id : null; be.origCat = cat || null;
    be.origMode = !opts ? null : p ? (p.repeat === "weekly" ? "week" : "dates") : "month";
    be.weekLen = p && p.repeat === "weekly" ? dayDiff(p.start_date, p.end_date) + 1 : 7;
    $("lWeeks").value = p && p.repeat === "weekly" && p.weeks > 0 ? String(Math.max(1, p.weeks - weekIdx(p, planWindow(p).s))) : "";
    $("bNewRow").classList.add("hidden"); $("bNewCat").value = "";
    $("budTitle").textContent = opts ? "Edit " + cat + " limit" : "New spending limit";
    $("bAmt").value = p ? String(p.amount) : cat ? String((st.settings.budgets || {})[cat]) : "";
    $("lStart").value = p && p.repeat !== "weekly" ? p.start_date : ""; $("lEnd").value = p && p.repeat !== "weekly" ? p.end_date : "";
    $("lQuick").innerHTML = quickRanges().map(r => '<button type="button" class="chip" data-s="' + r[1] + '" data-e="' + r[2] + '">' + esc(r[0]) + '</button>').join("");
    $("bErr").textContent = "";
    $("bDel").classList.toggle("hidden", !opts);
    renderBudgetChips();
    setLimitMode(be.origMode || "month");
    $("budOv").classList.add("open");
  }
  function closeBudget() { $("budOv").classList.remove("open"); }
  $("addBudget").addEventListener("click", () => openBudget(null));
  $("budgetList").addEventListener("click", e => {
    if (e.target.closest("#endedToggle")) { st.showEnded = !st.showEnded; renderBudgets(); return; }
    const b = e.target.closest("[data-l]"); if (!b) return;
    const k = b.dataset.l;
    if (k.startsWith("b:")) openBudget({ cat: k.slice(2) });
    else { const p = st.plans.find(x => x.id === k.slice(2)); if (p) openBudget({ plan: p }); }
  });
  $("lKind").addEventListener("click", e => { const b = e.target.closest("[data-k]"); if (b) setLimitMode(b.dataset.k); });
  $("lWeekDays").addEventListener("click", e => { const b = e.target.closest("[data-w]"); if (b) { be.weekLen = Number(b.dataset.w); setLimitMode("week"); } });
  $("lQuick").addEventListener("click", e => { const b = e.target.closest("[data-s]"); if (!b) return; $("lStart").value = b.dataset.s; $("lEnd").value = b.dataset.e; limitHint(); });
  ["lStart", "lEnd", "bAmt", "lWeeks"].forEach(id => $(id).addEventListener("input", limitHint));
  $("bCancel").addEventListener("click", closeBudget);
  $("budOv").addEventListener("click", e => { if (e.target === $("budOv")) closeBudget(); });
  $("bChips").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.new) { $("bNewRow").classList.remove("hidden"); $("bNewCat").focus(); return; }
    be.cat = b.dataset.c; $("bErr").textContent = "";
    const cur = Number((st.settings.budgets || {})[be.cat]);
    if (cur > 0 && !$("bAmt").value) $("bAmt").value = String(cur);
    renderBudgetChips(); $("bAmt").focus();
  });
  async function writeBudgets(next) {
    const prev = st.settings.budgets;
    st.settings.budgets = next;
    try { await saveSettings(); } catch (e) { st.settings.budgets = prev; throw e; }
  }
  $("budForm").addEventListener("submit", async e => {
    e.preventDefault();
    const amt = Math.round(parseFloat(String($("bAmt").value).replace(/[^0-9.]/g, "")) * 100) / 100;
    if (!be.cat) { $("bErr").textContent = "Choose a category, or tap + New to make one."; return; }
    let s0 = null, e0 = null;
    if (be.mode === "week") { s0 = weekMonday(today()); e0 = shiftDay(s0, be.weekLen - 1); }
    if (be.mode === "dates") {
      s0 = $("lStart").value; e0 = $("lEnd").value;
      if (!s0 || !e0) { $("bErr").textContent = "Pick the first and last day, or tap one of the quick options."; return; }
      if (e0 < s0) { $("bErr").textContent = "The last day can't be before the first day."; return; }
    }
    if (!(amt > 0)) { $("bErr").textContent = "Enter an amount above zero."; $("bAmt").focus(); return; }
    $("bSave").disabled = true;
    try {
      let budgets = { ...(st.settings.budgets || {}) }, budgetsChanged = false;
      if (be.origMode === "month" && (be.mode !== "month" || be.origCat !== be.cat)) { delete budgets[be.origCat]; budgetsChanged = true; }
      if (be.mode === "month") {
        budgets[be.cat] = amt; budgetsChanged = true;
        if (be.planId) { const { error } = await delRow("plans", be.planId); if (error) throw error; st.plans = st.plans.filter(x => x.id !== be.planId); }
      } else {
        const prev = be.planId ? st.plans.find(x => x.id === be.planId) : null;
        // Keep a weekly limit's first week when only the amount or the number of weeks changes.
        if (be.mode === "week" && prev && prev.repeat === "weekly" && dayDiff(prev.start_date, prev.end_date) + 1 === be.weekLen) { s0 = prev.start_date; e0 = prev.end_date; }
        const nW = parseInt($("lWeeks").value, 10);
        const row = { title: (be.cat + " limit").slice(0, 80), amount: amt, category: be.cat, due_date: null, start_date: s0, end_date: e0, repeat: be.mode === "week" ? "weekly" : "none" };
        if (be.mode === "week") row.weeks = nW > 0 ? weekIdx({ start_date: s0 }, weekMonday(today()) > s0 ? weekMonday(today()) : s0) + nW : null;
        const saved = prev ? { ...prev, ...row } : { ...row, id: uuid(), done: false, paid_tx_id: null, done_at: null, created_at: new Date().toISOString() };
        await putEnc("plans", saved);
        st.plans = prev ? st.plans.map(x => x.id === prev.id ? saved : x) : [...st.plans, saved];
      }
      if (budgetsChanged) await writeBudgets(budgets);
      closeBudget(); render();
      toast(be.cat + " limit: " + money(amt) + (be.mode === "month" ? " a month" : be.mode === "week" ? " a week" : " for " + rangeLabel(s0, e0)));
    } catch (err) { $("bErr").textContent = "Couldn't save. Try again."; }
    finally { $("bSave").disabled = false; }
  });
  $("bDel").addEventListener("click", async () => {
    try {
      if (be.planId) { const { error } = await delRow("plans", be.planId); if (error) throw error; st.plans = st.plans.filter(x => x.id !== be.planId); }
      else { const next = { ...(st.settings.budgets || {}) }; delete next[be.origCat]; await writeBudgets(next); }
      closeBudget(); render(); toast("Limit removed");
    } catch (e) { $("bErr").textContent = "Couldn't remove. Try again."; }
  });
  function updateBudgetHint() {
    const el = $("budgetHint");
    const bs = ed.type === "expense" && ed.category ? budgetState(ed.category, ($("fDate").value || today()).slice(0, 7)) : null;
    if (!bs) { el.classList.add("hidden"); return; }
    const orig = ed.id ? st.txs.find(t => t.id === ed.id) : null;
    const already = orig && orig.category === ed.category && orig.type === "expense" && orig.date.slice(0, 7) === ($("fDate").value || "").slice(0, 7) ? orig.amount : 0;
    const amt = parseFloat(String($("fAmt").value).replace(/[^0-9.]/g, "")) || 0;
    const after = bs.left + already - amt;
    el.innerHTML = esc(ed.category) + " budget: <b class=\"num\">" + esc(money(bs.left + already)) + "</b> left" + (amt > 0 ? (after >= 0 ? ", <b class=\"num\">" + esc(money(after)) + "</b> after this" : ', <b style="color:var(--expense)">this goes over by ' + esc(money(-after)) + "</b>") : "");
    el.classList.remove("hidden");
  }
  $("fAmt").addEventListener("input", updateBudgetHint);
  $("fDate").addEventListener("change", updateBudgetHint);


  /* ---------- shopping lists ---------- */
  function listStats(l) {
    const planned = l.items.reduce((a, i) => a + (i.price || 0), 0);
    const spent = l.items.filter(i => i.done).reduce((a, i) => a + (i.paid != null ? i.paid : (i.price || 0)), 0);
    const left = l.items.filter(i => !i.done).reduce((a, i) => a + (i.price || 0), 0);
    const bought = l.items.filter(i => i.done).length;
    return { planned, spent, left, bought, total: l.items.length };
  }
  // What this list still holds back from "Free to spend".
  function listLeft(l) {
    const s = listStats(l);
    if (!s.total || s.bought === s.total) return 0;
    return l.budget > 0 ? Math.max(0, l.budget - s.spent) : s.left;
  }
  function parseItems(text) {
    return String(text || "").split(/[\n,;]+/).map(x => x.trim()).filter(Boolean).map(part => {
      const m = part.match(/^(.*?)[\s:=-]*(?:rs\.?|mur|€|\$|£)?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:rs|mur)?\.?$/i);
      let name = part, price = null;
      if (m && m[1].trim()) { name = m[1].trim(); price = Number(m[2].replace(",", ".")); }
      return { id: uuid(), name: name.slice(0, 60), price: price > 0 ? Math.round(price * 100) / 100 : null, done: false, paid: null, txId: null };
    });
  }
  async function saveList(l) { await putEnc("lists", l); st.lists = st.lists.some(x => x.id === l.id) ? st.lists.map(x => x.id === l.id ? l : x) : [...st.lists, l]; }
  const PEN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/></svg>';
  const BIN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  async function killList(id) {
    const { error } = await delRow("lists", id);
    if (error) throw error;
    st.lists = st.lists.filter(x => x.id !== id);
  }
  function confirmTap(btn, msg) {
    if (btn.dataset.confirm === "1") { btn.dataset.confirm = ""; return true; }
    btn.dataset.confirm = "1"; btn.classList.add("arm"); toast(msg);
    setTimeout(() => { btn.dataset.confirm = ""; btn.classList.remove("arm"); }, 3000);
    return false;
  }
  function renderLists() {
    if (!st.lists.length) { $("listsWrap").innerHTML = '<div class="empty">Make a checklist of things to buy or do, like <i>rice, oil, soap</i>. Prices and a budget are optional. Tick items off as you go.</div>'; return; }
    $("listsWrap").innerHTML = st.lists.map(l => {
      const s = listStats(l), cap = l.budget > 0 ? l.budget : s.planned;
      const pct = cap > 0 ? Math.min(100, s.spent / cap * 100) : 0, over = l.budget > 0 && s.spent > l.budget;
      const col = over ? "var(--bad)" : pct >= 80 ? "var(--warn)" : "var(--good)";
      const head = '<div class="lsthead"><button type="button" class="lstname" data-ledit="' + esc(l.id) + '"><b>' + esc(l.name) + '</b><span class="sub">' + (l.category ? esc(l.category) + ' · ' : "") + (s.total ? s.bought + ' of ' + s.total + ' done' : 'No items yet') + '</span></button>' +
        (cap > 0 ? '<span class="lsttot num">' + esc(money(s.spent)) + '<small>' + (l.budget > 0 ? (over ? '<span class="bad">over by ' + esc(money(s.spent - l.budget)) + '</span>' : 'of ' + esc(money(l.budget)) + ' budget') : 'of ' + esc(money(s.planned)) + ' planned') + '</small></span>' : "") +
        '<span class="lacts"><button type="button" class="iconb" data-ledit="' + esc(l.id) + '" aria-label="Edit list ' + esc(l.name) + '">' + PEN + '</button><button type="button" class="iconb" data-lkill="' + esc(l.id) + '" aria-label="Delete list ' + esc(l.name) + '">' + BIN + '</button></span></div>';
      const warn = l.budget > 0 && s.planned > l.budget ? '<span class="sub bad">Your items add up to ' + esc(money(s.planned)) + ', more than this list\'s budget.</span>' : "";
      const items = [...l.items].sort((a, b) => (a.done === b.done ? 0 : a.done ? 1 : -1)).map(i =>
        '<div class="li' + (i.done ? " done" : "") + '"><button type="button" class="tick" data-itick="' + esc(l.id) + '|' + esc(i.id) + '" aria-label="' + (i.done ? "Untick " : "Tick ") + esc(i.name) + '" aria-pressed="' + i.done + '">✓</button>' +
        '<button type="button" class="lin" data-iedit="' + esc(l.id) + '|' + esc(i.id) + '">' + esc(i.name) + '</button>' +
        '<span class="lip num">' + (i.done && i.paid != null ? esc(money(i.paid)) : i.price ? esc(money(i.price)) : "") + '</span>' +
        '<span class="lacts"><button type="button" class="iconb" data-iedit="' + esc(l.id) + '|' + esc(i.id) + '" aria-label="Edit ' + esc(i.name) + '">' + PEN + '</button><button type="button" class="iconb" data-ikill="' + esc(l.id) + '|' + esc(i.id) + '" aria-label="Delete ' + esc(i.name) + '">' + BIN + '</button></span></div>').join("");
      return '<div class="lst">' + head + (cap > 0 ? '<div class="bar"><i style="width:' + Math.max(s.spent > 0 ? 2 : 0, pct) + '%;background:' + col + '"></i></div>' : "") + warn +
        '<div>' + items + '</div>' +
        '<form class="liadd" data-ladd="' + esc(l.id) + '"><input class="search" placeholder="Add an item" aria-label="Add items to ' + esc(l.name) + '"><button type="submit" class="btn">Add</button></form>' +
        (s.total && s.bought === s.total ? '<button type="button" class="lstmore" data-ldone="' + esc(l.id) + '">All done. Remove this list</button>' : "") + '</div>';
    }).join("");
  }
  async function deleteTx(id) {
    const t = st.txs.find(x => x.id === id);
    await delRow("transactions", id);
    if (t && t.receipt_path) rmReceipt(t.receipt_path);
    st.txs = st.txs.filter(x => x.id !== id);
  }
  async function tickItem(l, i) {
    const before = JSON.parse(JSON.stringify(l));
    try {
      if (!i.done) {
        i.done = true; i.paid = i.price;
        if (l.log && i.price > 0) {
          const t = { id: uuid(), type: "expense", amount: i.price, category: l.category || "Other", note: (i.name + " · " + l.name).slice(0, 120), date: today(), receipt_path: null, created_at: new Date().toISOString() };
          await putEnc("transactions", t); st.txs = [t, ...st.txs]; i.txId = t.id;
        }
        await saveList(l); render();
        toast(i.txId ? "Bought · " + money(i.price) + " added to " + (l.category || "Other") + ". Tap ✎ to change the price." : "Ticked · " + i.name);
      } else {
        if (i.txId) await deleteTx(i.txId);
        i.done = false; i.paid = null; i.txId = null;
        await saveList(l); render(); toast("Unticked · " + i.name);
      }
    } catch (_) {
      st.lists = st.lists.map(x => x.id === before.id ? before : x); render();
      toast("Couldn't update. Check your connection.");
    }
  }
  $("listsWrap").addEventListener("click", async e => {
    const t = e.target.closest("[data-itick]");
    if (t) { const [lid, iid] = t.dataset.itick.split("|"); const l = st.lists.find(x => x.id === lid); const i = l && l.items.find(x => x.id === iid); if (i) tickItem(l, i); return; }
    const ik = e.target.closest("[data-ikill]");
    if (ik) {
      if (!confirmTap(ik, "Tap the bin again to delete this item")) return;
      const [lid, iid] = ik.dataset.ikill.split("|"); const l = st.lists.find(x => x.id === lid); const i = l && l.items.find(x => x.id === iid); if (!i) return;
      try { await saveList({ ...l, items: l.items.filter(x => x.id !== iid) }); render(); toast("Deleted " + i.name + (i.txId ? ". Its expense stays in your journal." : "")); } catch (_) { toast("Couldn't delete. Check your connection."); }
      return;
    }
    const lk = e.target.closest("[data-lkill]");
    if (lk) {
      if (!confirmTap(lk, "Tap the bin again to delete the whole list")) return;
      try { await killList(lk.dataset.lkill); render(); toast("List deleted"); } catch (_) { toast("Couldn't delete. Try again."); }
      return;
    }
    const ie = e.target.closest("[data-iedit]");
    if (ie) { const [lid, iid] = ie.dataset.iedit.split("|"); openItem(lid, iid); return; }
    const le = e.target.closest("[data-ledit]"); if (le) { openList(st.lists.find(x => x.id === le.dataset.ledit)); return; }
    const ld = e.target.closest("[data-ldone]");
    if (ld) { const l = st.lists.find(x => x.id === ld.dataset.ldone); if (!l) return; const { error } = await delRow("lists", l.id); if (error) return toast("Couldn't remove. Try again."); st.lists = st.lists.filter(x => x.id !== l.id); render(); toast("List removed. Its expenses stay in your journal."); }
  });
  $("listsWrap").addEventListener("submit", async e => {
    const f = e.target.closest("[data-ladd]"); if (!f) return;
    e.preventDefault();
    const inp = f.querySelector("input"), add = parseItems(inp.value); if (!add.length) return inp.focus();
    const l = st.lists.find(x => x.id === f.dataset.ladd); if (!l) return;
    const next = { ...l, items: [...l.items, ...add] };
    try { await saveList(next); render(); toast(add.length === 1 ? "Added " + add[0].name : "Added " + add.length + " items"); const again = document.querySelector('[data-ladd="' + l.id + '"] input'); if (again) again.focus(); }
    catch (_) { toast("Couldn't add. Check your connection."); }
  });

  const le = { id: null, category: null };
  function renderListChips() {
    const list = st.settings.expenseCats, all = le.category && !list.includes(le.category) ? [...list, le.category] : list;
    $("lChips").innerHTML = all.map(c => '<button type="button" class="chip" data-c="' + esc(c) + '" aria-pressed="' + (c === le.category) + '">' + catDot(c, "expense") + '' + esc(c) + '</button>').join("") + '<button type="button" class="chip add" data-new="1">+ New</button>';
  }
  function listHint() {
    const items = parseItems($("lItems").value), tot = items.reduce((a, i) => a + (i.price || 0), 0);
    const bud = parseFloat(String($("lBudget").value).replace(/[^0-9.]/g, "")) || 0;
    $("lHint").textContent = items.length ? items.length + (items.length === 1 ? " item" : " items") + (tot > 0 ? " · " + money(tot) : "") + (bud > 0 ? (tot > bud ? " · " + money(tot - bud) + " over budget" : " · " + money(bud - tot) + " spare") : "") : "";
  }
  function openList(l) {
    le.id = l ? l.id : null; le.category = l ? (l.category || null) : null;
    $("lstTitle").textContent = l ? "Edit list" : "New shopping list";
    $("lName").value = l ? l.name : ""; $("lBudget").value = l && l.budget ? String(l.budget) : ""; $("lItems").value = "";
    $("lItemsField").querySelector("label").textContent = l ? "Add more items (optional)" : "Items";
    $("lLog").checked = l ? l.log !== false : true;
    $("lErr").textContent = ""; $("lHint").textContent = ""; $("lDel").classList.toggle("hidden", !l);
    $("lNewRow").classList.add("hidden"); $("lNewCat").value = "";
    renderListChips(); $("lstOv").classList.add("open");
    if (!l) setTimeout(() => $("lName").focus(), 50);
  }
  function closeList() { $("lstOv").classList.remove("open"); }
  $("addList").addEventListener("click", () => openList(null));
  $("lCancel").addEventListener("click", closeList);
  $("lstOv").addEventListener("click", e => { if (e.target === $("lstOv")) closeList(); });
  $("lChips").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.new) { $("lNewRow").classList.remove("hidden"); $("lNewCat").focus(); return; }
    le.category = le.category === b.dataset.c ? null : b.dataset.c; $("lErr").textContent = ""; renderListChips();
  });
  wireNewCat("l", name => { le.category = name; $("lErr").textContent = ""; renderListChips(); });
  $("lItems").addEventListener("input", listHint); $("lBudget").addEventListener("input", listHint);
  $("lstForm").addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("lName").value.trim().slice(0, 60) || "Shopping list";
    const bud = parseFloat(String($("lBudget").value).replace(/[^0-9.]/g, "")) || 0;
    const prev = le.id ? st.lists.find(x => x.id === le.id) : null;
    const add = parseItems($("lItems").value);
    const l = { ...(prev || { id: uuid(), items: [], created_at: new Date().toISOString() }), name, budget: bud > 0 ? Math.round(bud * 100) / 100 : null, category: le.category, log: $("lLog").checked };
    l.items = [...(prev ? prev.items : []), ...add];
    $("lSave").disabled = true;
    try { await saveList(l); closeList(); render(); toast(prev ? "List updated" : "List saved" + (l.items.length ? " · " + l.items.length + (l.items.length === 1 ? " item" : " items") : ". Add items below it.")); }
    catch (_) { $("lErr").textContent = "Couldn't save. Check your connection."; }
    finally { $("lSave").disabled = false; }
  });
  $("lDel").addEventListener("click", async () => {
    if ($("lDel").dataset.confirm !== "1") { $("lDel").dataset.confirm = "1"; $("lDel").textContent = "Tap again to delete"; setTimeout(() => { $("lDel").dataset.confirm = ""; $("lDel").textContent = "Delete list"; }, 3000); return; }
    $("lDel").dataset.confirm = ""; $("lDel").textContent = "Delete list";
    const { error } = await delRow("lists", le.id);
    if (error) { $("lErr").textContent = "Couldn't delete. Try again."; return; }
    st.lists = st.lists.filter(x => x.id !== le.id); closeList(); render(); toast("List deleted. Expenses you ticked stay in your journal.");
  });

  const ie = { lid: null, iid: null };
  function openItem(lid, iid) {
    const l = st.lists.find(x => x.id === lid), i = l && l.items.find(x => x.id === iid); if (!i) return;
    ie.lid = lid; ie.iid = iid;
    $("iName").value = i.name; $("iPrice").value = i.price != null ? String(i.price) : ""; $("iPaid").value = i.paid != null ? String(i.paid) : "";
    $("iPaidField").classList.toggle("hidden", !i.done); $("iErr").textContent = "";
    $("itmOv").classList.add("open");
  }
  function closeItem() { $("itmOv").classList.remove("open"); }
  $("iCancel").addEventListener("click", closeItem);
  $("itmOv").addEventListener("click", e => { if (e.target === $("itmOv")) closeItem(); });
  $("itmForm").addEventListener("submit", async e => {
    e.preventDefault();
    const l = st.lists.find(x => x.id === ie.lid), i = l && l.items.find(x => x.id === ie.iid); if (!i) return closeItem();
    const name = $("iName").value.trim().slice(0, 60);
    if (!name) { $("iErr").textContent = "Give the item a name."; return; }
    const price = parseFloat(String($("iPrice").value).replace(/[^0-9.]/g, "")), paid = parseFloat(String($("iPaid").value).replace(/[^0-9.]/g, ""));
    const ni = { ...i, name, price: price > 0 ? Math.round(price * 100) / 100 : null };
    if (i.done) ni.paid = paid > 0 ? Math.round(paid * 100) / 100 : ni.price;
    $("iSave").disabled = true;
    try {
      if (i.done && i.txId) {
        const t = st.txs.find(x => x.id === i.txId);
        if (t) { const nt = { ...t, amount: ni.paid || t.amount, note: (name + " · " + l.name).slice(0, 120) }; await putEnc("transactions", nt); st.txs = st.txs.map(x => x.id === nt.id ? nt : x); }
      }
      await saveList({ ...l, items: l.items.map(x => x.id === i.id ? ni : x) });
      closeItem(); render(); toast("Item updated");
    } catch (_) { $("iErr").textContent = "Couldn't save. Check your connection."; }
    finally { $("iSave").disabled = false; }
  });
  $("iDel").addEventListener("click", async () => {
    const l = st.lists.find(x => x.id === ie.lid), i = l && l.items.find(x => x.id === ie.iid); if (!i) return closeItem();
    try { await saveList({ ...l, items: l.items.filter(x => x.id !== i.id) }); closeItem(); render(); toast("Removed " + i.name + (i.txId ? ". Its expense stays in your journal." : "")); }
    catch (_) { $("iErr").textContent = "Couldn't remove. Try again."; }
  });

  /* ---------- plans ---------- */
  function dayDiff(a, b) { return Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5); }
  function isPeriod(x) { return !!(x.start_date && x.end_date); }
  function planWindow(x, ref) {
    ref = ref || today();
    let s = x.start_date, e = x.end_date;
    if (x.repeat === "weekly") {
      const len = dayDiff(s, e), d = dayDiff(s, ref);
      if (d > 0) {
        let ss = shiftDay(s, 7 * Math.floor(d / 7));
        if (dayDiff(ss, ref) > len) ss = shiftDay(ss, 7);
        s = ss; e = shiftDay(ss, len);
      }
      // A set number of weeks: after the last one it stays ended.
      if (x.weeks > 0 && weekIdx(x, s) >= x.weeks) { s = shiftDay(x.start_date, 7 * (x.weeks - 1)); e = shiftDay(s, len); }
    }
    return { s, e, status: ref < s ? "upcoming" : ref > e ? "ended" : "active" };
  }
  function weekIdx(x, s) { return Math.round(dayDiff(x.start_date, s) / 7); }
  // "3 more weeks", for a weekly plan.
  function weeksLeftText(x) {
    const w = planWindow(x), i = weekIdx(x, w.s);
    if (x.weeks > 0) { const n = x.weeks - i - 1; return w.status === "ended" ? T("Finished") : n > 0 ? n + " " + T(n === 1 ? "more week" : "more weeks") : T("last week"); }
    let n = 0; while (shiftDay(w.s, 7 * (n + 1)).slice(0, 7) === today().slice(0, 7)) n++;
    return T("until you stop it") + (n ? " · " + n + " " + T(n === 1 ? "more week this month" : "more weeks this month") : "");
  }
  // Which set-aside money an expense was taken from: t.from is a plan id, "" = free money.
  // Older entries have no t.from: they count toward a time-period plan of the same category.
  function fromPlan(t, x) { return t.type !== "income" && (t.from === x.id || (t.from == null && isPeriod(x) && t.category === x.category)); }
  function planSpent(x, w) { return st.txs.filter(t => fromPlan(t, x) && t.date >= w.s && t.date <= w.e).reduce((a, t) => a + t.amount, 0); }
  function potSpent(x) { return st.txs.filter(t => t.type !== "income" && t.from === x.id).reduce((a, t) => a + t.amount, 0); }
  // Weekly money can come out of money set aside for the same category: every week that starts takes its amount from the pot.
  const potDate = x => (x.created_at || "").slice(0, 10) || x.start_date || today();
  function fundedLimits(pot) { return isPeriod(pot) || pot.done ? [] : st.plans.filter(l => isPeriod(l) && l.repeat === "weekly" && l.category === pot.category); }
  function fundingPot(l) { return isPeriod(l) && l.repeat === "weekly" ? sortPlans(st.plans.filter(p => !isPeriod(p) && !p.done && p.category === l.category))[0] || null : null; }
  function weeksDrawn(pot, l) {
    const t = today(), from = potDate(pot); let n = 0;
    for (let k = 0; k < 600; k++) {
      if (l.weeks > 0 && k >= l.weeks) break;
      const ws = shiftDay(l.start_date, 7 * k); if (ws > t) break;
      // A week that had already started before the money was set aside was paid from free money.
      if (ws >= from) n++;
    }
    return n;
  }
  function potDrawn(pot) { return fundedLimits(pot).filter(l => { const f = fundingPot(l); return f && f.id === pot.id; }).reduce((a, l) => a + l.amount * weeksDrawn(pot, l), 0); }
  function potUsed(x) { return potSpent(x) + potDrawn(x); }
  function potName(x) {
    if (!isPeriod(x)) return x.title;
    const custom = x.title && x.title !== x.category + " limit" && !/ · /.test(x.title);
    return custom ? x.title : x.repeat === "weekly" ? x.category + " · " + T("this week") : x.category;
  }
  function planLeft(x) {
    if (!isPeriod(x)) return x.done ? 0 : Math.max(0, x.amount - potUsed(x));
    const w = planWindow(x);
    return w.status === "ended" ? 0 : Math.max(0, x.amount - planSpent(x, w));
  }
  function plannedTotal() { return openPlans().reduce((a, x) => a + planLeft(x), 0) + st.lists.reduce((a, l) => a + listLeft(l), 0) + goalPutThisMonth(); }
  function rangeLabel(a, b) {
    const da = new Date(a + "T12:00:00"), db = new Date(b + "T12:00:00");
    const f = d => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" });
    return a === b ? da.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : f(da) + " – " + f(db) + " " + db.toLocaleDateString("en-GB", { month: "short" });
  }
  function openPlans() { return st.plans.filter(x => !x.done && !(isPeriod(x) && planWindow(x).status === "ended")); }
  function finishedPlans() { return st.plans.filter(x => x.done || (isPeriod(x) && planWindow(x).status === "ended")); }
  function planKey(x) { return isPeriod(x) ? planWindow(x).s : (x.due_date || "9999"); }
  function sortPlans(list) { return list.sort((a, b) => planKey(a).localeCompare(planKey(b)) || (a.created_at || "").localeCompare(b.created_at || "")); }
  function dueText(x) {
    if (!x.due_date) return "";
    const d = new Date(x.due_date + "T12:00:00"), t = today();
    const label = d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    if (!x.done && x.due_date < t) return ' · <span class="late">was due ' + esc(label) + '</span>';
    return x.due_date === t ? " · due today" : " · by " + esc(label);
  }
  function planRow(x, withTick) {
    if (isPeriod(x)) return periodRow(x);
    // Money spent from it bit by bit shows what's left, with a bar.
    const used = potUsed(x), part = !x.done && used > 0, feeds = fundedLimits(x).filter(l => planWindow(l).status !== "ended");
    const left = Math.max(0, x.amount - used), pct = x.amount > 0 ? Math.min(100, used / x.amount * 100) : 0;
    if (!x.done && feeds.length) return fundedRow(x, feeds[0], withTick);
    return '<div class="plan' + (x.done ? " done" : "") + '">' +
      (withTick ? '<button type="button" class="tick" data-tick="' + esc(x.id) + '" aria-label="' + (x.done ? "Mark not paid: " : "Mark paid: ") + esc(x.title) + '">✓</button>' : catDot(x.category, "expense")) +
      '<button type="button" class="body" data-plan="' + esc(x.id) + '"><div class="t1">' + esc(x.title) + '</div><div class="t2">' + esc(x.category) + (x.done ? " · " + (used > 0 && used < x.amount - 0.005 ? T("finished") : T("paid")) : feeds.length ? " · " + esc(money(feeds[0].amount)) + " " + esc(T("goes to this week's money every Monday")) : dueText(x)) + '</div></button>' +
      '<span class="amt num">' + (part ? '<span style="color:var(--good)">' + esc(money(left)) + '</span> ' + esc(T("left")) : esc(money(x.amount))) + '</span>' + '<button type="button" class="iconb" data-pkill="' + esc(x.id) + '" aria-label="Delete plan ' + esc(x.title) + '">' + BIN + '</button>' +
      (part ? '<div class="pextra"><div class="bar"><i style="width:' + Math.max(2, pct) + '%;background:var(--good)"></i></div><span class="sub">' + esc(money(used)) + " " + esc(T("of")) + " " + esc(money(x.amount)) + " " + esc(T("used")) + '</span></div>' : "") + '</div>';
  }
  // Set-aside money that pays a weekly limit: one card for both (this week, and what's still set aside).
  function fundedRow(pot, l, withTick) {
    const w = planWindow(l), up = w.status === "upcoming", spent = up ? 0 : planSpent(l, w), wl = l.amount - spent;
    const pct = Math.min(100, l.amount > 0 ? spent / l.amount * 100 : 0);
    const col = wl < 0 ? "var(--bad)" : pct >= 80 ? "var(--warn)" : "var(--good)";
    const still = planLeft(pot), weeks = l.amount > 0 ? Math.floor(still / l.amount + 0.001) : 0;
    const daysLeft = up ? 0 : dayDiff(today(), w.e) + 1;
    const status = up ? '<span class="num">' + esc(money(l.amount)) + '</span><span class="amtsub">' + esc(T("a week")) + '</span>' :
      wl >= 0 ? '<span class="num" style="color:' + col + '">' + esc(money(wl)) + '</span><span class="amtsub">' + esc(T("left this week")) + '</span>' : '<span class="num" style="color:var(--bad)">' + esc(T("Over by")) + " " + esc(money(-wl)) + '</span><span class="amtsub">' + esc(T("this week")) + '</span>';
    const line1 = up ? T("Starts") + " " + new Date(w.s + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" }) :
      money(spent) + " " + T("of") + " " + money(l.amount) + " " + T("used this week") + (wl > 0 && daysLeft > 1 ? " · " + T("about") + " " + money(wl / daysLeft) + "/" + T("day") : "");
    const line2 = money(still) + " " + T("still set aside") + (weeks > 0 ? " · " + T("covers") + " " + weeks + " " + (weeks === 1 ? T("more week") : T("more weeks")) : "") + " · " + money(l.amount) + " " + T("moves in every Monday");
    return '<div class="plan funded">' +
      (withTick ? '<button type="button" class="tick" data-tick="' + esc(pot.id) + '" aria-label="' + "Mark paid: " + esc(pot.title) + '">✓</button>' : catDot(pot.category, "expense")) +
      '<button type="button" class="body" data-plan="' + esc(pot.id) + '"><div class="t1">' + esc(pot.title) + '</div><div class="t2">' + esc(pot.category) + ' · ' + esc(rangeLabel(w.s, w.e)) + '<span class="rep">' + esc(T("every week")) + '</span></div></button>' +
      '<span class="amt">' + status + '</span>' + '<button type="button" class="iconb" data-pkill="' + esc(pot.id) + '" aria-label="Delete plan ' + esc(pot.title) + '">' + BIN + '</button>' +
      '<div class="pextra">' + (up ? "" : '<div class="bar"><i style="width:' + Math.max(spent > 0 ? 2 : 0, pct) + '%;background:' + col + '"></i></div>') +
      '<span class="sub">' + esc(line1) + '</span><span class="sub still">' + esc(line2) + '</span>' +
      '<button type="button" class="linkbtn" data-wk="' + esc(l.id) + '">' + esc(T("Change weekly amount")) + '</button></div></div>';
  }
  function periodRow(x) {
    const w = planWindow(x), spent = planSpent(x, w), left = x.amount - spent, ended = w.status === "ended";
    const pct = Math.min(100, x.amount > 0 ? spent / x.amount * 100 : 0);
    const col = left < 0 ? "var(--bad)" : pct >= 80 ? "var(--warn)" : "var(--good)";
    let line;
    if (w.status === "upcoming") line = "Starts " + new Date(w.s + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
    else if (ended) line = left >= 0 ? "Finished · spent " + money(spent) + ", stayed within the plan" : "Finished · went over by " + money(-left);
    else {
      const daysLeft = dayDiff(today(), w.e) + 1;
      line = money(spent) + " of " + money(x.amount) + " used" + (left > 0 && daysLeft > 0 ? " · about " + money(left / daysLeft) + "/day for " + daysLeft + (daysLeft === 1 ? " day" : " days") : "");
    }
    const status = w.status === "upcoming" || ended ? '<span class="num">' + esc(money(x.amount)) + '</span>' : left >= 0 ? '<span class="num" style="color:' + (ended ? "var(--muted)" : col) + '">' + esc(money(left)) + ' left</span>' : '<span class="num" style="color:var(--bad)">Over ' + esc(money(-left)) + '</span>';
    return '<div class="plan' + (ended ? " done" : "") + '">' +
      '<span class="tick period" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg></span>' +
      '<button type="button" class="body" data-plan="' + esc(x.id) + '"><div class="t1">' + esc(x.title) + '</div><div class="t2">' + esc(x.category) + ' · ' + esc(rangeLabel(w.s, w.e)) + (x.repeat === "weekly" ? '<span class="rep">every week</span>' : "") + '</div></button>' +
      '<span class="amt">' + status + '</span>' + '<button type="button" class="iconb" data-pkill="' + esc(x.id) + '" aria-label="Delete plan ' + esc(x.title) + '">' + BIN + '</button>' +
      '<div class="pextra">' + (w.status === "upcoming" ? "" : '<div class="bar"><i style="width:' + Math.max(spent > 0 ? 2 : 0, pct) + '%;background:' + (ended ? "var(--muted)" : col) + '"></i></div>') + '<span class="sub">' + esc(line) + '</span></div></div>';
  }
  // Plans page: sections in use first (most-used kinds first), empty ones fold into one "Add more" row, key numbers on top.
  const PLAN_SECTIONS = [
    { id: "plansCard", used: () => st.plans.some(x => !isPeriod(x)), add: "addPlan", label: "Set aside" },
    { id: "budgetCard", used: () => Object.keys(st.settings.budgets || {}).length > 0 || st.plans.some(isPeriod), add: "addBudget", label: "Spending limit" },
    { id: "goalCard", used: () => st.goals.length > 0, add: "addGoal", label: "Savings goal" },
    { id: "debtCard", used: () => st.debts.length > 0, add: "addDebt", label: "Lent or borrowed" },
    { id: "repCard", used: () => reps().length > 0, add: null },
    { id: "listsCard", used: () => st.lists.length > 0, add: "addList", label: "Checklist" },
  ];
  function arrangePlans() {
    const view = $("view-plans"), more = $("plansMore");
    const used = PLAN_SECTIONS.filter(x => x.used()), empty = PLAN_SECTIONS.filter(x => !x.used());
    for (const x of used) { $(x.id).classList.remove("hidden"); view.insertBefore($(x.id), more); }
    for (const x of empty) { $(x.id).classList.add("hidden"); view.insertBefore($(x.id), more); }
    const btns = empty.filter(x => x.add);
    more.classList.toggle("hidden", !btns.length);
    $("plansMoreBtns").innerHTML = btns.map(x => '<button type="button" class="chip add" data-more="' + x.add + '">+ ' + esc(T(x.label)) + '</button>').join("");
    // the numbers you check most
    const bits = [];
    const aside = openPlans().filter(x => !isPeriod(x)).reduce((a, x) => a + planLeft(x), 0);
    if (aside > 0) bits.push('<b class="num">' + esc(money(aside)) + '</b> ' + esc(T("set aside")));
    for (const x of openPlans().filter(isPeriod)) {
      const w = planWindow(x); if (w.status !== "active") continue;
      const left = x.amount - planSpent(x, w);
      bits.push(esc(x.category) + ': <b class="num" style="color:' + (left < 0 ? "var(--expense)" : "var(--income)") + '">' + esc(money(Math.abs(left))) + '</b> ' + esc(T(left < 0 ? "over" : x.repeat === "weekly" ? "left this week" : "left")));
    }
    for (const g of st.goals) { const i = goalInfo(g); if (i.left > 0) bits.push(esc((g.emoji ? g.emoji + " " : "") + g.name) + ': <b class="num">' + Math.round(i.pct * 100) + '%</b> ' + esc(T("saved"))); }
    $("plansTop").innerHTML = bits.length ? bits.slice(0, 5).map(b => '<span class="ptbit">' + b + '</span>').join("") : "";
    $("plansTop").classList.toggle("hidden", !bits.length);
  }
  $("plansMoreBtns").addEventListener("click", e => { const b = e.target.closest("[data-more]"); if (b) $(b.dataset.more).click(); });
  function renderPlans(net) {
    const open = sortPlans(openPlans().filter(x => !isPeriod(x))), done = finishedPlans().filter(x => !isPeriod(x)).sort((a, b) => (b.done_at || b.end_date || "").localeCompare(a.done_at || a.end_date || "")).slice(0, 10);
    const planned = open.reduce((a, x) => a + planLeft(x), 0);
    if (!open.length && !done.length) {
      $("planSum").innerHTML = "";
      $("planList").innerHTML = '<div class="empty">Nothing set aside yet. Add what your next money is for, like rent or a gift, so it doesn\'t get spent on something else.</div>';
      return;
    }
    const free = net - plannedTotal();
    $("planSum").innerHTML = open.length ? '<div class="plansum"><span>' + open.length + (open.length === 1 ? " item" : " items") + ' · <b class="num">' + esc(money(planned)) + '</b> set aside</span>' +
      '<span class="free">Left over this month after money set aside, limits and lists: <b class="num" style="color:' + (free < 0 ? "var(--expense)" : "var(--income)") + '">' + (free < 0 ? "−" : "") + esc(money(Math.abs(free))) + '</b></span></div>' :
      '<div class="plansum"><span>Everything set aside has been paid.</span></div>';
    let html = open.map(x => planRow(x, true)).join("");
    if (done.length) {
      html += '<button type="button" class="donetoggle" id="doneToggle">' + (st.showDone ? "Hide paid" : "Show paid (" + done.length + ")") + '</button>';
      if (st.showDone) html += done.map(x => planRow(x, true)).join("");
    }
    $("planList").innerHTML = html;
  }
  async function setPlanDone(id, done, txId) {
    const patch = { done, paid_tx_id: done ? (txId || null) : null, done_at: done ? new Date().toISOString() : null };
    const cur = st.plans.find(x => x.id === id); if (!cur) return;
    const next = { ...cur, ...patch };
    await putEnc("plans", next);
    st.plans = st.plans.map(x => x.id === id ? next : x);
  }
  $("planList").addEventListener("click", async e => {
    if (e.target.closest("#doneToggle")) { st.showDone = !st.showDone; render(); return; }
    const kill = e.target.closest("[data-pkill]");
    if (kill) {
      if (!confirmTap(kill, "Tap the bin again to delete this plan")) return;
      const { error } = await delRow("plans", kill.dataset.pkill);
      if (error) return toast("Couldn't delete. Check your connection.");
      st.plans = st.plans.filter(x => x.id !== kill.dataset.pkill); render(); toast("Plan deleted");
      return;
    }
    const tick = e.target.closest("[data-tick]");
    if (tick) {
      const x = st.plans.find(p => p.id === tick.dataset.tick); if (!x) return;
      if (!x.done) {
        // Paying a plan = logging the expense, so the money isn't counted as free again.
        openEntry({ type: "expense", category: x.category, from: x.id, fromTouched: true });
        $("fAmt").value = planLeft(x).toFixed(2); $("fNote").value = x.title; renderPlanPick();
        return;
      }
      const tx = x.paid_tx_id && st.txs.find(t => t.id === x.paid_tx_id);
      if (tx && !confirmTap(tick, "Tap again to undo. This also removes its " + money(tx.amount) + " expense")) return;
      try {
        if (tx) await deleteTx(tx.id);
        await setPlanDone(x.id, false); render(); toast(tx ? "Moved back to plans · expense removed" : "Moved back to plans");
      } catch (err) { toast("Couldn't update. Check your connection."); }
      return;
    }
    const wk = e.target.closest("[data-wk]");
    if (wk) { const l = st.plans.find(p => p.id === wk.dataset.wk); if (l) openBudget({ plan: l }); return; }
    const b = e.target.closest("[data-plan]");
    if (b) { const x = st.plans.find(p => p.id === b.dataset.plan); if (x) openPlan(x); }
  });

  const pe = { id: null, category: null, kind: "once" };
  function weekMonday(d) { const x = new Date(d + "T12:00:00"); const wd = (x.getDay() + 6) % 7; return shiftDay(d, -wd); }
  function quickRanges() {
    const mon = weekMonday(today()), nextMon = shiftDay(mon, 7);
    return [
      ["Mon–Fri this week", mon, shiftDay(mon, 4)],
      ["Mon–Fri next week", nextMon, shiftDay(nextMon, 4)],
      ["This whole week", mon, shiftDay(mon, 6)],
      ["This weekend", shiftDay(mon, 5), shiftDay(mon, 6)]
    ];
  }
  function setPlanKind(k) {
    pe.kind = k;
    document.querySelectorAll("#pKind button").forEach(b => b.classList.toggle("on", b.dataset.k === k));
    $("pOnce").classList.toggle("hidden", k !== "once");
    $("pPeriod").classList.toggle("hidden", k !== "period");
    planHint();
  }
  function planHint() {
    const s = $("pStart").value, e = $("pEnd").value, amt = parseFloat(String($("pAmt").value).replace(/[^0-9.]/g, ""));
    document.querySelectorAll("#pQuick .chip").forEach(c => c.setAttribute("aria-pressed", String(c.dataset.s === s && c.dataset.e === e)));
    if (!s || !e || e < s) { $("pHint").textContent = ""; return; }
    const days = dayDiff(s, e) + 1;
    $("pHint").textContent = days + (days === 1 ? " day" : " days") + (amt > 0 ? " · about " + money(amt / days) + " a day" : "") + ($("pRepeat").checked ? " · starts again every week" : "");
  }
  $("pKind").addEventListener("click", e => { const b = e.target.closest("[data-k]"); if (b) setPlanKind(b.dataset.k); });
  $("pQuick").addEventListener("click", e => { const b = e.target.closest("[data-s]"); if (!b) return; $("pStart").value = b.dataset.s; $("pEnd").value = b.dataset.e; planHint(); });
  ["pStart", "pEnd", "pAmt"].forEach(id => $(id).addEventListener("input", planHint));
  $("pRepeat").addEventListener("change", planHint);
  function renderPlanChips() {
    const list = st.settings.expenseCats;
    const all = pe.category && !list.includes(pe.category) ? [...list, pe.category] : list;
    $("pChips").innerHTML = all.map(c => '<button type="button" class="chip" data-c="' + esc(c) + '" aria-pressed="' + (c === pe.category) + '">' + catDot(c, "expense") + '' + esc(c) + '</button>').join("") +
      '<button type="button" class="chip add" data-new="1">+ New</button>';
  }
  // Add a spending category from any sheet; returns its saved name.
  async function addExpenseCat(raw) {
    const name = String(raw || "").trim().replace(/\s+/g, " ").slice(0, 40);
    if (!name) return null;
    const found = st.settings.expenseCats.find(c => c.toLowerCase() === name.toLowerCase());
    if (found) return found;
    st.settings.expenseCats = [...st.settings.expenseCats, name];
    try { await saveSettings(); } catch (_) { toast("Couldn't save the new category. Check your connection."); }
    return name;
  }
  function wireNewCat(p, onPick) {
    const go = async () => {
      const name = await addExpenseCat($(p + "NewCat").value);
      if (!name) { $(p + "NewCat").focus(); return; }
      $(p + "NewCat").value = ""; $(p + "NewRow").classList.add("hidden");
      onPick(name); toast("Category added · " + name);
    };
    $(p + "NewAdd").addEventListener("click", go);
    $(p + "NewCat").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(); } });
  }
  wireNewCat("p", name => { pe.category = name; $("pErr").textContent = ""; renderPlanChips(); });
  wireNewCat("b", name => { be.cat = name; $("bErr").textContent = ""; renderBudgetChips(); $("bAmt").focus(); });
  function openPlan(x) {
    pe.id = x ? x.id : null; pe.category = x ? x.category : null;
    $("pNewRow").classList.add("hidden"); $("pNewCat").value = "";
    $("planTitle").textContent = x ? "Edit" : "Set money aside";
    $("pTitle").value = x ? x.title : ""; $("pAmt").value = x ? String(x.amount) : ""; $("pDue").value = x && x.due_date ? x.due_date : "";
    $("pStart").value = x && x.start_date ? x.start_date : ""; $("pEnd").value = x && x.end_date ? x.end_date : ""; $("pRepeat").checked = !!(x && x.repeat === "weekly");
    $("pQuick").innerHTML = quickRanges().map(r => '<button type="button" class="chip" data-s="' + r[1] + '" data-e="' + r[2] + '">' + esc(r[0]) + '</button>').join("");
    setPlanKind("once");
    $("pErr").textContent = "";
    $("pDel").classList.toggle("hidden", !x);
    $("pUndo").classList.toggle("hidden", !(x && x.done && !isPeriod(x)));
    renderPot(x);
    renderPlanChips();
    $("planOv").classList.add("open");
    if (!x) setTimeout(() => $("pTitle").focus(), 50);
  }
  function closePlan() { $("planOv").classList.remove("open"); }
  // Money left in a one-payment plan: top it up, or give the rest back to Free to spend.
  function renderPot(x) {
    const show = !!(x && !isPeriod(x) && !x.done);
    $("pPot").classList.toggle("hidden", !show); $("pTopRow").classList.add("hidden"); $("pTopAmt").value = "";
    if (!show) return;
    const used = potUsed(x), left = planLeft(x);
    $("pPotInfo").innerHTML = '<b class="num">' + esc(money(left)) + '</b> ' + esc(T("left")) + (used > 0 ? " · " + esc(T("used")) + " " + esc(money(used)) : "");
    $("pFree").textContent = T("Move") + " " + money(left) + " " + T("to Free to spend");
    $("pFree").classList.toggle("hidden", !(left > 0));
  }
  $("pTop").addEventListener("click", () => { $("pTopRow").classList.toggle("hidden"); $("pTopAmt").focus(); });
  async function topUp(id, add) {
    const x = st.plans.find(p => p.id === id); if (!x || !(add > 0)) return false;
    const next = { ...x, amount: Math.round((x.amount + add) * 100) / 100 };
    await putEnc("plans", next); st.plans = st.plans.map(p => p.id === id ? next : p);
    return next;
  }
  $("pTopAdd").addEventListener("click", async () => {
    const add = parseFloat(String($("pTopAmt").value).replace(/[^0-9.]/g, ""));
    if (!(add > 0)) { $("pErr").textContent = T("Enter an amount above zero."); $("pTopAmt").focus(); return; }
    try { const n = await topUp(pe.id, add); $("pAmt").value = String(n.amount); renderPot(n); render(); toast(T("Added") + " " + money(add) + " · " + money(planLeft(n)) + " " + T("left")); }
    catch (_) { $("pErr").textContent = "Couldn't save. Try again."; }
  });
  $("pTopAmt").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("pTopAdd").click(); } });
  async function potToFree(id) {
    const x = st.plans.find(p => p.id === id); if (!x) return;
    const left = planLeft(x);
    await setPlanDone(id, true);
    toast(money(left) + " " + T("moved to Free to spend"));
  }
  $("pFree").addEventListener("click", async () => {
    try { await potToFree(pe.id); closePlan(); render(); } catch (_) { $("pErr").textContent = "Couldn't save. Try again."; }
  });
  $("addPlan").addEventListener("click", () => openPlan(null));
  $("pCancel").addEventListener("click", closePlan);
  $("planOv").addEventListener("click", e => { if (e.target === $("planOv")) closePlan(); });
  $("pChips").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.new) { $("pNewRow").classList.remove("hidden"); $("pNewCat").focus(); return; }
    pe.category = b.dataset.c; $("pErr").textContent = ""; renderPlanChips();
  });
  $("planForm").addEventListener("submit", async e => {
    e.preventDefault();
    let title = $("pTitle").value.trim().slice(0, 80);
    const amt = parseFloat(String($("pAmt").value).replace(/[^0-9.]/g, ""));
    const period = pe.kind === "period", ps = $("pStart").value, pend = $("pEnd").value, weekly = period && $("pRepeat").checked;
    if (!title && !period) { $("pErr").textContent = "Say what this money is for."; $("pTitle").focus(); return; }
    if (!(amt > 0)) { $("pErr").textContent = "Enter an amount above zero."; $("pAmt").focus(); return; }
    if (!pe.category) { $("pErr").textContent = "Choose a category, or tap + New to make one."; return; }
    if (period && (!ps || !pend)) { $("pErr").textContent = "Pick the first and last day, or tap one of the quick options."; return; }
    if (period && pend < ps) { $("pErr").textContent = "The last day can't be before the first day."; return; }
    if (weekly && dayDiff(ps, pend) > 6) { $("pErr").textContent = "A plan that repeats every week can cover up to 7 days."; return; }
    if (!title) title = (pe.category + " · " + rangeLabel(ps, pend)).slice(0, 80);
    const row = period
      ? { title, amount: Math.round(amt * 100) / 100, category: pe.category, due_date: null, start_date: ps, end_date: pend, repeat: weekly ? "weekly" : "none" }
      : { title, amount: Math.round(amt * 100) / 100, category: pe.category, due_date: $("pDue").value || null, start_date: null, end_date: null, repeat: "none" };
    $("pSave").disabled = true;
    try {
      const prev = pe.id ? st.plans.find(x => x.id === pe.id) : null;
      const saved = prev ? { ...prev, ...row } : { ...row, id: uuid(), done: false, paid_tx_id: null, done_at: null, created_at: new Date().toISOString() };
      await putEnc("plans", saved);
      st.plans = pe.id ? st.plans.map(x => x.id === pe.id ? saved : x) : [...st.plans, saved];
      const wasEdit = !!pe.id;
      closePlan(); render(); toast(wasEdit ? "Plan updated" : "Plan added · " + saved.title);
    } catch (err) { $("pErr").textContent = "Couldn't save the plan. Try again."; }
    finally { $("pSave").disabled = false; }
  });
  $("pUndo").addEventListener("click", async () => {
    try { await setPlanDone(pe.id, false); closePlan(); render(); toast("Moved back to plans"); } catch (e) { $("pErr").textContent = "Couldn't update. Try again."; }
  });
  $("pDel").addEventListener("click", async () => {
    if ($("pDel").dataset.confirm !== "1") { $("pDel").dataset.confirm = "1"; $("pDel").textContent = "Tap again to delete"; setTimeout(() => { $("pDel").dataset.confirm = ""; $("pDel").textContent = "Delete"; }, 3000); return; }
    $("pDel").dataset.confirm = ""; $("pDel").textContent = "Delete";
    const { error } = await delRow("plans", pe.id);
    if (error) { $("pErr").textContent = "Couldn't delete. Try again."; return; }
    st.plans = st.plans.filter(x => x.id !== pe.id); closePlan(); render(); toast("Plan deleted");
  });

  function showReminder(amount) {
    const open = sortPlans(openPlans()); if (!open.length) return;
    const planned = open.reduce((a, x) => a + planLeft(x), 0);
    $("remSub").innerHTML = '<span class="num">' + esc(money(amount)) + '</span> just came in. <span class="num">' + esc(money(planned)) + '</span> of your money is already promised to these:';
    $("remList").innerHTML = open.map(x => planRow(x, false)).join("");
    $("remOv").classList.add("open");
  }
  $("remOk").addEventListener("click", () => $("remOv").classList.remove("open"));
  $("remOv").addEventListener("click", e => { if (e.target === $("remOv")) $("remOv").classList.remove("open"); });

  /* ---------- which money an expense comes out of ---------- */
  // Set-aside money that can pay for this expense on its date: running time-period plans, and one-payment plans with money left.
  function potsFor(date) {
    const orig = ed.id ? st.txs.find(t => t.id === ed.id) : null;
    return sortPlans(st.plans.filter(x => {
      if (x.id === ed.from) return true;
      if (x.done) return false;
      if (isPeriod(x)) return planWindow(x, date).status === "active";
      // Money set aside that pays a weekly limit is spent through that week's money, so it isn't offered twice.
      if (fundedLimits(x).some(l => planWindow(l, date).status === "active" && (fundingPot(l) || {}).id === x.id)) return false;
      return potLeftFor(x, orig) > 0;
    }));
  }
  // What is left in it, not counting the entry being edited.
  function potLeftFor(x, orig) {
    const back = orig && orig.type !== "income" && fromPlan(orig, x) ? orig.amount : 0;
    if (isPeriod(x)) { const w = planWindow(x, $("fDate").value || today()); return x.amount - planSpent(x, w) + back; }
    return x.amount - potSpent(x) - potDrawn(x) + back;
  }
  // The likely choice: a running limit for this category, then a one-payment plan for it, else free money.
  function guessFrom() {
    if (ed.type !== "expense" || !ed.category) return "";
    const pots = potsFor($("fDate").value || today()).filter(x => x.category === ed.category && !x.done);
    const p = pots.find(isPeriod) || pots.find(x => !isPeriod(x));
    return p ? p.id : "";
  }
  function freeNow() {
    const nowM = ym(new Date()), s = sums(monthTx(nowM));
    const before = sums(st.txs.filter(t => (t.date || "") < nowM)), goalsBefore = st.goals.reduce((a, g) => a + (g.ins || []).filter(x => (x.date || "") < nowM).reduce((b, x) => b + x.amount, 0), 0);
    return Math.round((before.i - before.o - goalsBefore) * 100) / 100 + (s.i - s.o) - plannedTotal();
  }
  function renderPlanPick() {
    const show = ed.type === "expense";
    if (show && !ed.fromTouched) ed.from = guessFrom();
    const pots = show ? potsFor($("fDate").value || today()) : [];
    $("planPick").classList.toggle("hidden", !show || !pots.length);
    if (!show || !pots.length) return;
    const orig = ed.id ? st.txs.find(t => t.id === ed.id) : null;
    const amt = parseFloat(String($("fAmt").value).replace(/[^0-9.]/g, "")) || 0;
    const home$ = ed.ccy && ed.ccy !== home() ? amt * (ed.origRate || entryRate(ed.ccy, "expense") || 0) : amt;
    $("planChips").innerHTML = '<button type="button" class="chip" data-p="" aria-pressed="' + (!ed.from) + '">' + esc(T("No plan")) + '</button>' + pots.map(x => '<button type="button" class="chip" data-p="' + esc(x.id) + '" aria-pressed="' + (x.id === ed.from) + '">' + esc(potName(x)) + ' · <span class="num">' + esc(money(Math.max(0, potLeftFor(x, orig)))) + '</span></button>').join("");
    const x = ed.from && st.plans.find(p => p.id === ed.from);
    let hint = "";
    if (x) {
      const left = potLeftFor(x, orig), after = left - home$;
      hint = esc(potName(x)) + ": <b class=\"num\">" + esc(money(Math.max(0, left))) + "</b> " + esc(T("left")) + (home$ > 0 ? (after >= 0 ? " → <b class=\"num\">" + esc(money(after)) + "</b> " + esc(T("after this")) + ". " + (ed.id ? esc(T("Free to spend doesn't change.")) : esc(T("Free to spend stays at")) + " <b class=\"num\">" + esc(money(freeNow())) + "</b>.") : ". <b style=\"color:var(--expense)\">" + esc(money(-after)) + "</b> " + esc(T("more than that, so the extra comes from your free money.")) ) : "");
    } else if (home$ > 0 && !ed.id) { const fr = freeNow(); hint = esc(T("From your free money:")) + " <b class=\"num\">" + esc(money(fr)) + "</b> → <b class=\"num\"" + (fr - home$ < 0 ? ' style="color:var(--expense)"' : "") + ">" + esc(money(fr - home$)) + "</b> " + esc(T("after this")) + "."; }
    else hint = esc(T("This comes out of your free money."));
    $("fromHint").innerHTML = hint;
  }
  $("planChips").addEventListener("click", e => {
    const b = e.target.closest("[data-p]"); if (!b) return;
    ed.from = b.dataset.p; ed.fromTouched = true;
    renderPlanPick();
  });
  $("fAmt").addEventListener("input", () => { if (ed.type === "expense") renderPlanPick(); });
  $("fDate").addEventListener("change", () => { if (ed.type === "expense") renderPlanPick(); });

  /* ---------- entry sheet ---------- */
  const ed = { from: "", fromTouched: false, id: null, type: "expense", category: null, receiptBlob: null, receiptPath: null, suggested: null, abort: null, fromReceipt: false };

  // Amounts typed in another currency (on a trip): saved in the home currency, with the original kept.
  function entryRate(c, type) {
    if (c === home()) return 1;
    // At MCB, paying in a foreign currency means the bank sells it to you; receiving it means the bank buys it.
    if (home() === "MUR" && isMcb(c)) { const r = mcbLast(c); return type === "income" ? r.buy : r.sell; }
    return inHome(c);
  }
  function syncCcy() {
    const c = ed.ccy || home(), foreign = c !== home();
    $("fCcy").innerHTML = cflag(c) + '<span>' + c + '</span>';
    $("fCcy").classList.toggle("foreign", foreign);
    const a = parseFloat(String($("fAmt").value).replace(/[^0-9.]/g, ""));
    if (!foreign) { $("fConv").classList.add("hidden"); return; }
    const rate = ed.origRate || entryRate(c, ed.type);
    $("fConv").classList.remove("hidden");
    $("fConv").innerHTML = rate > 0 ? (a > 0 ? '= <b class="num">' + esc(money(a * rate)) + '</b> · ' : "") + esc(T("at")) + " 1 " + c + " = " + esc(fmtRate(rate, home())) + (ed.origRate ? "" : " " + esc(T("today"))) + '. ' + esc(T("Both amounts are kept.")) : esc(T("No rate for this currency yet."));
  }
  $("fAmt").addEventListener("input", () => { if (ed.ccy && ed.ccy !== home()) syncCcy(); });
  $("fCcy").addEventListener("click", () => openCcy({ pick: c => { if (c !== ed.ccy) ed.origRate = null; ed.ccy = c; syncCcy(); } }));

  function openEntry(opts) {
    Object.assign(ed, { id: null, type: "expense", category: null, receiptBlob: null, receiptPath: null, suggested: null, fromReceipt: false, from: "", fromTouched: false }, opts || {});
    const t = opts && opts.tx;
    if (t) {
      Object.assign(ed, { id: t.id, type: t.type, category: t.category, receiptPath: t.receipt_path || null, fromTouched: true });
      // Older entries: the plan they paid, or a running limit of their category.
      const lp = st.plans.find(x => x.paid_tx_id === t.id), lim = t.from == null && t.type !== "income" ? st.plans.find(x => isPeriod(x) && x.category === t.category && planWindow(x, t.date).status === "active") : null;
      ed.from = t.from != null ? t.from : lp ? lp.id : lim ? lim.id : "";
    }
    $("entryTitle").textContent = t ? "Edit entry" : ed.fromReceipt ? "New receipt" : ed.type === "income" ? "Money in" : "New expense";
    ed.ccy = t && t.orig ? t.orig.ccy : home(); ed.origRate = t && t.orig ? t.orig.rate : null;
    ed.acct = t ? (t.acct || "") : cashBankOn() ? defaultAcct(ed.type) : ""; ed.acctTouched = !!t; renderAcctChips();
    $("acctRow").classList.toggle("hidden", !cashBankOn() && !(t && t.acct));
    $("fAmt").value = t ? String(t.orig ? t.orig.amount : t.amount) : "";
    syncCcy();
    $("fDate").value = t ? t.date : today();
    $("fNote").value = t ? (t.note || "") : "";
    $("fErr").textContent = "";
    $("delBtn").classList.toggle("hidden", !t);
    $("viewRcpt").classList.toggle("hidden", !(t && t.receipt_path));
    $("rBox").classList.toggle("hidden", !ed.fromReceipt);
    $("newCatRow").classList.add("hidden");
    ed.repeat = "";
    const rule = t && t.rep ? reps().find(r => r.id === t.rep) : null;
    $("repRow").classList.toggle("hidden", !!t);
    $("repNote").classList.toggle("hidden", !rule);
    if (rule) $("repNote").textContent = "↻ " + everyText(rule) + ". Changing this entry doesn't change the next ones. Stop it in Plans.";
    syncRepeat();
    syncType();
    $("entryOv").classList.add("open");
    if (!ed.fromReceipt && !t) setTimeout(() => $("fAmt").focus(), 50);
  }
  function closeEntry() { if (ed.abort) ed.abort.abort(); $("entryOv").classList.remove("open"); }
  function syncType() {
    document.querySelectorAll("#typeToggle button").forEach(b => b.classList.toggle("on", b.dataset.t === ed.type));
    $("fNoteLbl").textContent = ed.type === "income" ? "From / for what" : "Where / what";
    $("fNote").placeholder = ed.type === "income" ? "e.g. Shift pay, allowance" : "e.g. Winners supermarket";
    $("askLbl").textContent = ed.type === "income" ? "What kind of money is this?" : "What does this fall under?";
    $("acctLbl").textContent = T(ed.type === "income" ? "Is this money in cash or in the bank?" : "Did you pay with cash or bank?");
    if (!ed.id && !ed.acctTouched && cashBankOn()) { ed.acct = defaultAcct(ed.type); renderAcctChips(); }
    renderChips();
    renderPlanPick();
  }
  function renderChips() {
    const list = ed.type === "income" ? st.settings.incomeCats : st.settings.expenseCats;
    const all = ed.category && !list.includes(ed.category) ? [...list, ed.category] : list;
    $("chips").innerHTML = all.map(c =>
      '<button type="button" class="chip" data-c="' + esc(c) + '" aria-pressed="' + (c === ed.category) + '">' + catDot(c, ed.type) + '' + esc(c) +
      (c === ed.suggested && c !== ed.category ? '<span class="sugg">suggested</span>' : "") + '</button>').join("") +
      '<button type="button" class="chip add" id="chipAdd">+ New</button>';
    updateBudgetHint();
    if (ed.type === "expense" && $("entryOv").classList.contains("open")) renderPlanPick();
  }

  $("fDate").addEventListener("change", () => { if (ed.repeat) syncRepeat(); });
  $("typeToggle").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (ed.type !== b.dataset.t) { ed.type = b.dataset.t; ed.category = null; ed.suggested = null; ed.from = ""; ed.fromTouched = false; syncType(); if (ed.ccy !== home()) syncCcy(); } });
  $("chips").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "chipAdd") { $("newCatRow").classList.remove("hidden"); $("newCat").focus(); return; }
    ed.category = b.dataset.c; $("fErr").textContent = ""; renderChips(); renderPlanPick();
  });
  async function addCategory() {
    const name = $("newCat").value.trim().slice(0, 40); if (!name) return;
    const key = ed.type === "income" ? "incomeCats" : "expenseCats";
    if (!st.settings[key].some(c => c.toLowerCase() === name.toLowerCase())) {
      st.settings[key] = [...st.settings[key], name];
      try { await saveSettings(); } catch (e) { toast("Couldn't save the new category"); }
    }
    ed.category = st.settings[key].find(c => c.toLowerCase() === name.toLowerCase());
    $("newCat").value = ""; $("newCatRow").classList.add("hidden"); renderChips(); renderPlanPick();
  }
  $("newCatAdd").addEventListener("click", addCategory);
  $("newCat").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); addCategory(); } });

  $("entryForm").addEventListener("submit", async e => {
    e.preventDefault();
    const amt = parseFloat(String($("fAmt").value).replace(/[^0-9.]/g, ""));
    if (!(amt > 0)) { $("fErr").textContent = "Enter an amount above zero."; $("fAmt").focus(); return; }
    if (!$("fDate").value) { $("fErr").textContent = "Pick a date."; return; }
    if (!ed.category) { $("fErr").textContent = ed.type === "income" ? "Choose what kind of money this is." : "Choose what this falls under."; return; }
    $("saveBtn").disabled = true; $("fErr").textContent = "";
    try {
      let receipt_path = ed.receiptPath;
      if (ed.receiptBlob) {
        const path = st.user.id + "/" + uuid() + ".bin";
        const sealed = await Vault.encBytes(st.key, await ed.receiptBlob.arrayBuffer());
        const up = await sb.storage.from("receipts").upload(path, new Blob([sealed], { type: "application/octet-stream" }), { contentType: "application/octet-stream" });
        if (up.error) { if (isNetErr(up.error)) { $("fErr").textContent = T("Receipt photos need internet. Remove the photo to save now, or try again when you're online."); return; } throw up.error; }
        receipt_path = path;
      }
      let orig = null, homeAmt = amt;
      if (ed.ccy && ed.ccy !== home()) {
        const rate = ed.origRate || entryRate(ed.ccy, ed.type);
        if (!(rate > 0)) { $("fErr").textContent = T("No rate for this currency yet."); return; }
        orig = { ccy: ed.ccy, amount: Math.round(amt * 100) / 100, rate };
        homeAmt = amt * rate;
      }
      const row = { type: ed.type, amount: Math.round(homeAmt * 100) / 100, category: ed.category, note: $("fNote").value.trim().slice(0, 120), date: $("fDate").value, receipt_path };
      if (orig) row.orig = orig;
      if (row.type === "expense") row.from = ed.from && st.plans.some(x => x.id === ed.from) ? ed.from : "";
      if (ed.acct && accts().some(a => a.id === ed.acct)) { row.acct = ed.acct; const by = st.settings.lastAcctBy || (st.settings.lastAcctBy = {}); if (by[row.type] !== ed.acct) { by[row.type] = ed.acct; st.settings.lastAcct = ed.acct; saveSettings().catch(() => {}); } }
      const prevTx = ed.id ? st.txs.find(t => t.id === ed.id) : null;
      let rule = null;
      if (!ed.id && ed.repeat) rule = { id: uuid(), every: ed.repeat, type: row.type, amount: row.amount, category: row.category, note: row.note, start: row.date, upto: row.date };
      const saved = { ...row, id: rule ? await occId(rule.id, row.date) : (ed.id || uuid()), created_at: prevTx ? prevTx.created_at : new Date().toISOString() };
      if (rule) saved.rep = rule.id; else if (prevTx && prevTx.rep) saved.rep = prevTx.rep;
      await putEnc("transactions", saved);
      markActive();
      if (rule) { reps().push(rule); saveSettings().then(() => runRepeats()).catch(() => {}); }
      st.txs = ed.id ? st.txs.map(t => t.id === ed.id ? saved : t) : [saved, ...st.txs];
      const wasEdit = !!ed.id;
      // A one-payment plan is paid once everything set aside in it has been spent.
      const pot = saved.from ? st.plans.find(x => x.id === saved.from) : null;
      const planId = pot && !isPeriod(pot) && potSpent(pot) >= pot.amount - 0.005 ? pot.id : null;
      const prevPlan = st.plans.find(x => x.paid_tx_id === saved.id);
      let planMsg = "";
      try {
        if (prevPlan && prevPlan.id !== planId) await setPlanDone(prevPlan.id, false);
        if (planId && (!prevPlan || prevPlan.id !== planId)) { await setPlanDone(planId, true, saved.id); planMsg = " · " + T("plan paid"); }
      } catch (_) { planMsg = " · couldn't tick off the plan"; }
      if (!planMsg && pot) planMsg = " · " + money(planLeft(pot)) + " " + T("left in") + " " + potName(pot);
      closeEntry();
      if (saved.date.slice(0, 7) !== st.month) st.month = saved.date.slice(0, 7);
      render();
      if (!wasEdit && saved.type === "income" && openPlans().length) showReminder(saved.amount);
      else {
        const bs = saved.type === "expense" ? budgetState(saved.category, saved.date.slice(0, 7)) : null;
        const bMsg = bs ? (bs.left >= 0 ? " · " + money(bs.left) + " left in budget" : " · over budget by " + money(-bs.left)) : "";
        toast((wasEdit ? "Updated" : (saved.type === "income" ? "Money in added" : "Expense added") + " · " + saved.category) + (planMsg || bMsg));
      }
    } catch (err) {
      $("fErr").textContent = /fetch|network/i.test((err && err.message) || "") ? netMsg() : "Couldn't save. Try again.";
    } finally { $("saveBtn").disabled = false; }
  });
  $("cancelBtn").addEventListener("click", closeEntry);
  $("entryOv").addEventListener("click", e => { if (e.target === $("entryOv")) closeEntry(); });
  $("delBtn").addEventListener("click", async () => {
    if ($("delBtn").dataset.confirm !== "1") { $("delBtn").dataset.confirm = "1"; $("delBtn").textContent = "Tap again to delete"; setTimeout(() => { $("delBtn").dataset.confirm = ""; $("delBtn").textContent = "Delete"; }, 3000); return; }
    $("delBtn").dataset.confirm = ""; $("delBtn").textContent = "Delete";
    const t = st.txs.find(x => x.id === ed.id);
    const { error } = await delRow("transactions", ed.id);
    if (error) { $("fErr").textContent = "Couldn't delete. Try again."; return; }
    if (t && t.receipt_path) rmReceipt(t.receipt_path);
    st.txs = st.txs.filter(x => x.id !== ed.id);
    st.plans = st.plans.map(x => x.paid_tx_id === ed.id ? { ...x, paid_tx_id: null } : x);
    closeEntry(); render(); toast("Deleted");
  });
  $("viewRcpt").addEventListener("click", async () => {
    if (/\.bin$/.test(ed.receiptPath)) {
      const { data, error } = await sb.storage.from("receipts").download(ed.receiptPath);
      if (error) return toast("Couldn't open the receipt");
      try {
        const plain = await Vault.decBytes(st.key, await data.arrayBuffer());
        if ($("rcptFull").dataset.url) URL.revokeObjectURL($("rcptFull").dataset.url);
        const url = URL.createObjectURL(new Blob([plain], { type: "image/jpeg" }));
        $("rcptFull").dataset.url = url; $("rcptFull").src = url;
      } catch (_) { return toast("Couldn't unlock this receipt"); }
    } else {
      const { data, error } = await sb.storage.from("receipts").createSignedUrl(ed.receiptPath, 300);
      if (error) return toast("Couldn't open the receipt");
      $("rcptFull").src = data.signedUrl;
    }
    $("rcptOv").classList.add("open");
  });
  $("rcptClose").addEventListener("click", () => $("rcptOv").classList.remove("open"));
  $("rcptOv").addEventListener("click", e => { if (e.target === $("rcptOv")) $("rcptOv").classList.remove("open"); });

  $("addIn").addEventListener("click", () => openEntry({ type: "income" }));
  // Home quick buttons reuse the + menu's actions.
  $("quick").addEventListener("click", e => { const b = e.target.closest("[data-q]"); if (b) $(b.dataset.q).click(); });
  $("ioEmpty").addEventListener("click", e => { const b = e.target.closest("[data-q]"); if (b) $(b.dataset.q).click(); });
  $("addOut").addEventListener("click", () => openEntry({ type: "expense" }));
  $("txList").addEventListener("click", e => {
    const h = e.target.closest("[data-day]");
    if (h) { const d = h.dataset.day; if (st.jOpen.has(d)) st.jOpen.delete(d); else st.jOpen.add(d); render(); return; }
  });
  $("jAll").addEventListener("click", () => {
    const days = [...new Set(monthTx(st.month).map(t => t.date))];
    st.jOpen = days.every(d => st.jOpen.has(d)) ? new Set() : new Set(days); render();
  });
  $("txList").addEventListener("click", e => { const b = e.target.closest(".tx"); if (!b) return; const t = st.txs.find(x => x.id === b.dataset.id); if (t) openEntry({ tx: t }); });

  /* ---------- receipts ---------- */
  function loadImage(file) {
    return new Promise((res, rej) => { const url = URL.createObjectURL(file); const img = new Image(); img.onload = () => { res(img); setTimeout(() => URL.revokeObjectURL(url), 1000); }; img.onerror = () => rej(new Error("bad image")); img.src = url; });
  }
  function toCanvas(img, max) {
    const r = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * r); c.height = Math.round(img.naturalHeight * r);
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  const toBlob = (c, q) => new Promise(res => c.toBlob(res, "image/jpeg", q));

  $("scanBtn").addEventListener("click", () => { $("fileIn").value = ""; $("fileIn").click(); });
  $("fileIn").addEventListener("change", async () => {
    const file = $("fileIn").files && $("fileIn").files[0]; if (!file) return;
    let img;
    try { img = await loadImage(file); } catch (e) { toast("That photo couldn't be opened. Try a JPG or PNG."); return; }
    const store = toCanvas(img, 1400);
    openEntry({ type: "expense", fromReceipt: true });
    ed.receiptBlob = await toBlob(store, 0.72);
    $("rImg").src = store.toDataURL("image/jpeg", 0.5);
    $("rStatus").innerHTML = '<span class="spinner"></span>Reading your receipt…';
    ed.abort = new AbortController();
    try {
      const ai = toCanvas(img, 1600).toDataURL("image/jpeg", 0.85).split(",")[1];
      const cats = st.settings.expenseCats;
      const { data, error } = await sb.functions.invoke("read-receipt", { body: { image: ai, mimeType: "image/jpeg", categories: cats, today: today() } });
      if (!$("entryOv").classList.contains("open")) return;
      if (error) {
        let code = ""; try { code = (await error.context.json()).error; } catch (_) {}
        $("rStatus").textContent = code === "no_key" ? "Receipt reading isn't switched on yet. Type the total and choose a category." :
          code === "rate_limited" ? "Too many receipts in a short time. Type the total for this one." :
          "Couldn't read this receipt automatically. Type the total and choose a category.";
        $("fAmt").focus();
        return;
      }
      const r = (data && data.result) || {};
      if (typeof r.total === "number" && r.total > 0 && !$("fAmt").value) $("fAmt").value = r.total.toFixed(2);
      if (r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date <= today()) $("fDate").value = r.date;
      if ((r.merchant || r.summary) && !$("fNote").value) $("fNote").value = [r.merchant, r.summary].filter(Boolean).join(" · ").slice(0, 120);
      if (r.suggested_category && cats.includes(r.suggested_category)) { ed.suggested = r.suggested_category; renderChips(); }
      const found = typeof r.total === "number" && r.total > 0;
      $("rStatus").textContent = found ? "Got it. Check the amount, then tell me what this falls under." : "Couldn't read the total. Type it in, then choose a category.";
      if (!found) $("fAmt").focus();
    } catch (e) {
      $("rStatus").textContent = "Couldn't read this receipt automatically. Type the total and choose a category.";
    } finally { ed.abort = null; }
  });

  /* ---------- settings ---------- */
  function renderSettings() {
    renderReminder(); renderSecurity();
    $("errOn").checked = localStorage.getItem("mm-errs") !== "0";
    $("appVer").textContent = T("Version") + " " + APP_VER + " · " + deviceName();
    const pwAcct = !!(st.vault && st.vault.pass && st.vault.pass.src === "password");
    $("openCp").classList.toggle("hidden", pwAcct);
    $("openRc").classList.toggle("hidden", !st.settings.rcode);
    $("sPrivSub").textContent = pwAcct ? "Your records are locked on your phone before they're saved. Only your password or recovery code can open them." : "Your records are locked on your phone before they're saved. Only your passphrase or recovery code can open them.";
    $("sHome").innerHTML = CCY.map(c => '<option value="' + c.ccy + '">' + esc(c.ccy + " · " + c.name) + '</option>').join("");
    $("sHome").value = home(); $("sHomeNote").classList.add("hidden");
    $("sName").value = st.settings.name || "";
    renderLookPickers();
    const row = (c, key) => '<div class="catedit"><span>' + catDot(c, key === "incomeCats" ? "income" : "expense") + '' + esc(c) + '</span><button type="button" data-k="' + key + '" data-c="' + esc(c) + '" aria-label="Remove ' + esc(c) + '">×</button></div>';
    $("sExp").innerHTML = st.settings.expenseCats.map(c => row(c, "expenseCats")).join("");
    $("sInc").innerHTML = st.settings.incomeCats.map(c => row(c, "incomeCats")).join("");
  }
  let lookBefore = null;
  function openSettings(welcome) {
    welcome = welcome === true;
    lookBefore = { theme: st.settings.theme, avatar: st.settings.avatar, skin: st.settings.skin, name: st.settings.name, pic: st.settings.pic, photo: st.settings.photo };
    renderSettings();
    $("sCashBank").checked = cashBankOn(); $("acctSetRow").classList.toggle("hidden", !cashBankOn());
    $("setTitle").textContent = welcome ? "Set up your profile" : "Settings";
    $("setIntro").classList.toggle("hidden", !welcome);
    $("setDone").textContent = welcome ? "Save and start" : "Done";
    $("setOv").classList.add("open");
    if (welcome) setTimeout(() => $("sName").focus(), 80);
  }
  $("openSettings").addEventListener("click", () => openSettings());
  $("openSettings2").addEventListener("click", () => openSettings());
  function renderLookPickers() {
    const s = st.settings;
    const th = ["sky", "blush", "emerald", "ember", "midnight", "onyx"].includes(s.theme) ? s.theme : "emerald";
    document.querySelectorAll("#sTheme [data-v]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === th)));
    $("sThemePrev").dataset.t = th;
    $("sThemeName").textContent = { emerald: "Emerald", blush: "Blush", sky: "Sky", ember: "Ember", midnight: "Midnight", onyx: "Onyx" }[th];
    const kidOn = !s.pic || (s.pic === "photo" && !s.photo);
    $("sAvatar").innerHTML = ["girl", "boy"].map(k => '<button type="button" data-v="' + k + '" aria-pressed="' + (kidOn && s.avatar === k) + '" aria-label="' + (k === "girl" ? "Girl avatar" : "Boy avatar") + '"><img src="' + avatarSrc(k, s.skin) + '" alt=""></button>').join("") +
      PROFILE_LIB.map(f => '<button type="button" data-lib="' + esc(f) + '" aria-pressed="' + (s.pic === "lib:" + f) + '" aria-label="Profile picture"><img class="pic" src="icons/profiles/' + esc(f) + '" alt=""></button>').join("") +
      (s.photo ? '<button type="button" data-photo="1" aria-pressed="' + (s.pic === "photo") + '" aria-label="My photo"><img class="pic" src="' + s.photo + '" alt=""></button>' : "") +
      '<button type="button" class="upl" data-upload="1" aria-label="Upload a photo"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg><span>' + (s.photo ? "New photo" : "Upload") + '</span></button>';
    $("sSkinRow").classList.toggle("hidden", !kidOn);
    const tones = { deep: "#6E3F27", brown: "#9A5C37", tan: "#C98F62", light: "#E2AE8A" };
    $("sSkin").innerHTML = Object.keys(tones).map(k => '<button type="button" data-v="' + k + '" aria-pressed="' + (s.skin === k) + '" aria-label="' + k + ' skin tone" style="background:' + tones[k] + '"></button>').join("");
  }
  $("sThemeBtn").addEventListener("click", () => { renderLookPickers(); $("themeOv").classList.add("open"); });
  $("sTheme").addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (!b) return; st.settings.theme = b.dataset.v; applyLook(); renderLookPickers(); });
  $("themeDone").addEventListener("click", () => $("themeOv").classList.remove("open"));
  $("themeOv").addEventListener("click", e => { if (e.target === $("themeOv")) $("themeOv").classList.remove("open"); });
  $("sAvatar").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.upload) { $("picIn").value = ""; $("picIn").click(); return; }
    if (b.dataset.v) { st.settings.avatar = b.dataset.v; st.settings.pic = ""; }
    else if (b.dataset.lib) st.settings.pic = "lib:" + b.dataset.lib;
    else if (b.dataset.photo) st.settings.pic = "photo";
    applyLook(); renderLookPickers();
  });
  // A photo is cut to a square, made small (about 30 KB) and kept inside the person's encrypted settings.
  $("picIn").addEventListener("change", async () => {
    const f = $("picIn").files[0]; if (!f) return;
    try {
      const bmp = await createImageBitmap(f);
      const side = Math.min(bmp.width, bmp.height), size = 320, cv = document.createElement("canvas");
      cv.width = cv.height = size;
      cv.getContext("2d").drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
      st.settings.photo = cv.toDataURL("image/jpeg", 0.82); st.settings.pic = "photo";
      applyLook(); renderLookPickers();
    } catch (_) { toast("That photo couldn't be opened. Try a JPG or PNG."); }
  });
  $("sSkin").addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (!b) return; st.settings.skin = b.dataset.v; applyLook(); renderLookPickers(); });
  $("setOv").addEventListener("click", async e => {
    if (e.target === $("setOv")) return closeSettings();
    const b = e.target.closest(".catedit button"); if (!b) return;
    const key = b.dataset.k; if (st.settings[key].length <= 1) return toast("Keep at least one category");
    st.settings[key] = st.settings[key].filter(c => c !== b.dataset.c);
    renderSettings();
    try { await saveSettings(); } catch (err) { toast("Couldn't save that change"); }
  });
  async function closeSettings() {
    const newHome = $("sHome").value || home(), cur = ccyMeta(newHome).sym;
    const name = $("sName").value.trim().slice(0, 40);
    $("setOv").classList.remove("open");
    const b = lookBefore || {};
    const changed = !!st.settings.autoName || newHome !== home() || cur !== st.settings.currency || name !== (st.settings.name || "") || b.theme !== st.settings.theme || b.avatar !== st.settings.avatar || b.skin !== st.settings.skin || b.pic !== st.settings.pic || b.photo !== st.settings.photo;
    st.settings.currency = cur; st.settings.home = newHome; st.settings.name = name; st.settings.autoName = false;
    applyLook(); render();
    if (changed) { try { await saveSettings(); } catch (e) { toast("Couldn't save your settings. Check your connection."); } }
  }
  $("setDone").addEventListener("click", closeSettings);
  $("sHome").addEventListener("change", () => $("sHomeNote").classList.toggle("hidden", $("sHome").value === home()));
  $("signOut").addEventListener("click", async () => { $("setOv").classList.remove("open");
    try { const sub = navigator.serviceWorker && navigator.serviceWorker.controller ? await mySub() : null; if (sub) { await sb.from("push_subs").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); } } catch (_) {} await Vault.forget(); await sb.auth.signOut(); });
  /* ---------- PDF statement (made on the phone, in the theme's colours) ---------- */
  const T = s => I18N.t(s);
  function loadScript(src) {
    return new Promise((ok, no) => { if (document.querySelector('script[src="' + src + '"]')) return ok(); const e = document.createElement("script"); e.src = src; e.onload = ok; e.onerror = no; document.head.appendChild(e); });
  }
  async function loadPdfLibs() {
    await loadScript("vendor/jspdf.umd.min.js");
    await loadScript("vendor/jspdf.plugin.autotable.min.js");
    await loadScript("vendor/pdf-fonts.js");
  }
  // Turns any CSS colour into [r, g, b].
  function rgb(c, fallback) {
    const cv = rgb.cv || (rgb.cv = document.createElement("canvas").getContext("2d"));
    cv.fillStyle = "#000"; cv.fillStyle = (c || "").trim() || fallback;
    const v = cv.fillStyle;
    if (v[0] === "#") return [1, 3, 5].map(k => parseInt(v.slice(k, k + 2), 16));
    const m = v.match(/[\d.]+/g) || [0, 0, 0]; return m.slice(0, 3).map(Number);
  }
  const mix = (a, b, t) => a.map((x, k) => Math.round(x * (1 - t) + b[k] * t));
  function themeColors() {
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n);
    const white = [255, 255, 255], band = rgb(v("--tab-a"), "#0F5C41"), accent = rgb(v("--ring-b"), "#0F6B4B");
    const dark = (band[0] * 299 + band[1] * 587 + band[2] * 114) / 1000 < 60;
    return {
      band, bandSub: rgb(v("--hero-sub"), "#CDEBDD"), accent, accentLight: rgb(v("--ring-a"), "#8BD95A"),
      soft: mix(accent, white, 0.88), zebra: mix(accent, white, 0.96), chipText: dark ? mix(accent, [0, 0, 0], 0.35) : band,
      ink: [24, 32, 30], muted: [104, 118, 112], line: [228, 233, 230], good: [30, 138, 85], bad: [179, 64, 47]
    };
  }
  // Characters the PDF font doesn't have.
  const pdfText = x => String(x).replace(/GH₵/g, "GH¢").replace(/₵/g, "¢").replace(/₦/g, "NGN ").replace(/[✓✔]/g, "").replace(/\s+$/, "");
  async function tintedWallet() {
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = "icons/wallet.png"; });
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d"), f = getComputedStyle(document.documentElement).getPropertyValue("--wallet").trim();
      if (f && f !== "none") ctx.filter = f;
      ctx.drawImage(img, 0, 0); return c.toDataURL("image/png");
    } catch (_) { return null; }
  }
  function stmRange(p) {
    const now = ym(new Date()), t = today();
    const monthEnd = m => { const [y, mo] = m.split("-").map(Number); return m + "-" + String(new Date(y, mo, 0).getDate()).padStart(2, "0"); };
    if (p === "this") return { s: now + "-01", e: monthEnd(now), label: monthName(now, true) };
    if (p === "last") { const m = shiftMonth(now, -1); return { s: m + "-01", e: monthEnd(m), label: monthName(m, true) }; }
    if (p === "all") {
      const ds = st.txs.map(x => x.date).filter(Boolean).sort();
      return { s: ds[0] || t, e: ds[ds.length - 1] > t ? ds[ds.length - 1] : t, label: T("All time") };
    }
    const a = $("stmFrom").value, b = $("stmTo").value;
    if (!a || !b || b < a) return null;
    return { s: a, e: b, label: null };
  }
  const longDate = d => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const shortDate = d => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

  async function makeStatement(r) {
    await loadPdfLibs();
    const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: "mm", format: "a4" });
    doc.addFileToVFS("pop-r.ttf", window.PDF_FONTS.r); doc.addFont("pop-r.ttf", "Pop", "normal");
    doc.addFileToVFS("pop-b.ttf", window.PDF_FONTS.b); doc.addFont("pop-b.ttf", "Pop", "bold");
    const C = themeColors(), W = 210, M = 14, CW = W - 2 * M;
    const period = r.label || (longDate(r.s) + " – " + longDate(r.e));
    const range = longDate(r.s) + " – " + longDate(r.e);
    const tx = st.txs.filter(x => x.date >= r.s && x.date <= r.e).sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || "").localeCompare(b.created_at || ""));
    const tin = tx.filter(x => x.type === "income").reduce((a, x) => a + x.amount, 0), tout = tx.filter(x => x.type !== "income").reduce((a, x) => a + x.amount, 0);
    const left = tin - tout, kept = tin > 0 ? Math.max(0, Math.round(left / tin * 100)) : null;
    const M$ = n => pdfText(money(n)), name = st.settings.name || "";
    const txt = (str, x, y, o) => doc.text(pdfText(str), x, y, o);

    // header band with the wallet
    doc.setFillColor(...C.band); doc.roundedRect(M, M, CW, 36, 4, 4, "F");
    const wallet = await tintedWallet();
    if (wallet) doc.addImage(wallet, "PNG", W - M - 46, M + 2, 32, 32);
    doc.setFillColor(255, 255, 255); doc.roundedRect(M + 6, M + 6, 7, 7, 2, 2, "F");
    doc.setFont("Pop", "bold"); doc.setFontSize(9); doc.setTextColor(...C.band); doc.text("M", M + 9.5, M + 11.4, { align: "center" });
    doc.setFont("Pop", "bold"); doc.setFontSize(10); doc.setTextColor(...C.bandSub); txt("My Money", M + 15.5, M + 11.2);
    doc.setFontSize(18); doc.setTextColor(255, 255, 255); txt(T("Money statement"), M + 6, M + 23);
    doc.setFont("Pop", "normal"); doc.setFontSize(9.5); doc.setTextColor(...C.bandSub); txt(r.label ? period : range, M + 6, M + 30);
    doc.setFontSize(8.5); const rx = W - M - 50;
    doc.setFont("Pop", "bold"); doc.setTextColor(255, 255, 255); txt(name, rx, M + 10, { align: "right" });
    doc.setFont("Pop", "normal"); doc.setTextColor(...C.bandSub);
    txt(T(ccyMeta(home()).name) + " (" + home() + ")", rx, M + 15.5, { align: "right" });
    txt(T("Made on") + " " + longDate(today()), rx, M + 21, { align: "right" });
    if (r.label && r.label !== range) { doc.setFontSize(7.5); txt(range, M + 6, M + 34); }

    // four boxes
    let y = M + 42; const bw = (CW - 3 * 4) / 4;
    [[T("Money in"), M$(tin), C.good], [T("Amount spent"), M$(tout), C.bad], [T("Left over"), (left < 0 ? "−" : "") + M$(Math.abs(left)), C.ink], [T("You kept"), kept == null ? "—" : kept + "%", C.ink]].forEach(([lab, val, col], k) => {
      const x = M + k * (bw + 4);
      if (k === 3) { doc.setFillColor(...C.soft); doc.roundedRect(x, y, bw, 17, 3, 3, "F"); }
      else { doc.setDrawColor(...C.line); doc.setLineWidth(0.3); doc.roundedRect(x, y, bw, 17, 3, 3, "S"); }
      doc.setFont("Pop", "bold"); doc.setFontSize(7.5); doc.setTextColor(...C.muted); txt(lab, x + 3.5, y + 6);
      doc.setFontSize(12); doc.setTextColor(...col); txt(val, x + 3.5, y + 13);
    });
    y += 25;

    const heading = (t1, t2) => {
      if (y > 262) { doc.addPage(); y = M + 4; }
      doc.setFont("Pop", "bold"); doc.setFontSize(12); doc.setTextColor(...C.ink); txt(t1, M, y);
      if (t2) { doc.setFont("Pop", "normal"); doc.setFontSize(8); doc.setTextColor(...C.muted); txt(t2, W - M, y, { align: "right" }); }
      y += 3;
    };
    const base = {
      theme: "plain", margin: { left: M, right: M, top: M + 4, bottom: 18 },
      styles: { font: "Pop", fontSize: 8.8, textColor: C.ink, cellPadding: { top: 2.3, bottom: 2.3, left: 2.4, right: 2.4 }, lineColor: C.line },
      headStyles: { font: "Pop", fontStyle: "bold", fontSize: 7.2, textColor: C.muted },
      alternateRowStyles: { fillColor: C.zebra },
      didDrawCell: d => { if (d.section === "head") { doc.setDrawColor(...C.accent); doc.setLineWidth(0.5); doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height); } },
      didParseCell: d => { if (typeof d.cell.raw === "string") d.cell.text = d.cell.text.map(pdfText); }
    };
    const after = () => { y = doc.lastAutoTable.finalY + 10; };
    const bar = (d, frac, col) => {
      const w = Math.max(1.5, (d.cell.width - 6) * Math.min(1, frac)), yy = d.cell.y + d.cell.height / 2 - 1.3;
      doc.setFillColor(...C.line); doc.roundedRect(d.cell.x + 3, yy, d.cell.width - 6, 2.6, 1.3, 1.3, "F");
      doc.setFillColor(...col); doc.roundedRect(d.cell.x + 3, yy, w, 2.6, 1.3, 1.3, "F");
    };

    // spending by category
    const by = {}; for (const x of tx) if (x.type !== "income") by[x.category || "Other"] = (by[x.category || "Other"] || 0) + x.amount;
    const cats = Object.entries(by).sort((a, b) => b[1] - a[1]);
    if (cats.length) {
      heading(T("Spending by category"), cats.length + " " + (cats.length === 1 ? T("category") : T("categories")));
      const top = cats[0][1];
      doc.autoTable({ ...base, startY: y, head: [[T("Category").toUpperCase(), "", T("Share").toUpperCase(), T("Amount").toUpperCase()]],
        body: cats.map(([c, v]) => [T(c), "", Math.round(v / tout * 100) + "%", M$(v)]),
        columnStyles: { 1: { cellWidth: 62 }, 2: { halign: "right", cellWidth: 18 }, 3: { halign: "right", fontStyle: "bold", cellWidth: 34 } },
        didDrawCell: d => { base.didDrawCell(d); if (d.section === "body" && d.column.index === 1) bar(d, cats[d.row.index][1] / top, C.accent); } });
      after();
    }

    // spending limits, only for a period that includes today
    if (r.s <= today() && r.e >= today()) {
      const lim = limitRows().filter(x => x.status !== "ended");
      if (lim.length) {
        heading(T("Spending limits"), T("as of today"));
        doc.autoTable({ ...base, startY: y, head: [[T("Limit").toUpperCase(), "", T("Used").toUpperCase(), T("Status").toUpperCase()]],
          body: lim.map(x => [T(x.name) + "\n" + T(x.when), "", M$(x.spent) + " " + T("of") + " " + M$(x.limit), x.left >= 0 ? M$(x.left) + " " + T("left") : T("Over by") + " " + M$(-x.left)]),
          columnStyles: { 0: { fontStyle: "bold" }, 1: { cellWidth: 46 }, 2: { halign: "right" }, 3: { halign: "right", fontStyle: "bold" } },
          didParseCell: d => { base.didParseCell(d); if (d.section === "body" && d.column.index === 3) d.cell.styles.textColor = lim[d.row.index].left >= 0 ? C.good : C.bad; },
          didDrawCell: d => { base.didDrawCell(d); if (d.section === "body" && d.column.index === 1) { const x = lim[d.row.index]; bar(d, x.limit ? x.spent / x.limit : 0, x.left < 0 ? C.bad : C.accent); } } });
        after();
      }
    }

    // money set aside
    const sa = st.plans.filter(x => !isPeriod(x) && (!x.done || ((x.done_at || "").slice(0, 10) >= r.s && (x.done_at || "").slice(0, 10) <= r.e)));
    if (sa.length) {
      heading(T("Set aside"));
      doc.autoTable({ ...base, startY: y, head: [[T("For").toUpperCase(), T("When").toUpperCase(), T("Amount").toUpperCase(), T("Status").toUpperCase()]],
        body: sa.map(x => [x.title, x.due_date ? T("by") + " " + shortDate(x.due_date) : "", M$(x.amount), x.done ? T("Paid") : T("Not paid yet")]),
        columnStyles: { 0: { fontStyle: "bold" }, 1: { textColor: C.muted }, 2: { halign: "right" }, 3: { halign: "right" } },
        didParseCell: d => { base.didParseCell(d); if (d.section === "body" && d.column.index === 3 && sa[d.row.index].done) { d.cell.styles.textColor = C.good; d.cell.styles.fontStyle = "bold"; } } });
      after();
    }

    // money kept in other currencies, as of today
    const cs = (st.cards || []).map(cd => ({ cd, s: cardStats(cd) })).filter(x => x.s.bal > 0);
    if (cs.length) {
      heading(T("My cards"), T("as of today"));
      const nf = n => (Math.round(n * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      doc.autoTable({ ...base, startY: y, head: [[T("Card").toUpperCase(), T("In it").toUpperCase(), T("Worth today").toUpperCase(), T("Vs what you paid").toUpperCase()]],
        body: cs.map(({ cd, s }) => [((cd.bank || T("My card")) + "\n" + (cd.name || "")).trim(), cd.ccy + " " + nf(s.bal), s.worth != null ? M$(s.worth) : "—", s.g ? (s.g.gain >= 0 ? "+" : "−") + M$(Math.abs(s.g.gain)) : "—"]),
        columnStyles: { 0: { fontStyle: "bold" }, 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right", fontStyle: "bold" } },
        didParseCell: d => { base.didParseCell(d); const g = d.section === "body" && d.column.index === 3 && cs[d.row.index].s.g; if (g) d.cell.styles.textColor = g.gain >= 0 ? C.good : C.bad; } });
      after();
    }

    // every entry, with a running balance for the period
    heading(T("All entries"), tx.length + " " + (tx.length === 1 ? T("entry") : T("entries")));
    let bal = 0;
    const body = tx.map(x => { bal += x.type === "income" ? x.amount : -x.amount; return [shortDate(x.date), x.note || T(x.category) || "", T(x.category || "Other"), x.type === "income" ? "+" + M$(x.amount) : "", x.type === "income" ? "" : "−" + M$(x.amount), (bal < 0 ? "−" : "") + M$(Math.abs(bal))]; });
    if (!body.length) body.push(["", T("No entries in this period."), "", "", "", ""]);
    body.push([T("Totals"), "", "", "+" + M$(tin), "−" + M$(tout), (left < 0 ? "−" : "") + M$(Math.abs(left))]);
    const last = body.length - 1;
    doc.autoTable({ ...base, startY: y, head: [[T("Date").toUpperCase(), T("Description").toUpperCase(), T("Category").toUpperCase(), T("Money in").toUpperCase(), T("Spent").toUpperCase(), T("Balance").toUpperCase()]],
      body, columnStyles: { 0: { textColor: C.muted, cellWidth: 25 }, 1: { fontStyle: "bold" }, 2: { cellWidth: 30 }, 3: { halign: "right", textColor: C.good }, 4: { halign: "right" }, 5: { halign: "right", textColor: C.muted } },

      didParseCell: d => {
        base.didParseCell(d);
        if (d.section !== "body") return;
        if (d.column.index === 2 && d.row.index !== last) d.cell.text = [""]; // drawn as a rounded label below
        if (d.row.index === last) { d.cell.styles.fontStyle = "bold"; d.cell.styles.fillColor = [255, 255, 255]; d.cell.styles.textColor = d.column.index === 3 ? C.good : C.ink; }
      },
      didDrawCell: d => {
        base.didDrawCell(d);
        if (d.section === "body" && d.column.index === 2 && d.row.index !== last && d.cell.raw) {
          doc.setFont("Pop", "normal"); doc.setFontSize(7.2);
          let label = pdfText(d.cell.raw); while (doc.getTextWidth(label) > d.cell.width - 7 && label.length > 3) label = label.slice(0, -2) + "…";
          const w = doc.getTextWidth(label) + 4.4, cy = d.cell.y + d.cell.height / 2;
          doc.setFillColor(...C.soft); doc.roundedRect(d.cell.x + 1.4, cy - 2.4, w, 4.8, 2.4, 2.4, "F");
          doc.setTextColor(...C.chipText); doc.text(label, d.cell.x + 3.6, cy + 1.05);
        }
        if (d.section === "body" && d.row.index === last && d.column.index === 0) { doc.setDrawColor(...C.accent); doc.setLineWidth(0.5); doc.line(M, d.cell.y, W - M, d.cell.y); } } });
    y = doc.lastAutoTable.finalY + 8;
    if (y > 280) { doc.addPage(); y = M + 4; }
    doc.setFont("Pop", "normal"); doc.setFontSize(7.5); doc.setTextColor(...C.muted);
    txt(T("This statement was made by My Money from the entries you added. It is for your own records and is not a bank statement."), M, y);

    // page footers
    const n = doc.getNumberOfPages();
    for (let k = 1; k <= n; k++) {
      doc.setPage(k); doc.setFont("Pop", "normal"); doc.setFontSize(7.5); doc.setTextColor(...C.muted);
      txt("My Money · " + (name ? name + " · " : "") + period, M, 290);
      txt(T("Page") + " " + k + " " + T("of") + " " + n, W - M, 290, { align: "right" });
    }
    return { blob: doc.output("blob"), name: ("My-Money-statement-" + pdfText(period)).replace(/[^\w\-]+/g, "-").replace(/-+/g, "-").replace(/-$/, "") + ".pdf" };
  }

  // The statement sheet
  let stmP = "this";
  function stmSync() {
    document.querySelectorAll("#stmPeriod [data-p]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.p === stmP)));
    $("stmDates").classList.toggle("hidden", stmP !== "custom");
    const r = stmRange(stmP);
    $("stmInfo").textContent = r ? (r.label ? r.label + " · " : "") + longDate(r.s) + " – " + longDate(r.e) + " · " + plural(st.txs.filter(x => x.date >= r.s && x.date <= r.e).length) : "";
    $("stmErr").textContent = "";
  }
  function openStm() {
    stmP = "this"; const t = today();
    if (!$("stmFrom").value) { $("stmFrom").value = t.slice(0, 8) + "01"; $("stmTo").value = t; }
    stmSync(); $("stmOv").classList.add("open");
  }
  $("openStm").addEventListener("click", () => { $("setOv").classList.remove("open"); openStm(); });
  $("openStm2").addEventListener("click", openStm);
  $("stmCancel").addEventListener("click", () => $("stmOv").classList.remove("open"));
  $("stmOv").addEventListener("click", e => { if (e.target === $("stmOv")) $("stmOv").classList.remove("open"); });
  $("stmPeriod").addEventListener("click", e => { const b = e.target.closest("[data-p]"); if (!b) return; stmP = b.dataset.p; stmSync(); });
  ["stmFrom", "stmTo"].forEach(id => $(id).addEventListener("input", stmSync));
  $("stmGo").addEventListener("click", async () => {
    const r = stmRange(stmP);
    if (!r) { $("stmErr").textContent = T("Pick the first and last day, or tap one of the quick options."); return; }
    $("stmGo").disabled = true; $("stmGo").textContent = T("Making your PDF…");
    try {
      const { blob, name } = await makeStatement(r);
      const file = new File([blob], name, { type: "application/pdf" });
      $("stmOv").classList.remove("open");
      try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; } }
      catch (e) { if (e && e.name === "AbortError") return; }
      const url = URL.createObjectURL(file), a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 8000);
      toast(T("Saved") + " · " + name);
    } catch (err) {
      console.error(err);
      $("stmErr").textContent = /fetch|load|network/i.test(String(err && err.message || err)) ? netMsg() : T("Couldn't make the PDF. Try again.");
    } finally { $("stmGo").disabled = false; $("stmGo").textContent = T("Make PDF"); }
  });

  /* ---------- misc ---------- */
  $("prevM").addEventListener("click", () => { st.month = shiftMonth(st.month, -1); render(); });
  $("nextM").addEventListener("click", () => { st.month = shiftMonth(st.month, 1); render(); });
  document.querySelector(".seg").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return; st.filter = b.dataset.f;
    document.querySelectorAll(".seg button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); render();
  });
  $("search").addEventListener("input", e => { st.q = e.target.value; render(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { if ($("impOv").classList.contains("open")) $("impOv").classList.remove("open"); else if ($("itmOv").classList.contains("open")) closeItem(); else if ($("lstOv").classList.contains("open")) closeList(); else if ($("cpOv").classList.contains("open")) $("cpOv").classList.remove("open"); else if ($("trkOv").classList.contains("open")) closeTrk(); else if ($("addOv").classList.contains("open")) $("addOv").classList.remove("open"); else if ($("holdOv").classList.contains("open")) closeHold(); else if ($("budOv").classList.contains("open")) closeBudget(); else if ($("remOv").classList.contains("open")) $("remOv").classList.remove("open"); else if ($("planOv").classList.contains("open")) closePlan(); else if ($("rcptOv").classList.contains("open")) $("rcptOv").classList.remove("open"); else if ($("setOv").classList.contains("open")) closeSettings(); else if ($("entryOv").classList.contains("open")) closeEntry(); } });

  /* ---------- install tip ---------- */
  (function installTip() {
    const tip = $("installTip");
    const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    let hidden = false; try { hidden = localStorage.getItem("mm-install-hidden") === "1"; } catch (_) {}
    if (standalone || hidden) return;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const inApp = /FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|TikTok|GSA\//.test(ua);
    const shareIcon = '<svg class="share" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
    function place() {
      const slot = document.body.classList.contains("signedout") ? $("installSlotAuth") : $("installSlotHome");
      if (tip.parentNode !== slot) slot.appendChild(tip);
    }
    function show(html, withBtn) { $("installHow").innerHTML = html; $("installBtn").classList.toggle("hidden", !withBtn); tip.classList.remove("hidden"); place(); }
    if (ios) {
      show(inApp ? "Open this page in Safari first (tap ••• then Open in Safari), then tap " + shareIcon + " Share → Add to Home Screen."
        : "In Safari, tap " + shareIcon + " Share at the bottom, scroll down, then tap <b>Add to Home Screen</b>.", false);
    }
    let deferred = null;
    window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; show("Install it like an app, with its own icon.", true); });
    $("installBtn").addEventListener("click", async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch (_) {} deferred = null; tip.classList.add("hidden"); });
    $("installClose").addEventListener("click", () => { tip.classList.add("hidden"); try { localStorage.setItem("mm-install-hidden", "1"); } catch (_) {} });
    window.addEventListener("appinstalled", () => tip.classList.add("hidden"));
    new MutationObserver(place).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  })();

  render();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => { r.update().catch(() => {}); }).catch(() => {});
    // When a newer version takes over, reload once so the new screens appear.
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (reloaded) return; reloaded = true; if (!document.querySelector(".overlay.open")) location.reload(); });
  }
  // Installed apps stay open in the background, so check for a newer version each time the app comes back to the front.
  const myVersion = ((document.querySelector('link[href*="style.css"]') || {}).href || "").split("v=")[1] || "";
  let lastCheck = 0;
  async function checkForUpdate() {
    if (Date.now() - lastCheck < 60000 || !navigator.onLine) return;
    lastCheck = Date.now();
    try {
      const html = await fetch("index.html?check=" + Date.now(), { cache: "no-store" }).then(r => r.ok ? r.text() : "");
      const live = (html.match(/style\.css\?v=(\d+)/) || [])[1];
      if (live && myVersion && Number(live) > Number(myVersion) && !document.querySelector(".overlay.open")) location.reload();
    } catch (_) {}
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkForUpdate(); });
  setTimeout(checkForUpdate, 4000);

  /* ---------- welcome back: shown when someone returns after 30 minutes away ---------- */
  const AWAY = 30 * 60 * 1000;
  let wbT = null;
  const seenAt = () => { try { return Number(localStorage.getItem("mm-seen") || 0); } catch (_) { return 0; } };
  const markSeen = () => { try { localStorage.setItem("mm-seen", String(Date.now())); } catch (_) {} };
  // opts.first: a brand-new account ("Welcome"); otherwise "Welcome back".
  function welcomeBack(opts) {
    opts = opts || {};
    const k = knownUser(); let p = null;
    try { p = JSON.parse(localStorage.getItem("mm-pic") || "null"); } catch (_) {}
    const a = k.avatar.split("|");
    showPic($("wbPic"), p && p.src ? p : { src: avatarSrc(a[0], a[1]), img: false });
    $("wbWord").textContent = opts.first ? "Welcome" : "Welcome back";
    $("wbName").textContent = k.name || "";
    $("wbName").classList.toggle("hidden", !k.name);
    const h = new Date().getHours();
    $("wbWhen").textContent = opts.first ? "Let's get your money in order" :
      (h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening") + " · " + new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    const w = $("wback");
    w.classList.remove("hidden", "out", "play"); void w.offsetWidth; w.classList.add("play");
    markSeen();
    clearTimeout(wbT); wbT = setTimeout(wbClose, 5700);
  }
  function wbClose() {
    const w = $("wback"); clearTimeout(wbT);
    if (w.classList.contains("hidden") || w.classList.contains("out")) return;
    w.classList.add("out"); setTimeout(() => { if (w.classList.contains("out")) w.classList.add("hidden"); }, 780);
  }
  $("wback").addEventListener("click", wbClose);
  const dueWelcome = () => !!storedUser() && Date.now() - seenAt() >= AWAY;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") markSeen();
    else if (dueWelcome()) welcomeBack();
  });
  window.addEventListener("pagehide", markSeen);
  if (dueWelcome()) welcomeBack(); else markSeen();
  if (storedUser()) { const c = (() => { try { return JSON.parse(localStorage.getItem("mm-lock") || "null"); } catch (_) { return null; } })(); if (c && c.uid === storedUser().id) {
    // Locks set up before this change waited 1 minute; they now wait 5 minutes like new ones. People can still pick another time.
    if (!c.v) { if (c.after === 60) c.after = 300; c.v = 2; try { localStorage.setItem("mm-lock", JSON.stringify(c)); } catch (_) {} }
    if (Date.now() - Number(localStorage.getItem("mm-lastuse") || 0) >= (c.after || 0) * 1000) showLock("unlock");
  } }
  appReady = true;
})();
