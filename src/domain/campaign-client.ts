import type {
  Channel,
  ConsumerFeedback,
  ContentVersion,
  CopilotEdit,
  CopilotTargetCritique,
  CulturalRisk,
  Locale,
  RedditRadarPack,
  LocalizationConfig,
  PlatformAsset,
  ProductInput,
  ProductProfile,
  SellingPoint,
  VersionRevisionTrace,
  ZhihuInsightPack,
  ZhihuReference,
  ZhihuSourceRef,
} from './types';

export class CampaignError extends Error {}

export interface GetRunStatus {
  configured: boolean;
  model: string | null;
}

export async function searchRedditRadar(
  params: {
    subreddit?: string;
    query?: string;
    marketId?: string;
    productName?: string;
    productNameZh?: string;
    description?: string;
  },
  signal?: AbortSignal,
): Promise<RedditRadarPack | null> {
  const res = await fetch('/api/reddit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal,
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { result?: RedditRadarPack };
  return data.result ?? null;
}

export async function checkGetRunStatus(): Promise<GetRunStatus> {
  try {
    const response = await fetch('/api/campaign', { method: 'GET', cache: 'no-store' });
    if (!response.ok) return { configured: false, model: null };
    const data = (await response.json()) as Partial<GetRunStatus>;
    return { configured: Boolean(data.configured), model: data.model ?? null };
  } catch {
    return { configured: false, model: null };
  }
}

async function postStage<T>(body: Record<string, unknown>, signal: AbortSignal): Promise<T | null> {
  const response = await fetch('/api/campaign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const data = (await response.json().catch(() => ({}))) as { result?: T | null; error?: string };
  if (!response.ok) throw new CampaignError(data.error ?? 'upstream');
  return data.result ?? null;
}

export async function runGetRunDiagnose(
  input: ProductInput,
  points: SellingPoint[],
  config: LocalizationConfig,
  locale: Locale,
  signal: AbortSignal,
): Promise<{
  profile: ProductProfile;
  risks: CulturalRisk[];
  sellingPoints: SellingPoint[];
} | null> {
  const res = await postStage<{
    productName: string;
    productNameZh?: string;
    attributes: string[];
    risks: CulturalRisk[];
    sellingPoints: Array<{
      literal?: string;
      localized: string;
      highlight: string;
      reason: string;
      reasonZh?: string;
    }>;
  }>(
    {
      stage: 'diagnose',
      locale,
      copyLanguage: config.copyLanguage ?? 'en',
      market: config.market.name,
      audience: config.audience.name,
      channels: config.channels,
      description: input.description.trim() || 'Product image localization brief',
      points: points.map(({ original, literal }) => ({ original, literal })),
      imageDataUrl: input.image?.dataUrl,
    },
    signal,
  );
  if (!res) return null;

  return {
    profile: {
      name: res.productName,
      ...(res.productNameZh ? { nameZh: res.productNameZh } : {}),
      attributes: res.attributes,
      source: input.image && !input.description.trim() ? 'image' : 'text',
      demoId: input.image?.demo,
    },
    risks: res.risks,
    sellingPoints: points.map((point, i) => {
      const updated = res.sellingPoints[i];
      return {
        ...point,
        literal: updated.literal || point.literal,
        localized: updated.localized,
        highlight: updated.highlight,
        reason: updated.reason,
        ...(updated.reasonZh ? { reasonZh: updated.reasonZh } : {}),
      };
    }),
  };
}

export async function runGetRunChannels(
  profile: ProductProfile,
  description: string,
  sellingPoints: SellingPoint[],
  config: LocalizationConfig,
  locale: Locale,
  signal: AbortSignal,
  zhihuSources?: ZhihuSourceRef[],
): Promise<PlatformAsset[] | null> {
  const res = await postStage<{ assets: PlatformAsset[] }>(
    {
      stage: 'channels',
      zhihuSources,
      locale,
      copyLanguage: config.copyLanguage ?? 'en',
      market: config.market.name,
      audience: config.audience.name,
      channels: config.channels,
      productName: profile.name,
      description: description.trim() || profile.name,
      points: sellingPoints.map(({ original, localized }) => ({ original, localized })),
    },
    signal,
  );
  return res?.assets ?? null;
}

export async function runGetRunFocusGroup(
  profile: ProductProfile,
  version: ContentVersion,
  config: LocalizationConfig,
  channel: Channel,
  snapshotKey: string,
  locale: Locale,
  signal: AbortSignal,
  zhihuSources?: ZhihuSourceRef[],
  zhihuPosts: ZhihuReference[] = [],
): Promise<ConsumerFeedback[] | null> {
  const targetAsset =
    version.assets.find(a => a.channel === channel) ??
    version.assets.find(a => config.channels.includes(a.channel)) ??
    version.assets[0];
  const resolvedChannel = targetAsset?.channel ?? channel;
  const sections = targetAsset?.sections ?? [{ label: 'Selling Points', text: version.sellingPoints.map(p => p.localized).join('\n') }];
  const sampleCopy = `${resolvedChannel}: ${sections.map(s => `${s.label}: ${s.text}`).join(' | ')}`;
  const safeSources = zhihuSources?.slice(0, 3);

  const res = await postStage<{ feedback: ConsumerFeedback[] }>(
    {
      stage: 'focus-group',
      zhihuPosts: zhihuPosts.slice(0, 5).map(({ id, author, excerpt }) => ({ id, author, excerpt: excerpt.slice(0, 1200) })),
      locale,
      copyLanguage: config.copyLanguage ?? 'en',
      market: config.market.name,
      audience: config.audience.name,
      channel: resolvedChannel,
      productName: profile.name,
      sellingPoints: version.sellingPoints.map(p => p.localized),
      sections,
      sampleCopy: sampleCopy.slice(0, 2000),
      ...(safeSources?.length ? { zhihuSources: safeSources } : {}),
    },
    signal,
  );
  if (!res?.feedback) return null;
  return res.feedback.map(item => ({
    ...item,
    testedChannel: resolvedChannel,
    testedSnapshotKey: snapshotKey,
  }));
}

export async function runGetRunRefine(
  profile: ProductProfile,
  previous: ContentVersion,
  feedback: ConsumerFeedback[],
  config: LocalizationConfig,
  locale: Locale,
  signal: AbortSignal,
  options?: {
    description?: string;
    baselineVersion?: ContentVersion;
    zhihuPosts?: ZhihuReference[];
  },
): Promise<ContentVersion | null> {
  const baseline = options?.baselineVersion ?? previous;
  const previousAssets = baseline.assets
    .filter(a => config.channels.includes(a.channel))
    .map(a => ({
      channel: a.channel,
      sections: a.sections.map(s => ({ label: s.label, text: s.text })),
    }));
  const currentDraftAssets =
    previous.number !== baseline.number
      ? previous.assets
          .filter(a => config.channels.includes(a.channel))
          .map(a => ({
            channel: a.channel,
            sections: a.sections.map(s => ({ label: s.label, text: s.text })),
          }))
      : undefined;
  const feedbackItems = feedback.slice(0, 3).map(item => ({
    personaName: item.persona.name,
    profile: item.persona.profile,
    comment: item.comment,
    trustConcerns: item.trustConcerns,
    ...(item.testedChannel ? { testedChannel: item.testedChannel } : {}),
    ...(item.issue?.sectionLabel ? { sectionLabel: item.issue.sectionLabel } : {}),
    ...(item.issue?.quoteVerified && item.issue.quote ? { quote: item.issue.quote } : {}),
    ...(item.issue?.suggestedDirection ? { suggestedDirection: item.issue.suggestedDirection } : {}),
    ...(item.sourceIds?.length ? { sourceIds: item.sourceIds.slice(0, 2) } : {}),
  }));

  // Use the connection captured when feedback was generated.
  const sourceById = new Map<string, ZhihuSourceRef>();
  for (const fb of feedback) {
    for (const s of fb.matchedSources ?? []) sourceById.set(s.id, s);
  }
  const mergedSources = [...sourceById.values()].slice(0, 3);

  const res = await postStage<{
    sellingPoints: Array<{ localized: string; highlight: string; reason: string; reasonZh?: string; sourceIds: string[]; groundingStatus: 'grounded' | 'unverified_hypothesis' }>;
    assets: PlatformAsset[];
    changes: string[];
    changesZh?: string[];
    revisionTraces?: VersionRevisionTrace[];
  }>(
    {
      stage: 'refine',
      zhihuPosts: (options?.zhihuPosts ?? []).slice(0, 5).map(({ id, author, excerpt }) => ({ id, author, excerpt: excerpt.slice(0, 1200) })),
      locale,
      copyLanguage: config.copyLanguage ?? 'en',
      market: config.market.name,
      audience: config.audience.name,
      channels: config.channels,
      productName: profile.name,
      ...(options?.description?.trim() ? { description: options.description.trim() } : {}),
      points: previous.sellingPoints.map(({ original, literal, localized }) => ({
        original,
        literal,
        localized,
      })),
      ...(previousAssets.length ? { previousAssets } : {}),
      ...(currentDraftAssets?.length ? { currentDraftAssets } : {}),
      feedback: feedback.map(
        item => `${item.persona.profile}: "${item.comment}" | Trust concern: ${item.trustConcerns} | ${item.groundingStatus === 'grounded' ? `Source IDs: ${item.sourceIds.join(', ')}` : 'Unverified hypothesis / 待验证假设'}`,
      ),
      ...(feedbackItems.length ? { feedbackItems } : {}),
      ...(mergedSources.length ? { zhihuSources: mergedSources } : {}),
    },
    signal,
  );
  if (!res) return null;

  return {
    number: 2,
    source: 'getrun',
    sellingPoints: previous.sellingPoints.map((point, i) => {
      const sp = res.sellingPoints[i];
      return {
        ...point,
        localized: sp.localized,
        sourceIds: sp.sourceIds,
        groundingStatus: sp.groundingStatus,
        highlight: sp.highlight,
        reason: sp.reason,
        ...(sp.reasonZh ? { reasonZh: sp.reasonZh } : {}),
      };
    }),
    assets: res.assets,
    changes: res.changes,
    ...(res.changesZh ? { changesZh: res.changesZh } : {}),
    ...(res.revisionTraces?.length ? { revisionTraces: res.revisionTraces } : {}),
    ...(mergedSources.length ? { referencedSources: mergedSources } : {}),
  };
}

export async function runGetRunCopilot(
  params: {
    locale: Locale;
    requestId: string;
    profile: ProductProfile;
    description: string;
    config: LocalizationConfig;
    channel: Channel;
    asset: PlatformAsset;
    risks: CulturalRisk[];
    zhihuInsights?: ZhihuInsightPack;
    zhihuSources?: ZhihuSourceRef[];
    feedback?: ConsumerFeedback[];
    targetCritique?: CopilotTargetCritique;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    instruction: string;
  },
  signal: AbortSignal,
): Promise<{ reply: string; blockedReason?: string; edits: CopilotEdit[] } | null> {
  const highRisks = params.risks
    .filter(r => r.level === 'High' || r.level === 'Medium')
    .slice(0, 5)
    .map(r => ({
      dimension: r.dimension,
      original: r.original,
      recommendation: r.recommendation,
    }));

  const zhihuContext = params.zhihuInsights
    ? {
        source: params.zhihuInsights.source,
        brief: params.zhihuInsights.zhidaBrief?.slice(0, 600),
        snippets: params.zhihuInsights.items.slice(0, 3).map(item => `${item.title}: ${item.excerpt}`.slice(0, 180)),
      }
    : undefined;

  const focusGroupCritiques = params.feedback
    ?.slice(0, 3)
    .map(f => `${f.persona.profile}: ${f.trustConcerns}`.slice(0, 240));

  return postStage<{ reply: string; blockedReason?: string; edits: CopilotEdit[] }>(
    {
      stage: 'copilot',
      locale: params.locale,
      copyLanguage: params.config.copyLanguage ?? 'en',
      requestId: params.requestId,
      market: params.config.market.name,
      audience: params.config.audience.name,
      channel: params.channel,
      productName: params.profile.name,
      description: params.description.trim(),
      currentSections: params.asset.sections,
      highRisks,
      zhihuContext,
      zhihuSources: params.zhihuSources?.slice(0, 3),
      focusGroupCritiques,
      targetCritique: params.targetCritique,
      history: params.history.slice(-8).map(m => ({ role: m.role, content: m.content.slice(0, 600) })),
      instruction: params.instruction.trim().slice(0, 500),
    },
    signal,
  );
}
