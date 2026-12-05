import { z } from 'zod';
import { classifyRedditSignal } from '@/domain/community-signal';
import {
  buildRedditFallbackPack,
  normalizeRedditComments,
  normalizeRedditItems,
  selectRedditTargets,
  type RawRedditComment,
  type RawRedditPost,
} from '@/domain/reddit-radar';
import { signZhihuSource } from '@/domain/zhihu-source-token';
import type { RedditCommentSnippet, RedditPainPost, RedditRadarPack } from '@/domain/types';

export const maxDuration = 20;

const ARCTIC_SHIFT_URL = 'https://arctic-shift.photon-reddit.com/api/posts/search';
const ARCTIC_SHIFT_COMMENTS_URL = 'https://arctic-shift.photon-reddit.com/api/comments/search';

const requestSchema = z.object({
  subreddit: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_]{2,40}$/)
    .optional(),
  query: z.string().trim().max(80).optional(),
  marketId: z.string().trim().max(32).optional(),
  productName: z.string().trim().max(160).optional(),
  productNameZh: z.string().trim().max(160).optional(),
  description: z.string().trim().max(2500).optional(),
});

const cacheTtlMs = 15 * 60 * 1000;
const searchCache = new Map<string, { expiresAt: number; items: RedditPainPost[] }>();

const ipWindowMs = 60 * 60 * 1000;
const maxPublicRequestsPerHour = 45;
const maxGlobalUpstreamPerHour = 200;
const ipHits = new Map<string, { count: number; resetAt: number }>();
let globalUpstreamWindow = { count: 0, resetAt: 0 };

function consumeUpstreamBudget(): boolean {
  const now = Date.now();
  if (globalUpstreamWindow.resetAt <= now) {
    globalUpstreamWindow = { count: 1, resetAt: now + ipWindowMs };
    return true;
  }
  if (globalUpstreamWindow.count >= maxGlobalUpstreamPerHour) return false;
  globalUpstreamWindow.count += 1;
  return true;
}

function checkPublicRateLimit(request: Request): boolean {
  const reqHostname = new URL(request.url).hostname;
  if (process.env.NODE_ENV !== 'production' && /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(reqHostname)) {
    return true;
  }
  const now = Date.now();
  const forwarded = request.headers.get('x-forwarded-for')?.split(',').map(s => s.trim()).filter(Boolean);
  const ip =
    request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('cf-connecting-ip')?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    forwarded?.[forwarded.length - 1] ||
    'unknown';
  if (ipHits.size > 500) {
    for (const [k, v] of ipHits) {
      if (v.resetAt <= now) ipHits.delete(k);
    }
  }
  const entry = ipHits.get(ip);
  if (!entry || entry.resetAt <= now) {
    ipHits.set(ip, { count: 1, resetAt: now + ipWindowMs });
    return true;
  }
  if (entry.count >= maxPublicRequestsPerHour) return false;
  entry.count += 1;
  return true;
}

function checkSameOrigin(request: Request): boolean {
  const reqUrl = new URL(request.url);
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || reqUrl.protocol.replace(/:$/, '');
  const host = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || request.headers.get('host') || reqUrl.host;
  const expectedOrigin = `${proto}://${host}`;
  const site = request.headers.get('sec-fetch-site');
  const rawOrigin = request.headers.get('origin');
  if (site && site !== 'same-origin') return false;
  if (!rawOrigin) return false;
  try {
    const parsedOrigin = new URL(rawOrigin).origin;
    return parsedOrigin === expectedOrigin || parsedOrigin === reqUrl.origin;
  } catch {
    return false;
  }
}

async function fetchPostComments(
  postId: string,
  parentSignal: AbortSignal,
): Promise<RedditCommentSnippet[]> {
  const cleanId = postId.replace(/^rd-/, '').trim();
  if (!cleanId) return [];
  const endpoint = new URL(ARCTIC_SHIFT_COMMENTS_URL);
  endpoint.searchParams.set('link_id', cleanId);
  endpoint.searchParams.set('limit', '5');
  endpoint.searchParams.set('sort', 'desc');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_500);
  const onAbort = () => controller.abort();
  parentSignal.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const json = (await res.json().catch(() => null)) as { data?: RawRedditComment[] } | null;
    return normalizeRedditComments(Array.isArray(json?.data) ? json.data : []);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener('abort', onAbort);
  }
}

