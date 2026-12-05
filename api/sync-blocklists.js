// Tidewire link safety: imports the HaGeZi Threat Intelligence domain list into blocked_domains.
// Runs daily from a Vercel cron. Only requests carrying the CRON_SECRET bearer token are accepted.
// Reads SUPABASE_SECRET_KEY (server-only). Never commit either secret.

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = 'https://wxpgbvkhmpouqsxiyeiq.supabase.co';
const SOURCE_NAME = 'hagezi';
const LIST_URL = 'https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/tif.mini-onlydomains.txt';
const BATCH = 1000;
const DOMAIN_RE = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.[a-z0-9-]{1,63}(?<!-))+$/;

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  const secret = process.env.CRON_SECRET || '';
  const auth = String((req.headers && req.headers.authorization) || '');
  if (!secret || auth !== 'Bearer ' + secret) return res.status(401).end(JSON.stringify({ error: 'Unauthorized' }));

  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!key) return res.status(500).end(JSON.stringify({ error: 'Import is not configured.' }));

  const started = new Date().toISOString();
  const r = await fetch(LIST_URL);
  if (!r.ok) return res.status(502).end(JSON.stringify({ error: 'Could not download the list.', status: r.status }));
  const text = await r.text();

  const seen = new Set();
  for (const raw of text.split('\n')) {
    const line = raw.trim().toLowerCase();
    if (!line || line.charAt(0) === '#') continue;
    if (DOMAIN_RE.test(line)) seen.add(line);
  }
  const domains = Array.from(seen);

  const admin = createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  let written = 0;
  for (let i = 0; i < domains.length; i += BATCH) {
    const rows = domains.slice(i, i + BATCH).map(d => ({ domain: d, source: SOURCE_NAME, last_seen: started }));
    const { error } = await admin.from('blocked_domains').upsert(rows, { onConflict: 'domain' });
    if (error) return res.status(500).end(JSON.stringify({ error: 'Import stopped.', written, message: error.message }));
    written += rows.length;
  }

  // domains that disappeared from the list are removed
  const { error: delErr } = await admin.from('blocked_domains').delete().eq('source', SOURCE_NAME).lt('last_seen', started);
  if (delErr) return res.status(500).end(JSON.stringify({ error: 'Cleanup failed.', message: delErr.message }));

  return res.status(200).end(JSON.stringify({ ok: true, listed: domains.length, written }));
};
