// LontonHanoi on-tour Telegram bot. Runs on Cloudflare Workers (this file) or
// Vercel (../../api/bot/[action].mjs wraps this file and stores data in Upstash Redis).
//
// Flow: the web app's "Send to Telegram" button opens  <worker>/p#<tour snapshot>.
// That page stores the snapshot under a short code and offers  t.me/<bot>?start=<code>.
// The bot then runs the tour in that chat: one card per stop with Done / Skip /
// Directions buttons, a pinned progress message, and distance from a shared location.
//
// Bindings (wrangler.toml): Durable Object ROOM (one per chat, one per pushed tour).  Secrets: BOT_TOKEN, WEBHOOK_SECRET.
// Variable: BOT_USERNAME (without @).

const PUSH_TTL = 2 * 24 * 3600;      // a pushed tour can be opened for 2 days
const CHAT_TTL = 7 * 24 * 3600;      // a running tour is kept 7 days after the last action
const MAX_BODY = 24 * 1024;
const MAX_STOPS = 40;
const WALKF = 1.3, WALKKMH = 4.5, ARRIVE_M = 60;

export default {
  async fetch(req, env) {
    // Routes go by the last part of the path, so the bot works at a site's root
    // (Cloudflare: /p) or in a folder (Vercel: /api/bot/p).
    const url = new URL(req.url), at = url.pathname.split("/").pop();
    try {
      if (req.method === "OPTIONS") return new Response(null, { headers: cors() });
      if (at === "p" && req.method === "GET") return pushPage(env);
      if (at === "push" && req.method === "POST") return await apiPush(req, env);
      if (at === "tg" && req.method === "POST") return await webhook(req, env);
      if (at === "setup" && req.method === "GET") return await setup(url, env);
      if (url.pathname === "/") return new Response("LontonHanoi bot is running.", { headers: { "content-type": "text/plain; charset=utf-8" } });
      return new Response("Not found", { status: 404 });
    } catch (e) {
      console.error(e && e.stack || e);
      // Always answer Telegram with 200, or it retries the same update forever.
      if (at === "tg") return new Response("ok");
      return new Response("Error", { status: 500 });
    }
  },
};

/* ---------------- text ---------------- */

