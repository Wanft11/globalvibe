import { z } from 'zod';
import { newCreator } from '@/domain/creators';
import { isSameOriginPost } from '@/lib/same-origin';

export const maxDuration = 30;
const searchInput = z.object({ query: z.string().trim().min(2).max(180), market: z.string().trim().max(100), platform: z.enum(['Instagram', 'TikTok', 'YouTube']) });
const resultSchema = z.object({ web: z.object({ results: z.array(z.object({ title: z.string().max(1000), url: z.string().max(2000), description: z.string().max(6000).optional() })).max(20) }).optional() });
const windows = new Map<string, { until: number; count: number }>();
export async function GET() { return Response.json({ discoveryConfigured: Boolean(process.env.BRAVE_SEARCH_API_KEY?.trim()), provider: 'Brave Search', outreachDelivery: 'manual' }, { headers: { 'Cache-Control': 'no-store' } }); }
export async function POST(request: Request) {
  if (!isSameOriginPost(request)) return Response.json({ error: 'origin' }, { status: 403 });
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown';
  const now = Date.now();
  for (const [key, value] of windows) if (value.until < now) windows.delete(key);
  const limit = windows.get(ip) ?? { until: now + 60_000, count: 0 };
  if (++limit.count > 8 || windows.size > 2000) return Response.json({ error: 'quota' }, { status: 429 });
  windows.set(ip, limit);
  const payload = searchInput.safeParse(await request.json().catch(() => null));
  if (!payload.success) return Response.json({ error: 'input' }, { status: 400 });
  const key = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (!key) return Response.json({ error: 'unconfigured', records: [] }, { status: 503 });
  const { query, market, platform } = payload.data;
  const domain = { Instagram: 'instagram.com', TikTok: 'tiktok.com', YouTube: 'youtube.com' }[platform];
  const endpoint = new URL('https://api.search.brave.com/res/v1/web/search');
  endpoint.searchParams.set('q', `site:${domain} ${query} ${market} creator`);
  endpoint.searchParams.set('count', '20'); endpoint.searchParams.set('text_decorations', 'false');
  try {
    const response = await fetch(endpoint, { headers: { 'X-Subscription-Token': key, Accept: 'application/json' }, signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]), cache: 'no-store', redirect: 'error' });
    if (!response.ok) return Response.json({ error: response.status === 429 ? 'quota' : 'upstream' }, { status: response.status === 429 ? 429 : 502 });
    const data = resultSchema.parse(await response.json());
    const records = (data.web?.results ?? []).flatMap(item => {
      try { const record = newCreator({ name: item.title.slice(0, 150), profileUrl: item.url, evidence: item.description ?? '', evidenceUrl: item.url }, 'search'); return record.platform === platform ? [record] : []; } catch { return []; }
    });
    return Response.json({ records: [...new Map(records.map(record => [record.id, record])).values()], source: 'Brave web search', checkedAt: new Date().toISOString(), query: endpoint.searchParams.get('q') });
  } catch { return Response.json({ error: 'upstream' }, { status: 502 }); }
}
