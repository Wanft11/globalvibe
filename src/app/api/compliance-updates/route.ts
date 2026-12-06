import { z } from 'zod';

const maxDurationMs = 7_000;
const recentWindowMs = 90 * 24 * 60 * 60 * 1000;
const noticeScopes: Record<string, { term: string; title: RegExp; exclude?: RegExp; topic: [string, string] }> = {
  'power-bank': {
    term: 'lithium batteries',
    title: /\b(?:lithium(?:[- ]ion|[- ]metal)? batter(?:y|ies)|power[- ]?banks?|portable chargers?)\b/i,
    exclude: /\b(?:micromobility|e[- ]?bikes?|e[- ]?scooters?|electric (?:vehicles?|bicycles?|scooters?)|medical devices?|stationary energy storage)\b/i,
    topic: ['Lithium batteries or portable chargers', '锂电池或便携充电设备'],
  },
  'consumer-electronics': {
    term: 'battery chargers',
    title: /\b(?:battery chargers?|external power suppl(?:y|ies)|consumer electronics|electromagnetic compatibility)\b/i,
    topic: ['Chargers, power supplies or electronic equipment', '充电设备、电源或电子设备'],
  },
  beauty: {
    term: 'cosmetics',
    title: /\b(?:cosmetics?|cosmetic products?|skin[- ]?care|beauty devices?)\b/i,
    topic: ['Cosmetics or beauty products', '美妆个护产品'],
  },
  'home-appliance': {
    term: 'household appliances',
    title: /\b(?:household appliances?|kitchen appliances?|coffee makers?|coffee machines?|air fryers?)\b/i,
    topic: ['Household or kitchen appliances', '家用或厨房电器'],
  },
  baby: {
    term: 'children products',
    title: /\b(?:children.s products?|infant products?|infant carriers?|strollers?|child restraints?|baby products?)\b/i,
    topic: ['Children’s or infant products', '儿童或婴幼儿用品'],
  },
  pet: {
    term: 'pet products',
    title: /\b(?:pet products?|pet supplies|pet toys|pet collars?|pet feeders?)\b/i,
    topic: ['Pet supplies', '宠物用品'],
  },
  tools: {
    term: 'power tools',
    title: /\b(?:power tools?|handheld tools?|lawn mowers?|chain\s?saws?|cordless drills?)\b/i,
    topic: ['Power tools or garden equipment', '电动工具或园艺设备'],
  },
  furniture: {
    term: 'furniture',
    title: /\b(?:furniture|mattress(?:es)?|clothing storage units?)\b/i,
    topic: ['Furniture or mattresses', '家具或床垫'],
  },
  apparel: {
    term: 'textiles',
    title: /\b(?:textiles?|apparel|wearing apparel|footwear|garments?)\b/i,
    topic: ['Textiles, clothing or footwear', '纺织品、服装或鞋类'],
  },
  outdoor: {
    term: 'camping equipment',
    title: /\b(?:camping equipment|camping tents?|sleeping bags?|outdoor recreation equipment)\b/i,
    topic: ['Camping or outdoor equipment', '露营或户外装备'],
  },
};
const ukPages = [
  ['/government/publications/general-product-safety-regulations-2005', 'General product safety regulations: Great Britain'],
  ['/guidance/using-the-ukca-marking', 'Using the UKCA marking'],
  ['/vat-registration', 'VAT registration'],
] as const;

const ukRecord = z.object({ title: z.string().min(1).max(500).nullish(), public_updated_at: z.iso.datetime({ offset: true }) });
const usRecord = z.object({
  title: z.string().min(1).max(500),
  publication_date: z.iso.date(),
  type: z.string().min(1).max(80),
  html_url: z.url(),
});

async function officialResponse(url: string | URL) {
  const reply = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(maxDurationMs),
    next: { revalidate: 3600 },
  });
  if (!reply.ok) throw new Error('Official source unavailable');
  return reply;
}

async function readUk([path, title]: typeof ukPages[number]) {
  const data = ukRecord.parse(await (await officialResponse(`https://www.gov.uk/api/content${path}`)).json());
  return [{ title: data.title ?? title, date: data.public_updated_at, url: `https://www.gov.uk${path}`, kind: 'GOV.UK' }];
}

