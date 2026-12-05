// Tidewire feed health: for the moderation page only. Checks each active outlet feed and reports
// the newest item date, so admins can spot feeds that stopped updating.
// Only the admin accounts (table admins) may call it. Reads SUPABASE_SECRET_KEY on the server only.

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = 'https://wxpgbvkhmpouqsxiyeiq.supabase.co';
const TIMEOUT_MS = 8000;

function newestDate(xml) {
  const dates = [];
  const re = /<(pubDate|published|updated|dc:date)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const t = Date.parse(String(m[2]).replace(/<!\[CDATA\[|\]\]>/g, '').trim());
    if (Number.isFinite(t)) dates.push(t);
  }
  return dates.length ? Math.max(...dates) : 0;
}

async function check(o) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(o.feed_url, { headers: { 'user-agent': 'Tidewire/2.0 (feed check)', accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8' }, signal: ctrl.signal });
    if (!r.ok) return { id: o.id, name: o.name, feed_url: o.feed_url, last: null, status: 'error ' + r.status };
    const xml = (await r.text()).slice(0, 2000000);
    const t = newestDate(xml);
    return { id: o.id, name: o.name, feed_url: o.feed_url, last: t ? new Date(t).toISOString() : null, status: t ? 'ok' : 'no dates' };
  } catch (e) {
    return { id: o.id, name: o.name, feed_url: o.feed_url, last: null, status: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).end(JSON.stringify({ error: 'Method not allowed' }));

  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!key) return res.status(500).end(JSON.stringify({ error: 'Not configured.' }));

  const auth = String((req.headers && req.headers.authorization) || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return res.status(401).end(JSON.stringify({ error: 'Sign in first.' }));

  const admin = createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData } = await admin.auth.getUser(token);
  const user = userData && userData.user;
  if (!user) return res.status(401).end(JSON.stringify({ error: 'Sign in first.' }));
  const { data: isAdmin } = await admin.from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (!isAdmin) return res.status(403).end(JSON.stringify({ error: 'Not allowed.' }));

  const { data: outlets, error } = await admin.from('outlets').select('id,name,feed_url').eq('active', true);
  if (error) return res.status(500).end(JSON.stringify({ error: 'Could not load outlets.' }));

  const results = await Promise.all((outlets || []).map(check));
  return res.status(200).end(JSON.stringify({ checkedAt: new Date().toISOString(), results }));
};
