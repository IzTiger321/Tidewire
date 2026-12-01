// Tidewire article reader: fetches a publisher page and extracts readable paragraphs.
// Only https URLs on hosts that belong to a Tidewire outlet or feed are fetched.
// Vercel Node.js function. No dependencies.

const ALLOWED_HOSTS = [
  'batimes.com.ar', 'euractiv.com', 'geopoliticaleconomy.com', 'rabble.ca', 'globalnews.ca',
  'madamasr.com', 'france24.com', 'euronews.com', 'dw.com', 'amnesty.org', 'hrw.org', 'msf.org',
  'un.org', 'worldnewsintl.org', 'ipsnews.net', 'globalvoices.org', 'daysofpalestine.ps',
  'aljazeera.com', 'rt.com', 'themoscowtimes.com', 'aa.com.tr', 'trtworld.com', 'kyivindependent.com',
  'bbc.co.uk', 'bbci.co.uk', 'declassifieduk.org', 'middleeastmonitor.com', 'novaramedia.com',
  'palestinecampaign.org', 'reuters.com', 'middleeasteye.net', 'theguardian.com', 'independent.co.uk',
  'news.sky.com', 'skynews.com', 'theregister.com', 'opendemocracy.net', '404media.co', 'abcnews.com',
  'al-monitor.com', 'apnews.com', 'axios.com', 'cnn.com', 'democracynow.org', 'dropsitenews.com',
  'forbes.com', 'news.ycombinator.com', 'ms.now', 'mintpressnews.com', 'motherjones.com', 'npr.org',
  'nytimes.com', 'pbs.org', 'propublica.org', 'techcrunch.com', 'theintercept.com', 'therealnews.com',
  'usatoday.com', 'wsj.com', 'washingtonpost.com', 'yahoo.com', 'substack.com'
];

const TIMEOUT_MS = 10000;
const MAX_BYTES = 2000000;

function hostAllowed(hostname) {
  return ALLOWED_HOSTS.some(h => hostname === h || hostname.endsWith('.' + h));
}

function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function clean(html) {
  return decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'GET') return res.status(405).end(JSON.stringify({ error: 'Method not allowed' }));

  let target;
  try { target = new URL(String((req.query && req.query.url) || '')); } catch (e) { target = null; }
  if (!target || target.protocol !== 'https:' || !hostAllowed(target.hostname)) {
    return res.status(400).end(JSON.stringify({ error: 'This story cannot be opened in Tidewire. Use the original link.' }));
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let html = '';
  try {
    const r = await fetch(target.href, {
      headers: { 'user-agent': 'Tidewire/2.0 (news reader)', accept: 'text/html,application/xhtml+xml' },
      signal: ctrl.signal
    });
    if (!r.ok) return res.status(200).end(JSON.stringify({ paragraphs: [], error: 'The full story is not available here.' }));
    html = (await r.text()).slice(0, MAX_BYTES);
  } catch (e) {
    return res.status(200).end(JSON.stringify({ paragraphs: [], error: 'The full story could not be loaded.' }));
  } finally {
    clearTimeout(timer);
  }

  const imgMatch = html.match(/<meta\b[^>]*(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*content=["']([^"']+)["']/i);
  let image = '';
  if (imgMatch) {
    try {
      const u = new URL(decodeEntities(imgMatch[1]), target.href);
      if (u.protocol === 'https:') image = u.href;
    } catch (e) {}
  }

  let body = html.replace(/<(script|style|noscript|nav|footer|aside|form|svg|header)\b[\s\S]*?<\/\1>/gi, ' ');
  const article = body.match(/<article\b[\s\S]*?<\/article>/i);
  if (article) body = article[0];

  const seen = new Set();
  const paragraphs = [];
  const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(body)) && paragraphs.length < 40) {
    const text = clean(m[1]);
    if (text.length < 60 || seen.has(text)) continue;
    seen.add(text);
    paragraphs.push(text);
  }

  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  if (!paragraphs.length) {
    return res.status(200).end(JSON.stringify({ paragraphs: [], image, error: 'No full text was found. Open the original story.' }));
  }
  return res.status(200).end(JSON.stringify({ paragraphs, image }));
};
