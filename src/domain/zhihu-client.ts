import { isZhidaVerificationSummary, zhidaFallbackSummary } from '../lib/zhida-verification';
import type {
  CulturalRisk,
  Locale,
  LocalizationConfig,
  ProductProfile,
  ZhihuDegradedReason,
  ZhihuErrorCode,
  ZhihuInsightPack,
} from './types';

export class ZhihuClientError extends Error {
  code: ZhihuErrorCode;

  constructor(code: ZhihuErrorCode) {
    super(code);
    this.name = 'ZhihuClientError';
    this.code = code;
  }
}

function mapHttpError(status: number, bodyError?: string): ZhihuErrorCode {
  if (status === 429 || bodyError === 'quota') return 'quota';
  if (status === 403 || bodyError === 'origin') return 'origin';
  return 'upstream';
}

export async function fetchZhihuInsights(
  params: {
    profile: ProductProfile;
    description: string;
    config: LocalizationConfig;
    risks: CulturalRisk[];
    query?: string;
  },
  signal?: AbortSignal,
): Promise<ZhihuInsightPack> {
  let res: Response;
  try {
    res = await fetch('/api/zhihu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stage: 'search',
        query: params.query,
        marketId: params.config.market.id,
        marketZh: params.config.market.zh,
        audienceId: params.config.audience.id,
        audienceZh: params.config.audience.zh,
        productNameZh: params.profile.nameZh ?? params.profile.name,
        description: params.description,
        channels: params.config.channels,
        risks: params.risks
          .filter(r => r.level === 'High' || r.level === 'Medium')
          .slice(0, 5)
          .map(r => ({ dimension: r.dimension, level: r.level, original: r.original })),
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ZhihuClientError('network');
  }

  const data = (await res.json().catch(() => null)) as { result?: ZhihuInsightPack; error?: string } | null;
  if (!res.ok || !data?.result) {
    throw new ZhihuClientError(mapHttpError(res.status, data?.error));
  }
  return data.result;
}

export async function fetchZhidaSummary(
  params: {
    locale: Locale;
    profile: ProductProfile;
    config: LocalizationConfig;
    risks: CulturalRisk[];
  },
  signal?: AbortSignal,
): Promise<{ summary: string; source: 'live' | 'fallback'; degradedReason?: ZhihuDegradedReason }> {
  const topRisks = params.risks
    .filter(r => r.level === 'High' || r.level === 'Medium')
    .slice(0, 3)
    .map(r =>
      params.locale === 'zh'
        ? `${r.original}（${r.recommendationZh ?? r.recommendation}）`
        : `${r.dimension}: ${r.recommendation}`,
    )
    .join('；');

  let res: Response;
  try {
    res = await fetch('/api/zhihu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stage: 'zhida',
        locale: params.locale,
        marketName: params.locale === 'zh' ? params.config.market.zh : params.config.market.name,
        productName: params.locale === 'zh' ? params.profile.nameZh ?? params.profile.name : params.profile.name,
        channels: params.config.channels,
        risksSummary: topRisks || 'Cross-border marketing localization & compliance',
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ZhihuClientError('network');
  }

  const data = (await res.json().catch(() => null)) as {
    result?: { summary: string; source: 'live' | 'fallback'; degradedReason?: ZhihuDegradedReason };
    error?: string;
  } | null;
  if (!res.ok || !data?.result) {
    throw new ZhihuClientError(mapHttpError(res.status, data?.error));
  }
  if (data.result.source === 'live' && !isZhidaVerificationSummary(data.result.summary)) {
    return { summary: zhidaFallbackSummary(params.locale), source: 'fallback', degradedReason: 'upstream' };
  }
  return data.result;
}

export async function fetchZhihuQuestionAnswers(
  url: string,
  signal: AbortSignal,
): Promise<import('./types').ZhihuQuestionAnswers> {
  const response = await fetch('/api/zhihu', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stage: 'answers', url }),
    signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.result) throw new ZhihuClientError(mapHttpError(response.status, data?.error));
  return data.result;
}
