// Tidewire password reset with a recovery code (no email).
// The Supabase secret key is read from SUPABASE_SECRET_KEY in Vercel (falls back to SUPABASE_SERVICE_ROLE_KEY). Never commit it.
// The code is checked by the verify_recovery() database function, which allows 5 tries.

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = 'https://wxpgbvkhmpouqsxiyeiq.supabase.co';

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end(JSON.stringify({ error: 'Method not allowed' }));

  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!key) return res.status(500).end(JSON.stringify({ error: 'Password reset is not configured.' }));

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const email = String(body.email || '').trim();
  const code = String(body.code || '').trim();
  const password = String(body.password || '');

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).end(JSON.stringify({ error: 'Enter a valid email address.' }));
  if (!/^[A-Za-z]+(?:[\s-]+[A-Za-z]+){3}$/.test(code)) return res.status(400).end(JSON.stringify({ error: 'Enter the four words of your recovery code, for example pine-car-earth-yarn.' }));
  if (password.length < 8) return res.status(400).end(JSON.stringify({ error: 'Password must be at least 8 characters.' }));

  const admin = createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: uid, error: vErr } = await admin.rpc('verify_recovery', { p_email: email, p_code: code });
  if (vErr || !uid) return res.status(400).end(JSON.stringify({ error: 'The email or recovery code is not valid, or too many tries were used. Generate a new code after signing in.' }));

  const { error: uErr } = await admin.auth.admin.updateUserById(uid, { password });
  if (uErr) return res.status(500).end(JSON.stringify({ error: 'Could not save the new password. Try again.' }));

  return res.status(200).end(JSON.stringify({ ok: true }));
};