async function fetchArcticShift(
  subreddit: string,
  query: string,
  parentSignal: AbortSignal,
  windowDays = 30,
): Promise<{ ok: true; items: RedditPainPost[] } | { ok: false; reason: 'quota' | 'upstream' }> {
  const cacheKey = `${subreddit.toLowerCase()}::${query.toLowerCase()}::${windowDays}`;
  const now = Date.now();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return { ok: true, items: cached.items };
  }

  if (!consumeUpstreamBudget()) {
    return { ok: false, reason: 'quota' };
  }

  const afterUnix = Math.floor((now - windowDays * 86400_000) / 1000);
  const endpoint = new URL(ARCTIC_SHIFT_URL);
  endpoint.searchParams.set('subreddit', subreddit);
  if (query.trim()) endpoint.searchParams.set('query', query.trim());
  endpoint.searchParams.set('after', String(afterUnix));
  endpoint.searchParams.set('limit', '15');
  endpoint.searchParams.set('sort', 'desc');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_500);
  const onAbort = () => controller.abort();
  parentSignal.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      cache: 'no-store',
    });

    if (res.status === 429) return { ok: false, reason: 'quota' };
    if (res.status === 422) return { ok: false, reason: 'upstream' };
    if (!res.ok) return { ok: false, reason: 'upstream' };

    const json = (await res.json().catch(() => null)) as { data?: RawRedditPost[] } | null;
    const baseItems = normalizeRedditItems(Array.isArray(json?.data) ? json.data : [], {
      subreddit,
      windowDays,
      classifySignal: args => classifyRedditSignal(args),
      signSource: src => signZhihuSource(src),
    });

    // Sequentially enrich the top 2 most-commented threads (numComments >= 2) with top buyer comments (best-effort)
    const commentTargetIds = new Set(
      baseItems
        .filter(post => post.numComments >= 2)
        .sort((a, b) => b.numComments - a.numComments)
        .slice(0, 2)
        .map(post => post.id),
    );
    const items: RedditPainPost[] = [];
    for (const post of baseItems) {
      if (commentTargetIds.has(post.id)) {
        const comments = await fetchPostComments(post.id, parentSignal);
        if (comments.length > 0) {
          const reclassified = classifyRedditSignal({
            title: post.title,
            body: post.excerpt,
            painSignals: post.painSignals,
            topComments: comments,
          });
          items.push({
            ...post,
            topComments: comments,
            signalTier: reclassified.signalTier,
            signalCategories: reclassified.signalCategories,
          });
          continue;
        }
      }
      items.push(post);
    }
    items.sort((a, b) => Number(b.signalTier !== 'background') - Number(a.signalTier !== 'background'));

    if (items.length) {
      if (searchCache.size > 120) {
        const firstKey = searchCache.keys().next().value;
        if (firstKey) searchCache.delete(firstKey);
      }
      searchCache.set(cacheKey, { expiresAt: now + cacheTtlMs, items });
    }
    return { ok: true, items };
  } catch {
    return { ok: false, reason: 'upstream' };
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener('abort', onAbort);
  }
}

export async function POST(request: Request) {
  if (!checkSameOrigin(request)) {
    return Response.json({ error: 'origin' }, { status: 403 });
  }
  if (!checkPublicRateLimit(request)) {
    return Response.json({ error: 'quota' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'input' }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'input' }, { status: 400 });
  }

  const target = selectRedditTargets(parsed.data);
  const subreddit = parsed.data.subreddit ?? target.primary.subreddit;
  const activeQuery = parsed.data.query ?? target.primary.query;

  let res = await fetchArcticShift(subreddit, activeQuery, request.signal, 30);
  let resolvedQuery = activeQuery;
  let retriedForPain = false;

  // Retry once on 422/upstream OR empty result: drop keyword query if set, otherwise fall back to 90d window
  if ((!res.ok && res.reason === 'upstream') || (res.ok && res.items.length === 0)) {
    await new Promise(resolve => setTimeout(resolve, 350));
    const retryWindow = activeQuery ? 30 : 90;
    const retry = await fetchArcticShift(subreddit, '', request.signal, retryWindow);
    if (retry.ok && retry.items.length > 0) {
      res = retry;
      resolvedQuery = '';
    }
  }

  // Signal-gate pain retry: if default empty-query feed returned only background chatter, probe complaint terms once
  if (
    !parsed.data.query?.trim() &&
    res.ok &&
    res.items.length > 0 &&
    res.items.every(item => item.signalTier === 'background')
  ) {
    await new Promise(resolve => setTimeout(resolve, 300));
    const painQuery = 'issue OR regret OR problem';
    const painRetry = await fetchArcticShift(subreddit, painQuery, request.signal, 90);
    if (painRetry.ok && painRetry.items.some(item => item.signalTier === 'actionable')) {
      res = painRetry;
      resolvedQuery = painQuery;
      retriedForPain = true;
    }
  }

  if (!res.ok || res.items.length === 0) {
    const reason = !res.ok ? res.reason : 'empty';
    return Response.json({
      result: buildRedditFallbackPack(target, reason, subreddit, resolvedQuery),
    });
  }

  const pack: RedditRadarPack = {
    source: 'live',
    subreddit,
    activeQuery: resolvedQuery,
    suggestedQueries: target.suggestedQueries,
    ...(retriedForPain ? { retriedForPain: true } : {}),
    items: res.items,
  };
  return Response.json({ result: pack });
}
