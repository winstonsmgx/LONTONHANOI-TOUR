// Vercel entry point for the Telegram bot: /api/bot/p, /push, /tg and /setup.
// The bot itself is telegram-bot/src/worker.js; this file only supplies storage
// (Upstash Redis) and makes sure one chat's taps are handled one at a time.
import worker, { Room } from "../../telegram-bot/src/worker.js";

const WAITING = 2 * 24 * 3600, RUNNING = 7 * 24 * 3600, LOCK_MS = 30000;
const env = process.env;
const REDIS_URL = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;

async function redis(...cmd) {
  const r = await fetch(REDIS_URL, { method: "POST", headers: { authorization: `Bearer ${REDIS_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error("Redis: " + j.error);
  return j.result;
}

const storage = name => ({
  get: async k => { const v = await redis("GET", `lonton:${name}:${k}`); return v ? JSON.parse(v) : undefined; },
  put: (k, v) => redis("SET", `lonton:${name}:${k}`, JSON.stringify(v), "EX", k === "tour" ? WAITING : RUNNING),
  delete: k => redis("DEL", `lonton:${name}:${k}`),
  setAlarm: async () => {},            // Redis expires the keys by itself
});

const UNLOCK = 'if redis.call("get",KEYS[1])==ARGV[1] then return redis.call("del",KEYS[1]) end return 0';
async function locked(name, fn) {
  const key = `lonton:${name}:lock`, me = crypto.randomUUID(), until = Date.now() + LOCK_MS;
  while (!(await redis("SET", key, me, "NX", "PX", LOCK_MS))) {
    if (Date.now() > until) throw new Error("busy");
    await new Promise(r => setTimeout(r, 120 + Math.random() * 120));
  }
  try { return await fn(); } finally { await redis("EVAL", UNLOCK, 1, key, me); }
}

const bot = {
  BOT_TOKEN: env.BOT_TOKEN, WEBHOOK_SECRET: env.WEBHOOK_SECRET, BOT_USERNAME: env.BOT_USERNAME, TG_API: env.TG_API,
  ROOM: {
    idFromName: n => n,
    get: name => ({
      fetch(url, init) {
        const run = () => new Room({ storage: storage(name) }, bot).fetch(new Request(url, init));
        return init && init.method === "POST" ? locked(name, run) : run();
      },
    }),
  },
};

async function handle(req) {
  const missing = ["BOT_TOKEN", "WEBHOOK_SECRET", "BOT_USERNAME"].filter(k => !env[k]);
  if (!REDIS_URL || !REDIS_TOKEN) missing.push("Upstash Redis (KV_REST_API_URL, KV_REST_API_TOKEN)");
  if (missing.length) return new Response("Missing settings: " + missing.join(", "), { status: 500 });
  return worker.fetch(req, bot);
}
export const GET = handle, POST = handle, OPTIONS = handle;