async function readUs(agencies: string[], search?: { term: string; since: string }) {
  const url = new URL('https://www.federalregister.gov/api/v1/documents.json');
  url.searchParams.set('order', 'newest');
  const limit = search ? 25 : 6;
  url.searchParams.set('per_page', String(limit));
  if (search) {
    url.searchParams.set('conditions[term]', search.term);
    url.searchParams.set('conditions[publication_date][gte]', search.since);
  }
  for (const field of ['title', 'publication_date', 'type', 'html_url']) url.searchParams.append('fields[]', field);
  for (const agency of agencies) url.searchParams.append('conditions[agencies][]', agency);
  for (const type of ['RULE', 'PRORULE']) url.searchParams.append('conditions[type][]', type);
  const data = z.object({ results: z.array(z.unknown()).max(limit) }).parse(await (await officialResponse(url)).json());
  return data.results.flatMap(record => {
    const doc = usRecord.safeParse(record);
    if (!doc.success) return [];
    const { title, publication_date, type, html_url } = doc.data;
    const link = new URL(html_url);
    if (link.origin !== 'https://www.federalregister.gov' || link.username || link.password ||
      !link.pathname.startsWith('/documents/')) return [];
    return [{ title, date: publication_date, kind: type, url: link.href }];
  });
}

async function readRss(source: string, kind: string, topics: RegExp) {
  const reply = await officialResponse(source);
  const xml = await reply.text();
  if (!/<rss\b/i.test(xml) || xml.length > 1_000_000) throw new Error('Unexpected source format');
  const expectedOrigin = new URL(source).origin;
  const field = (item: string, name: string) => item.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'))?.[1]
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim();
  return Array.from(xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)).slice(0, 100).flatMap(([, item]) => {
    const title = field(item, 'title')?.replace(/<[^>]*>/g, '').slice(0, 500);
    const link = field(item, 'link');
    const dateText = field(item, 'pubDate')?.replace(/ [+-]\d{4}$/, ' GMT');
    const date = dateText ? Date.parse(dateText) : NaN;
    if (!title || !link || !Number.isFinite(date) || !topics.test(title)) return [];
    try {
      const url = new URL(link);
      if (url.origin !== expectedOrigin || url.username || url.password) return [];
      return [{ title, date: new Date(date).toISOString().slice(0, 10), url: url.href, kind }];
    } catch { return []; }
  }).slice(0, 12);
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const market = params.get('market');
  const category = params.get('category');
  const scope = category && Object.hasOwn(noticeScopes, category) ? noticeScopes[category] : undefined;
  if (category !== null && !scope) return Response.json({ status: 'unsupported-category', updates: [] });
  const since = new Date(Date.now() - recentWindowMs).toISOString().slice(0, 10);
  const reads = market === 'us' && scope ? [readUs([], { term: scope.term, since })]
    : market === 'uk' ? ukPages.map(readUk)
    : market === 'us' ? [
      readUs(['consumer-product-safety-commission', 'food-and-drug-administration', 'federal-communications-commission']),
      readUs(['u-s-customs-and-border-protection', 'internal-revenue-service']),
    ] : market === 'eu' ? [
      readRss('https://eur-lex.europa.eu/EN/display-feed.rss?rssId=165', 'EUR-Lex · Official Journal L',
        scope?.title ?? /product safety|conformity|customs|value added tax|\bVAT\b|import|packaging|hazardous substances/i),
    ] : market === 'me' ? [
      readRss('https://tax.gov.ae/en/rss/news.aspx', 'UAE Federal Tax Authority',
        scope?.title ?? /\bVAT\b|excise|tax.{0,24}(?:law|guidance|decision|decree|compliance|registration|regulation)/i),
    ] : [];
  if (!reads.length) return Response.json({ status: 'unsupported', updates: [] });
  const settled = await Promise.allSettled(reads);
  const readable = settled.filter(result => result.status === 'fulfilled');
  const updates = Array.from(new Map(readable.flatMap(result => result.value)
    .map(item => [item.url, item] as const)).values()).sort((a, b) => b.date.localeCompare(a.date));
  return Response.json({
    status: readable.length === reads.length ? 'ok' : readable.length ? 'partial' : 'unavailable',
    updates: scope
      ? updates.filter(item => item.date.slice(0, 10) >= since
        && scope.title.test(item.title) && !scope.exclude?.test(item.title)).slice(0, 5)
        .map(item => ({ ...item, topic: scope.topic }))
      : updates,
  }, { status: readable.length ? 200 : 502 });
}
