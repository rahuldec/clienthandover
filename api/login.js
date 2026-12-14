// Same ERP staff login as odmom (src/lib/erp-auth.functions.ts), proxied server-side.
const { issueToken } = require('./_lib');
const ERP_API = 'https://admission-api.odpay.in/api';
const ERP_BASE = 'https://admission-api.odpay.in';

function nameFromJwt(token) {
  try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString('utf-8')).name || null; }
  catch { return null; }
}

function signedIn(res, mobile, name) {
  name = name || `+91 ${mobile}`;
  return res.json({ name, token: issueToken({ mobile, name }) });
}

async function erp(url, init) {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, json };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ message: 'Method not allowed' });
  const { action, mobile, password, otp } = req.body || {};
  if (!/^\d{10}$/.test(mobile || '')) return res.status(400).json({ message: 'Enter a valid 10-digit mobile number' });

  try {
    if (action === 'password') {
      if (!password) return res.status(400).json({ message: 'Password is required' });
      const r = await erp(`${ERP_BASE}/loginV2`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mobile, password }),
      });
      if (!r.ok) return res.status(401).json({ message: r.json.message || 'Invalid mobile number or password' });
      return signedIn(res, mobile, nameFromJwt(r.json.token) || r.json.name);
    }
    if (action === 'send-otp') {
      const r = await erp(`${ERP_API}/sendLogin/otp?${new URLSearchParams({ mobile })}`);
      if (!r.ok) return res.status(400).json({ message: r.json.message || 'Failed to send OTP' });
      return res.json({ ok: true });
    }
    if (action === 'verify-otp') {
      if (!/^\d{4,6}$/.test(otp || '')) return res.status(400).json({ message: 'Enter the OTP sent to your mobile' });
      const r = await erp(`${ERP_API}/verify/otp?${new URLSearchParams({ mobile, otp, source: 'erp' })}`);
      if (!r.ok) return res.status(401).json({ message: r.json.message || 'Invalid or expired OTP' });
      return signedIn(res, mobile, r.json.name || nameFromJwt(r.json.token));
    }
    return res.status(400).json({ message: 'Unknown action' });
  } catch (e) {
    if (/Storage/.test(e.message)) return res.status(500).json({ message: e.message });
    return res.status(502).json({ message: 'Could not reach the login server. Try again.' });
  }
};
