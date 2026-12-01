// api/feeds.js
// Tidewire feed proxy: fetches allow-listed news feeds and returns normalised items.
// Vercel Node.js function. No dependencies. Only feeds in FEEDS can be requested.

const FEEDS = {
  buenosaires: 'https://www.batimes.com.ar/feed',
  euractiv: 'https://www.euractiv.com/feed/',
  geopolitical: 'https://geopoliticaleconomy.com/feed/',
  rabble: 'https://rabble.ca/feed/',
  globalnews: 'https://globalnews.ca/feed/',
  madamasr: 'https://www.madamasr.com/en/feed/',
  france24: 'https://www.france24.com/en/rss',
  euronews: 'https://www.euronews.com/rss',
  dw: 'https://rss.dw.com/rdf/rss-en-all',
  amnesty: 'https://www.amnesty.org/en/feed/',
  hrw: 'https://www.hrw.org/rss/news',
  msf: 'https://www.msf.org/rss/all',
  unnews: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml',
  wni: 'https://www.worldnewsintl.org/feed',
  ips: 'https://www.ipsnews.net/feed/',
  globalvoices: 'https://globalvoices.org/feed/',
  daysofpalestine: 'https://daysofpalestine.ps/feed/',
  aljazeera: 'https://www.aljazeera.com/xml/rss/all.xml',
  rt: 'https://www.rt.com/rss/',
  moscowtimes: 'https://www.themoscowtimes.com/rss/news',
  aa: 'https://www.aa.com.tr/en/rss/default?cat=guncel',
  trtworld: 'https://www.trtworld.com/feed/rss.xml',
  kyivindependent: 'https://kyivindependent.com/news-archive/rss/',
  bbc: 'https://feeds.bbci.co.uk/news/rss.xml',
  declassified: 'https://www.declassifieduk.org/feed/',
  middleeastmonitor: 'https://www.middleeastmonitor.com/feed/',
  novara: 'https://novaramedia.com/feed/',
  psc: 'https://palestinecampaign.org/feed/',
  reuters: 'https://flipboard.com/@Reuters.rss',
  middleeasteye: 'https://www.middleeasteye.net/rss',
  guardian: 'https://www.theguardian.com/international/rss',
  independent: 'https://www.independent.co.uk/news/rss',
  skynews: 'https://feeds.skynews.com/feeds/rss/home.xml',
  register: 'https://www.theregister.com/?lab_viewport=rss',
  opendemocracy: 'https://www.opendemocracy.net/en/rss/',
  '404media': 'https://www.404media.co/rss/',
  abc: 'https://abcnews.com/abcnews/topstories',
  almonitor: 'https://www.al-monitor.com/rss',
  ap: 'https://flipboard.com/@AssociatedPress.rss',
  axios: 'https://api.axios.com/feed/',
  cnn: 'https://flipboard.com/@CNN.rss',
  democracynow: 'https://www.democracynow.org/democracynow.rss',
  dropsite: 'https://www.dropsitenews.com/feed',
  forbes: 'https://flipboard.com/@forbes.rss',
  hackernews: 'https://news.ycombinator.com/rss',
  msnow: 'https://www.ms.now/feed',
  mintpress: 'https://www.mintpressnews.com/feed/',
  motherjones: 'https://www.motherjones.com/feed/',
  npr: 'https://flipboard.com/@npr.rss',
  nyt: 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml',
  pbs: 'https://www.pbs.org/newshour/feeds/rss/headlines',
  propublica: 'https://www.propublica.org/feeds/propublica/main',
  techcrunch: 'https://techcrunch.com/feed/',
  intercept: 'https://theintercept.com/feed/',
  realnews: 'https://therealnews.com/feed',
  usatoday: 'https://flipboard.com/@USAToday.rss',
  wsj: 'https://feeds.content.dowjones.io/public/rss/RSSWorldNews',
  wapo: 'https://feeds.washingtonpost.com/rss/world',
  yahoo: 'https://news.yahoo.com/rss/',
  comra: 'https://comrawire.substack.com/feed'
};

const TIMEOUT_MS = 8000;
const MAX_ITEMS = 20;
const MAX_IDS_PER_REQUEST = 12;

function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function clean(text) {
  return decodeEntities(String(text || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ').trim();
}

function tag(block, name) {
  const m = block.match(new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)<\\/' + name + '>', 'i'));
  return m ? m[1] : '';
}

function safeUrl(u) {
  try {
    const x = new URL(decodeEntities(String(u || '').trim()));
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : '';
  } catch (e) { return ''; }
}

function parseFeed(xml) {
  const blocks = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  const items = [];
  for (const b of blocks) {
    const title = clean(tag(b, 'title'));
    const atomLink = b.match(/<link\b[^>]*href=["']([^"']+)["']/i);
    const url = safeUrl(atomLink ? atomLink[1] : clean(tag(b, 'link')));
    if (!title || !url) continue;
    const summary = clean(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content:encoded') || tag(b, 'content')).slice(0, 300);
    const date = clean(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date'));
    const t = date ? Date.parse(date) : 0;
    const img = b.match(/<media:(?:content|thumbnail)\b[^>]*url=["']([^"']+)["']/i) ||
      b.match(/<enclosure\b[^>]*url=["']([^"']+)["'][^>]*type=["']image/i) ||
      b.match(/<img\b[^>]*src=["']([^"']+)["']/i);
    items.push({ title, summary, url, image: img ? safeUrl(img[1]) : '', t: Number.isFinite(t) ? t : 0 });
  }
  return items;
}

async function loadFeed(id) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(FEEDS[id], {
      headers: { 'user-agent': 'Tidewire/2.0 (news reader)', accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8' },
      signal: ctrl.signal
    });
    if (!r.ok) return { ok: false, items: [] };
    const xml = await r.text();
    return { ok: true, items: parseFeed(xml).slice(0, MAX_ITEMS) };
  } catch (e) {
    return { ok: false, items: [] };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'GET') return res.status(405).end(JSON.stringify({ error: 'Method not allowed' }));

  if (req.query && req.query.info) {
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).end(JSON.stringify({ feeds: FEEDS }));
  }

  const ids = String((req.query && req.query.ids) || '')
    .split(',').map(s => s.trim()).filter(id => Object.prototype.hasOwnProperty.call(FEEDS, id))
    .slice(0, MAX_IDS_PER_REQUEST);
  const results = await Promise.all(ids.map(loadFeed));
  const feeds = {};
  ids.forEach((id, i) => { feeds[id] = results[i]; });

  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
  return res.status(200).end(JSON.stringify({ feeds }));
};
