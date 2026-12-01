// api/img.js
// Tidewire image proxy: streams a remote image without storing it.
// Only https images are proxied. Private and local addresses are refused.
// Vercel Node.js function. No dependencies.

const TIMEOUT_MS = 8000;
const MAX_BYTES = 5 * 1024 * 1024;

function isPrivateHost(hostname) {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '::1' || h.startsWith('[')) return true;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.status(405).end(); return; }
  let target;
  try { target = new URL(String((req.query && req.query.u) || '')); } catch (e) { target = null; }
  if (!target || target.protocol !== 'https:' || isPrivateHost(target.hostname)) {
    res.status(400).end('Bad image address');
    return;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(target.href, {
      headers: { 'user-agent': 'Tidewire/2.0 (image proxy)', accept: 'image/*' },
      signal: ctrl.signal
    });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/')) { res.status(404).end(); return; }
    const declared = Number(r.headers.get('content-length') || 0);
    if (declared > MAX_BYTES) { res.status(413).end(); return; }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX_BYTES) { res.status(413).end(); return; }
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    res.status(200).end(buf);
  } catch (e) {
    res.status(404).end();
  } finally {
    clearTimeout(timer);
  }
};