const TXT = {
  vi: {
    welcome: "Chào bạn! Đây là bot đi tour của LontonHanoi.\n\nMở app LontonHanoi, vào <b>Đang đi</b> và bấm <b>Gửi lên Telegram</b> để đưa tour hiện tại vào đây.",
    expired: "Liên kết này đã hết hạn hoặc không tồn tại. Bấm <b>Gửi lên Telegram</b> trong app để gửi lại.",
    loaded: (t, n, st) => `🛵 <b>${t}</b>\n${n} điểm · bắt đầu ${st}\n\nBấm <b>✅ Xong</b> khi ăn xong mỗi điểm. Gửi vị trí (📎 → Vị trí, có thể chia sẻ trực tiếp) để bot báo còn bao xa.`,
    stop: "Điểm", of: "/", stay: "dừng", min: "phút", walk: "Đi bộ", ride: "Nên đi xe", fromPrev: "từ điểm trước",
    done: "✅ Xong", skip: "⏭ Bỏ qua", dir: "🧭 Chỉ đường", list: "📋 Lịch trình", next: "➡️ Điểm tiếp theo",
    doneMark: "✅ Đã xong", skipMark: "⏭ Đã bỏ qua",
    progress: "Tiến độ", fullness: "Độ no", nextUp: "Tiếp theo", allDone: "Đã đi hết các điểm",
    lv: ["Còn đói", "Vừa bụng", "Khá no"],
    finish: (t, n) => `🎉 Hoàn thành <b>${t}</b>! Đã đi ${n} điểm. Cảm ơn bạn đã đi cùng LontonHanoi.`,
    away: (d, w, name) => `📍 Bạn cách <b>${name}</b> khoảng ${d} · ${w}.`,
    arrived: (name) => `📍 Có vẻ bạn đã tới <b>${name}</b>. Ăn xong thì bấm ✅ nhé.`,
    noTour: "Chưa có tour nào đang chạy ở đây. Bấm <b>Gửi lên Telegram</b> trong app LontonHanoi.",
    stopped: "Đã kết thúc tour trong chat này.",
    listTitle: "📋 <b>Lịch trình</b> — chạm để đánh dấu",
    langSet: "Đã chuyển sang tiếng Việt.",
    nearly: "đi bộ", noAddr: "Hà Nội",
  },
  en: {
    welcome: "Hi! This is the LontonHanoi on-tour bot.\n\nOpen the LontonHanoi app, go to <b>On tour</b> and tap <b>Send to Telegram</b> to bring your current tour here.",
    expired: "This link has expired or doesn't exist. Tap <b>Send to Telegram</b> in the app to send it again.",
    loaded: (t, n, st) => `🛵 <b>${t}</b>\n${n} stops · starts ${st}\n\nTap <b>✅ Done</b> after each stop. Share your location (📎 → Location, live works too) and the bot tells you how far the next stop is.`,
    stop: "Stop", of: "/", stay: "stay", min: "min", walk: "Walk", ride: "Take a ride", fromPrev: "from the previous stop",
    done: "✅ Done", skip: "⏭ Skip", dir: "🧭 Directions", list: "📋 Itinerary", next: "➡️ Next stop",
    doneMark: "✅ Done", skipMark: "⏭ Skipped",
    progress: "Progress", fullness: "Fullness", nextUp: "Next", allDone: "All stops visited",
    lv: ["Still hungry", "Comfortably full", "Pretty full"],
    finish: (t, n) => `🎉 You finished <b>${t}</b>! ${n} stops visited. Thanks for touring with LontonHanoi.`,
    away: (d, w, name) => `📍 You're about ${d} from <b>${name}</b> · ${w}.`,
    arrived: (name) => `📍 Looks like you've reached <b>${name}</b>. Tap ✅ when you're done eating.`,
    noTour: "No tour is running in this chat. Tap <b>Send to Telegram</b> in the LontonHanoi app.",
    stopped: "Tour ended in this chat.",
    listTitle: "📋 <b>Itinerary</b> — tap to tick off",
    langSet: "Switched to English.",
    nearly: "walk", noAddr: "Hanoi",
  },
};
const L = st => TXT[st && st.lang === "en" ? "en" : "vi"];

/* ---------------- helpers ---------------- */

const esc = s => String(s ?? "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const cors = () => ({ "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type" });
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", ...cors() } });

function hav(a, b) {
  const R = 6371000, t = x => x * Math.PI / 180;
  const dl = t(b.la - a.la), dn = t(b.lo - a.lo);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(t(a.la)) * Math.cos(t(b.la)) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const distTxt = (m, lang) => m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1).replace(".", lang === "en" ? "." : ",") + " km";
const dirUrl = s => `https://www.google.com/maps/dir/?api=1&destination=${s.la},${s.lo}&travelmode=walking`;

function code() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789", b = new Uint8Array(10);
  crypto.getRandomValues(b);
  return [...b].map(x => a[x % a.length]).join("");
}

const num = (x, lo, hi) => typeof x === "number" && isFinite(x) && x >= lo && x <= hi;
const str = (x, n) => typeof x === "string" ? x.slice(0, n) : "";

// Keep only known fields, with sane types and lengths.
function cleanSnapshot(o) {
  if (!o || typeof o !== "object" || !Array.isArray(o.s) || !o.s.length || o.s.length > MAX_STOPS) return null;
  const s = [];
  for (const x of o.s) {
    if (!x || !num(x.la, -90, 90) || !num(x.lo, -180, 180)) return null;
    s.push({
      n: str(x.n, 120) || "?", ne: str(x.ne, 160), la: x.la, lo: x.lo, a: str(x.a, 200),
      k: str(x.k, 80), p: str(x.p, 60), m: num(x.m, 0, 600) ? Math.round(x.m) : 0, no: str(x.no, 200),
      ic: str(x.ic, 8), tm: str(x.tm, 5), f: num(x.f, 0, 10) ? x.f : 0, dn: !!x.dn,
      lm: num(x.lm, 0, 1e6) ? Math.round(x.lm) : null, lmin: num(x.lmin, 0, 1000) ? Math.round(x.lmin) : null, lr: !!x.lr,
    });
  }
  return { v: 1, lang: o.l === "en" ? "en" : "vi", t: str(o.t, 100) || "LontonHanoi tour", st: str(o.st, 5), s };
}

