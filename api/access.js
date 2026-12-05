// Tidewire access check: tells the app whether this visitor is IP-banned or the signed-in account is banned.
// Records the visitor's IP against a signed-in account so moderators can ban it.
// Reads SUPABASE_SECRET_KEY on the server only. Never commit it.

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = 'https://wxpgbvkhmpouqsxiyeiq.supabase.co';

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!key) return res.status(200).end(JSON.stringify({ ipBanned: false, accountBanned: false }));

  const fwd = String((req.headers && req.headers['x-forwarded-for']) || '');
  const ip = (fwd.split(',')[0] || (req.socket && req.socket.remoteAddress) || '').trim();
  const admin = createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: ban } = ip ? await admin.from('ip_bans').select('reason').eq('ip', ip).maybeSingle() : { data: null };
  if (ban) return res.status(200).end(JSON.stringify({ ipBanned: true, reason: ban.reason || '' }));

  const auth = String((req.headers && req.headers.authorization) || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return res.status(200).end(JSON.stringify({ ipBanned: false, accountBanned: false }));

  const { data: userData } = await admin.auth.getUser(token);
  const user = userData && userData.user;
  if (!user) return res.status(200).end(JSON.stringify({ ipBanned: false, accountBanned: false }));

  if (ip) {
    await admin.from('user_ips').upsert({ user_id: user.id, ip, last_seen: new Date().toISOString() }, { onConflict: 'user_id,ip' });
  }

  const { data: profile } = await admin.from('profiles').select('banned_at,ban_reason').eq('id', user.id).maybeSingle();
  if (profile && profile.banned_at) {
    return res.status(200).end(JSON.stringify({ ipBanned: false, accountBanned: true, reason: profile.ban_reason || '' }));
  }
  return res.status(200).end(JSON.stringify({ ipBanned: false, accountBanned: false }));
};
