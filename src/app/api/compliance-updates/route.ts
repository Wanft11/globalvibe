import { z } from 'zod';

const maxDurationMs = 7_000;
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

async function readUs(agencies: string[]) {
  const url = new URL('https://www.federalregister.gov/api/v1/documents.json');
  url.searchParams.set('order', 'newest');
  url.searchParams.set('per_page', '6');
  for (const field of ['title', 'publication_date', 'type', 'html_url']) url.searchParams.append('fields[]', field);
  for (const agency of agencies) url.searchParams.append('conditions[agencies][]', agency);
  for (const type of ['RULE', 'PRORULE']) url.searchParams.append('conditions[type][]', type);
  const data = z.object({ results: z.array(z.unknown()).max(6) }).parse(await (await officialResponse(url)).json());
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
  const market = new URL(request.url).searchParams.get('market');
  const reads = market === 'uk' ? ukPages.map(readUk)
    : market === 'us' ? [
      readUs(['consumer-product-safety-commission', 'food-and-drug-administration', 'federal-communications-commission']),
      readUs(['u-s-customs-and-border-protection', 'internal-revenue-service']),
    ] : market === 'eu' ? [
      readRss('https://eur-lex.europa.eu/EN/display-feed.rss?rssId=165', 'EUR-Lex · Official Journal L',
        /product safety|conformity|customs|value added tax|\bVAT\b|import|packaging|hazardous substances/i),
    ] : market === 'me' ? [
      readRss('https://tax.gov.ae/en/rss/news.aspx', 'UAE Federal Tax Authority',
        /\bVAT\b|excise|tax.{0,24}(?:law|guidance|decision|decree|compliance|registration|regulation)/i),
    ] : [];
  if (!reads.length) return Response.json({ status: 'unsupported', updates: [] });
  const settled = await Promise.allSettled(reads);
  const readable = settled.filter(result => result.status === 'fulfilled');
  const updates = Array.from(new Map(readable.flatMap(result => result.value)
    .map(item => [item.url, item] as const)).values()).sort((a, b) => b.date.localeCompare(a.date));
  return Response.json({
    status: readable.length === reads.length ? 'ok' : readable.length ? 'partial' : 'unavailable',
    updates,
  }, { status: readable.length ? 200 : 502 });
}