/* ---------------- push (from the web app) ---------------- */

async function apiPush(req, env) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: "too_large" }, 413);
  let o; try { o = JSON.parse(raw); } catch { return json({ error: "bad_json" }, 400); }
  const snap = cleanSnapshot(o);
  if (!snap) return json({ error: "bad_tour" }, 400);
  const c = code();
  await room(env, "p:" + c).fetch("https://room/tour", { method: "PUT", body: JSON.stringify(snap) });
  const bot = env.BOT_USERNAME;
  return json({ code: c, chat: `https://t.me/${bot}?start=${c}`, group: `https://t.me/${bot}?startgroup=${c}` });
}

function pushPage(env) {
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>LontonHanoi → Telegram</title>
<style>
body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;background:#FFF7F2;color:#1d1d1f;display:grid;min-height:100vh;place-items:center}
main{background:#fff;border:1px solid #f0e3da;border-radius:20px;padding:28px;max-width:380px;width:calc(100% - 40px);box-shadow:0 10px 30px rgba(245,82,0,.08)}
h1{font-size:20px;margin:0 0 6px}p{margin:0 0 18px;color:#6b6b70}
a.b{display:block;text-align:center;text-decoration:none;font-weight:600;border-radius:12px;padding:13px;margin-top:10px}
.p{background:#F55200;color:#fff}.s{background:#FFF1E8;color:#B83D00}
.err{color:#C62828}
</style></head><body><main>
<h1 id="h">Đang gửi tour…</h1><p id="d">Chờ một chút.</p><div id="b"></div>
</main><script>
(function(){
var T={vi:{h:"Tour đã sẵn sàng",d:"Mở trong Telegram để bắt đầu. Liên kết dùng được trong 2 ngày.",c:"Mở trong chat của tôi",g:"Gửi vào một nhóm",e:"Không gửi được tour. Quay lại app và thử lại."},
en:{h:"Your tour is ready",d:"Open it in Telegram to start. The link works for 2 days.",c:"Open in my chat",g:"Send to a group",e:"Couldn't send the tour. Go back to the app and try again."}};
var lang="vi",h=document.getElementById("h"),d=document.getElementById("d"),b=document.getElementById("b");
function fail(){h.textContent=T[lang].e;h.className="err";d.textContent="";}
try{
  var raw=location.hash.slice(1);history.replaceState(null,"",location.pathname);
  var bin=atob(raw.replace(/-/g,"+").replace(/_/g,"/")),bytes=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  var txt=new TextDecoder().decode(bytes),o=JSON.parse(txt);if(o.l==="en"){lang="en";document.documentElement.lang="en";}
  fetch("push",{method:"POST",headers:{"content-type":"application/json"},body:txt}).then(function(r){return r.json();}).then(function(j){
    if(!j.code)return fail();
    h.textContent=T[lang].h;d.textContent=T[lang].d;
    function a(href,cls,label){var e=document.createElement("a");e.href=href;e.className="b "+cls;e.textContent=label;b.appendChild(e);}
    a(j.chat,"p",T[lang].c);a(j.group,"s",T[lang].g);
  }).catch(fail);
}catch(e){fail();}
})();
</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}

/* ---------------- Telegram API ---------------- */

async function tg(env, method, body) {
  const r = await fetch(`${env.TG_API || "https://api.telegram.org"}/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) console.warn(method, j.description);
  return j.result;
}
const say = (env, chat, text, extra = {}) => tg(env, "sendMessage", { chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra });

async function setup(url, env) {
  if (!env.WEBHOOK_SECRET || url.searchParams.get("key") !== env.WEBHOOK_SECRET) return new Response("Forbidden", { status: 403 });
  const hook = await tg(env, "setWebhook", {
    url: new URL("tg", url).href.split("?")[0], secret_token: env.WEBHOOK_SECRET,
    allowed_updates: ["message", "edited_message", "callback_query"], drop_pending_updates: true,
  });
  for (const [lang, t] of [["vi", TXT.vi], ["en", TXT.en]]) {
    await tg(env, "setMyCommands", {
      language_code: lang === "vi" ? "vi" : undefined,
      commands: [
        { command: "tour", description: lang === "vi" ? "Xem tiến độ và điểm tiếp theo" : "Progress and next stop" },
        { command: "list", description: lang === "vi" ? "Lịch trình, đánh dấu điểm" : "Itinerary, tick off stops" },
        { command: "lang", description: lang === "vi" ? "Đổi tiếng Việt / English" : "Switch English / Vietnamese" },
        { command: "end", description: lang === "vi" ? "Kết thúc tour trong chat này" : "End the tour in this chat" },
      ],
    });
  }
  return new Response(hook === true ? "Webhook set. Your bot is ready." : "Could not set the webhook — check BOT_TOKEN.", { headers: { "content-type": "text/plain; charset=utf-8" } });
}

/* ---------------- chat state ---------------- */

// Each chat is one Room, so its taps are handled strictly one after another and a
// quick double tap or two people tapping in a group can't overwrite each other.
// A pushed tour waits in its own Room until someone opens the link.
const room = (env, name) => env.ROOM.get(env.ROOM.idFromName(name));

export class Room {
  constructor(ctx, env) { this.store = ctx.storage; this.env = { ...env, STORE: ctx.storage }; this.queue = Promise.resolve(); }

  async fetch(req) {
    if (req.method === "PUT") {
      await this.store.put("tour", await req.json());
      await this.store.setAlarm(Date.now() + PUSH_TTL * 1000);
      return new Response("ok");
    }
    if (req.method === "GET") return Response.json((await this.store.get("tour")) || null);
    const u = await req.json();
    const run = this.queue.then(() => this.update(u));
    this.queue = run.catch(e => console.error(e && e.stack || e));
    await this.queue;
    return new Response("ok");
  }

  async update(u) {
    // Telegram re-sends an update when an answer was slow; do each one once.
    // Updates may arrive out of order, so remember which ones were seen, not just the newest.
    if (u.update_id && !(u.edited_message && u.edited_message.location)) {
      const seen = (await this.store.get("seen")) || [];
      if (seen.includes(u.update_id)) return;
      await this.store.put("seen", [...seen, u.update_id].slice(-50));
    }
    if (u.callback_query) await onCallback(this.env, u.callback_query);
    else if (u.message) await onMessage(this.env, u.message, false);
    else if (u.edited_message) await onMessage(this.env, u.edited_message, true);
  }

  async alarm() { await this.store.deleteAll(); }
}

const getState = async env => (await env.STORE.get("state")) || null;
const putState = async (env, chat, st) => { await env.STORE.put("state", st); await env.STORE.setAlarm(Date.now() + CHAT_TTL * 1000); };

// mark: 0 = to do, 1 = done, 2 = skipped
const nextIdx = st => st.mark.findIndex(m => !m);
const doneCount = st => st.mark.filter(m => m).length;

function fullness(st) {
  const f = st.tour.s.reduce((a, s, i) => a + (st.mark[i] === 1 ? s.f : 0), 0), x = Math.min(10, Math.round(f));
  return { x, lvl: x >= 8 ? 2 : x >= 4 ? 1 : 0 };
}

function progressText(st) {
  const t = L(st), n = st.tour.s.length, d = doneCount(st), fu = fullness(st), ni = nextIdx(st);
  const bar = st.mark.map(m => m === 1 ? "🟧" : m === 2 ? "▫️" : "⬜").join("");
  return `🛵 <b>${esc(st.tour.t)}</b>\n${bar}\n<b>${t.progress}:</b> ${d}/${n}\n<b>${t.fullness}:</b> ${t.lv[fu.lvl]} (${fu.x}/10)\n` +
    (ni >= 0 ? `<b>${t.nextUp}:</b> ${esc(st.tour.s[ni].ic)} ${esc(st.tour.s[ni].n)}` : `<b>${t.allDone}</b> 🎉`);
}

function stopText(st, i) {
  const t = L(st), s = st.tour.s[i], n = st.tour.s.length, lines = [];
  lines.push(`<b>${t.stop} ${i + 1}${t.of}${n}</b>${s.tm ? " · " + esc(s.tm) : ""}`);
  lines.push(`${esc(s.ic)} <b>${esc(s.n)}</b>`);
  if (s.ne && st.lang === "en") lines.push(`<i>${esc(s.ne)}</i>`);
  const meta = [s.k, s.p, s.m ? `${t.stay} ~${s.m} ${t.min}` : ""].filter(Boolean).map(esc).join(" · ");
  if (meta) lines.push(meta);
  if (s.no) lines.push(`📝 ${esc(s.no)}`);
  if (i > 0 && s.lm != null) lines.push(s.lr ? `🛵 ${t.ride} · ${distTxt(s.lm, st.lang)} ${t.fromPrev}` : `🚶 ${t.walk} ${distTxt(s.lm, st.lang)}${s.lmin != null ? ` · ${s.lmin} ${t.min}` : ""} ${t.fromPrev}`);
  return lines.join("\n");
}

const stopKb = (st, i) => {
  const t = L(st), s = st.tour.s[i];
  return { inline_keyboard: [[{ text: t.done, callback_data: "d:" + i }, { text: t.skip, callback_data: "s:" + i }], [{ text: t.dir, url: dirUrl(s) }, { text: t.list, callback_data: "l" }]] };
};

function listKb(st) {
  const rows = st.tour.s.map((s, i) => [{ text: `${st.mark[i] === 1 ? "✅" : st.mark[i] === 2 ? "⏭" : "⬜"} ${i + 1}. ${s.n}`.slice(0, 60), callback_data: "t:" + i }]);
  rows.push([{ text: L(st).next, callback_data: "n" }]);
  return { inline_keyboard: rows };
}

async function sendStop(env, chat, st, i) {
  const s = st.tour.s[i];
  await tg(env, "sendVenue", { chat_id: chat, latitude: s.la, longitude: s.lo, title: `${s.ic ? s.ic + " " : ""}${s.n}`.slice(0, 100), address: (s.a || s.ne || s.k || L(st).noAddr).slice(0, 100) });
  const m = await say(env, chat, stopText(st, i), { reply_markup: stopKb(st, i) });
  if (m) st.cards[i] = m.message_id;
}

async function refreshPin(env, chat, st) {
  if (st.pin) {
    await tg(env, "editMessageText", { chat_id: chat, message_id: st.pin, text: progressText(st), parse_mode: "HTML" });
  }
}

async function goNext(env, chat, st) {
  const ni = nextIdx(st);
  if (ni >= 0) { st.arrived = null; await sendStop(env, chat, st, ni); }
  else if (!st.finished) { st.finished = true; await say(env, chat, L(st).finish(esc(st.tour.t), st.mark.filter(m => m === 1).length)); }
}

/* ---------------- webhook ---------------- */

async function webhook(req, env) {
  if (req.headers.get("x-telegram-bot-api-secret-token") !== env.WEBHOOK_SECRET) return new Response("Forbidden", { status: 403 });
  const u = await req.json();
  const m = u.message || u.edited_message || (u.callback_query && u.callback_query.message);
  if (m && m.chat) await room(env, "c:" + m.chat.id).fetch("https://room/update", { method: "POST", body: JSON.stringify(u) });
  return new Response("ok");
}

async function onMessage(env, msg, edited) {
  const chat = msg.chat.id;
  if (msg.location) return onLocation(env, chat, msg.location, edited);
  if (edited || !msg.text) return;
  const [cmd0, arg] = msg.text.trim().split(/\s+/, 2), cmd = cmd0.split("@")[0].toLowerCase();
  let st = await getState(env, chat);

  if (cmd === "/start") {
    if (!arg) return say(env, chat, L(st).welcome);
    const tour = /^[A-Za-z0-9]{10}$/.test(arg) ? await (await room(env, "p:" + arg).fetch("https://room/tour")).json() : null;
    if (!tour) return say(env, chat, L(st).expired);
    st = { tour, lang: tour.lang, mark: tour.s.map(s => s.dn ? 1 : 0), cards: {}, pin: null, arrived: null, finished: false };
    await say(env, chat, L(st).loaded(esc(tour.t), tour.s.length, esc(tour.st || tour.s[0].tm || "")));
    const pm = await say(env, chat, progressText(st));
    if (pm) { st.pin = pm.message_id; await tg(env, "pinChatMessage", { chat_id: chat, message_id: pm.message_id, disable_notification: true }); }
    await goNext(env, chat, st);
    return putState(env, chat, st);
  }
  if (cmd === "/lang") {
    if (!st) return say(env, chat, TXT.en.noTour);
    st.lang = st.lang === "en" ? "vi" : "en";
    await say(env, chat, L(st).langSet);
    await refreshPin(env, chat, st);
    return putState(env, chat, st);
  }
  if (!st) { if (cmd.startsWith("/")) await say(env, chat, TXT.vi.noTour + "\n\n" + TXT.en.noTour); return; }
  if (cmd === "/tour") {
    await say(env, chat, progressText(st));
    const ni = nextIdx(st);
    if (ni >= 0) await sendStop(env, chat, st, ni);
    return putState(env, chat, st);
  }
  if (cmd === "/list") return say(env, chat, L(st).listTitle, { reply_markup: listKb(st) });
  if (cmd === "/end") {
    await env.STORE.delete("state");
    if (st.pin) await tg(env, "unpinChatMessage", { chat_id: chat, message_id: st.pin });
    return say(env, chat, L(st).stopped);
  }
}

async function onCallback(env, q) {
  const chat = q.message && q.message.chat.id, mid = q.message && q.message.message_id;
  const st = chat != null ? await getState(env, chat) : null;
  if (!st) return tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: "—" });
  const [act, is] = String(q.data || "").split(":"), i = Number(is);
  const t = L(st), valid = Number.isInteger(i) && i >= 0 && i < st.tour.s.length;

  const ack = tg(env, "answerCallbackQuery", { callback_query_id: q.id });   // stop the button spinning right away
  if ((act === "d" || act === "s") && valid) {
    if (st.mark[i]) return ack;                  // already handled (double tap or old card)
    st.mark[i] = act === "d" ? 1 : 2;
    await putState(env, chat, st);               // keep the tick even if Telegram fails below
    const card = st.cards[i] || mid;
    await Promise.all([ack, refreshPin(env, chat, st),
      tg(env, "editMessageText", { chat_id: chat, message_id: card, text: stopText(st, i) + "\n\n" + (act === "d" ? t.doneMark : t.skipMark), parse_mode: "HTML", disable_web_page_preview: true }),
      card !== mid && tg(env, "editMessageReplyMarkup", { chat_id: chat, message_id: mid, reply_markup: { inline_keyboard: [] } })]);
    await goNext(env, chat, st);
  } else if (act === "t" && valid) {
    st.mark[i] = st.mark[i] ? 0 : 1;
    if (nextIdx(st) >= 0) st.finished = false;
    await Promise.all([ack, refreshPin(env, chat, st), tg(env, "editMessageReplyMarkup", { chat_id: chat, message_id: mid, reply_markup: listKb(st) })]);
  } else if (act === "l") {
    return Promise.all([ack, say(env, chat, t.listTitle, { reply_markup: listKb(st) })]);
  } else if (act === "n") {
    await ack;
    await goNext(env, chat, st);
  } else return ack;
  return putState(env, chat, st);
}

async function onLocation(env, chat, loc, edited) {
  const st = await getState(env, chat);
  if (!st) return edited ? undefined : say(env, chat, TXT.vi.noTour + "\n\n" + TXT.en.noTour);
  const ni = nextIdx(st);
  if (ni < 0) return;
  const s = st.tour.s[ni], t = L(st), m = hav({ la: loc.latitude, lo: loc.longitude }, s) * WALKF;
  if (m <= ARRIVE_M) {
    if (st.arrived === ni) return;           // say it once per stop
    st.arrived = ni;
    await say(env, chat, t.arrived(esc(s.n)), { reply_markup: { inline_keyboard: [[{ text: t.done, callback_data: "d:" + ni }]] } });
    return putState(env, chat, st);
  }
  if (edited) return;                         // live-location updates: only the arrival note
  const w = m > 1800 ? t.ride : `${t.nearly} ~${Math.max(1, Math.round(m / 1000 / WALKKMH * 60))} ${t.min}`;
  return say(env, chat, t.away(distTxt(m, st.lang), w, esc(s.n)), { reply_markup: { inline_keyboard: [[{ text: t.dir, url: dirUrl(s) }]] } });
}

export const _test = { cleanSnapshot, progressText, stopText, fullness };
