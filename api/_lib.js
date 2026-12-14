// Shared server helpers (underscore prefix: Vercel does not expose this file as a route).
const crypto = require('crypto');

// Vercel's Upstash Redis integration injects one of these pairs.
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
// shortcut: signing key reuses the server-only Redis token so no extra env var is needed; set AUTH_SECRET to rotate sessions independently.
const SECRET = process.env.AUTH_SECRET || REDIS_TOKEN;
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

async function redis(...command) {
  if (!REDIS_URL || !REDIS_TOKEN) throw new Error('Storage is not connected. Add Upstash Redis to this Vercel project.');
  const res = await fetch(REDIS_URL, {
    method: 'POST', headers: { Authorization: `Bearer ${REDIS_TOKEN}` }, body: JSON.stringify(command),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(json.error || `Storage error ${res.status}`);
  return json.result;
}

const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');

function issueToken(user) {
  if (!SECRET) throw new Error('Storage is not connected. Add Upstash Redis to this Vercel project.');
  const body = Buffer.from(JSON.stringify({ ...user, exp: Date.now() + TTL_MS })).toString('base64url');
  return `${body}.${sign(body)}`;
}

function readToken(req) {
  const [body, sig] = (req.headers.authorization || '').replace(/^Bearer /, '').split('.');
  if (!SECRET || !body || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(body));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const u = JSON.parse(Buffer.from(body, 'base64url').toString()); return u.exp > Date.now() ? u : null; }
  catch { return null; }
}

module.exports = { redis, issueToken, readToken };
