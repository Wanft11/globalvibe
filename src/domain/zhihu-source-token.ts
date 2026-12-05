import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ZhihuLivedContext } from './types';

export interface SignableZhihuSource {
  id: string;
  title: string;
  url: string;
  author: string;
  authorBadge?: string;
  excerpt: string;
  livedContext?: ZhihuLivedContext;
  featuredComments?: string[];
}

function resolveSigningSecret(): string | null {
  const secret =
    process.env.ZHIHU_SOURCE_HMAC_SECRET?.trim() ||
    process.env.ZHIHU_ACCESS_SECRET?.trim() ||
    process.env.GETRUN_API_KEY?.trim();
  return secret ? `gv-zhihu-source-v1:${secret}` : null;
}

function isRealPostUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    if (parsed.origin === 'https://www.reddit.com' && !parsed.username && !parsed.password) {
      return /^\/r\/[A-Za-z0-9_]{2,40}\/comments\/[a-z0-9]+(?:\/[^/]+)?\/?$/i.test(parsed.pathname);
    }
    const validHost =
      parsed.hostname === 'www.zhihu.com' ||
      parsed.hostname === 'zhuanlan.zhihu.com' ||
      parsed.hostname.endsWith('.zhihu.com');
    if (!validHost) return false;
    // Built-in fallback items point to /search; real OpenAPI items point to questions/answers/articles
    if (parsed.pathname === '/' || parsed.pathname.startsWith('/search')) return false;
    return true;
  } catch {
    return false;
  }
}

function canonicalPayload(source: SignableZhihuSource): string {
  return JSON.stringify([
    source.id.trim(),
    source.title.trim(),
    source.url.trim(),
    source.author.trim(),
    (source.authorBadge ?? '').trim(),
    source.excerpt.trim(),
    (source.livedContext?.label ?? '').trim(),
    (source.livedContext?.labelEn ?? '').trim(),
    (source.livedContext?.snippet ?? '').trim(),
    ...(source.featuredComments?.length ? [source.featuredComments.map(comment => comment.trim())] : []),
  ]);
}

export function signZhihuSource(source: SignableZhihuSource): string | undefined {
  const key = resolveSigningSecret();
  if (!key || !isRealPostUrl(source.url)) return undefined;
  return createHmac('sha256', key).update(canonicalPayload(source)).digest('hex');
}

export function verifyZhihuSource(source: SignableZhihuSource & { proofToken?: string }): boolean {
  const token = source.proofToken?.trim();
  if (!token || !/^[0-9a-f]{64}$/i.test(token)) return false;
  const expected = signZhihuSource(source);
  if (!expected) return false;
  const a = Buffer.from(token.toLowerCase(), 'hex');
  const b = Buffer.from(expected.toLowerCase(), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
