// Shared handover store: one Redis hash, field = handover id, value = handover JSON.
const { redis, readToken } = require('./_lib');

const KEY = 'handovers';
const MAX_BYTES = 200_000;

module.exports = async (req, res) => {
  const user = readToken(req);
  if (!user) return res.status(401).json({ message: 'Please sign in again.' });

  try {
    if (req.method === 'GET') {
      const flat = (await redis('HGETALL', KEY)) || [];
      const rows = [];
      for (let i = 1; i < flat.length; i += 2) { try { rows.push(JSON.parse(flat[i])); } catch {} }
      rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
      return res.json(rows);
    }

    if (req.method === 'PUT') {
      const h = req.body;
      if (!h || typeof h.id !== 'string' || !/^[\w-]{8,64}$/.test(h.id) || !Array.isArray(h.modules) || !Array.isArray(h.stakeholders))
        return res.status(400).json({ message: 'Invalid handover' });
      const saved = { ...h, updatedAt: new Date().toISOString(), updatedBy: user.name || user.mobile };
      const json = JSON.stringify(saved);
      if (json.length > MAX_BYTES) return res.status(413).json({ message: 'Handover is too large' });
      await redis('HSET', KEY, h.id, json);
      return res.json({ updatedAt: saved.updatedAt, updatedBy: saved.updatedBy });
    }

    if (req.method === 'DELETE') {
      const id = String(req.query.id || '');
      if (!/^[\w-]{8,64}$/.test(id)) return res.status(400).json({ message: 'Invalid id' });
      await redis('HDEL', KEY, id);
      return res.json({ ok: true });
    }

    return res.status(405).json({ message: 'Method not allowed' });
  } catch (e) {
    return res.status(500).json({ message: e.message });
  }
};
