// Tidewire media authorisation: signs a short-lived Blossom upload event (kind 24242)
// for one file hash, so the browser can upload straight to nostr.build.
// The signing key is read from the NOSTR_UPLOAD_SECRET_KEY environment variable.
// The key is never sent to the browser and must never be committed to the repo.

const { schnorr } = require('@noble/curves/secp256k1');
const { sha256 } = require('@noble/hashes/sha256');
const { bytesToHex, hexToBytes } = require('@noble/hashes/utils');

const MAX_BYTES = 100 * 1024 * 1024;
const TTL_SECONDS = 300;

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).end(JSON.stringify({ error: 'Method not allowed' }));

  const sk = process.env.NOSTR_UPLOAD_SECRET_KEY || '';
  if (!/^[0-9a-f]{64}$/i.test(sk)) {
    return res.status(500).end(JSON.stringify({ error: 'Upload is not configured.' }));
  }

  const hash = String((req.query && req.query.sha256) || '').toLowerCase();
  const size = Number((req.query && req.query.size) || 0);
  if (!/^[0-9a-f]{64}$/.test(hash)) return res.status(400).end(JSON.stringify({ error: 'Invalid file hash.' }));
  if (!(size > 0 && size <= MAX_BYTES)) return res.status(400).end(JSON.stringify({ error: 'File must be up to 100 MB.' }));

  const secret = hexToBytes(sk);
  const pubkey = bytesToHex(schnorr.getPublicKey(secret));
  const created = Math.floor(Date.now() / 1000);
  const tags = [['t', 'upload'], ['x', hash], ['expiration', String(created + TTL_SECONDS)]];
  const content = 'Upload Tidewire media';
  const serialized = JSON.stringify([0, pubkey, created, 24242, tags, content]);
  const id = bytesToHex(sha256(new TextEncoder().encode(serialized)));
  const sig = bytesToHex(schnorr.sign(hexToBytes(id), secret));
  const event = { id, pubkey, created_at: created, kind: 24242, tags, content, sig };
  const authorization = 'Nostr ' + Buffer.from(JSON.stringify(event)).toString('base64');

  return res.status(200).end(JSON.stringify({ authorization }));
};
