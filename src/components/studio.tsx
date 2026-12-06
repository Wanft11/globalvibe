'use client';

import {
  AudioLines,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  FileInput,
  FlaskConical,
  Globe2,
  Radar,
  RotateCcw,
  Sparkles,
  Moon,
  Sun,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  CampaignError,
  checkGetRunStatus,
  runGetRunCopilot,
  runGetRunDiagnose,
  runGetRunFocusGroup,
  runGetRunRefine,
  type GetRunStatus,
} from '@/domain/campaign-client';
import { buildDimensionQueries } from '@/lib/zhihu-query-matrix';
import { complianceSearchOutcome, type ComplianceSearchOutcome } from '@/lib/compliance-search';
import { generateComplianceChecklist } from '@/domain/compliance-checklist';
import { runDeterministicComplianceRules } from '@/domain/compliance-rules';
import { fanoutLocales, localeStatus, type LocaleAssetMap, type LocaleViolationMap } from '@/domain/locale-fanout';
import { defaultGlossary, resolveTargetLocales, type BrandGlossary } from '@/lib/brand-glossary';
import { LocalePanel } from './locale-panel';
import { audiences, channels, demoList, demoPresets, findDemoPreset, markets } from '@/domain/mock-data';
import { mockServices } from '@/domain/mock-services';
import { localizationServices } from '@/domain/services';
import { fetchZhidaSummary, fetchZhihuInsights, ZhihuClientError } from '@/domain/zhihu-client';
import type {
  AiMode,
  Channel,
  ConsumerFeedback,
  CopilotEdit,
  CopilotMessage,
  CopilotTargetCritique,
  CulturalRisk,
  DemoCaseId,
  Locale,
  LocalizationConfig,
  MarketingIdeaCard,
  PersonaArchetype,
  PlatformAsset,
  ProductInput,
  ProductProfile,
  ColorMode,
  VisualTheme,
  WorkflowState,
  ZhihuErrorCode,
  ZhihuInsightPack,
  ZhihuReference,
  ZhihuSourceRef,
} from '@/domain/types';
import { assetFingerprint, draftFeedbackStatus } from '@/lib/campaign-editing';
import {
  clearPersistedCampaignDraft,
  downloadCampaignSnapshotJson,
  loadPersistedCampaignDraft,
  MAX_SNAPSHOT_BYTES,
  parsePersistedCampaignJson,
  savePersistedCampaignDraft,
  serializeCampaignSnapshot,
  type LocaleDrafts,
  type PersistedCampaignSnapshot,
} from '@/lib/campaign-persistence';
import { compressImageToDataUrl } from '@/lib/export-assets';
import { translate } from './common';
import { CopyCopilot } from './copy-copilot';
import { CreatorWorkspace } from './creator-workspace';
import { CreativeWorkspace } from './creative-workspace';
import { Intelligence } from './intelligence';
import { IdeaHub } from './idea-hub';
import { ZhihuRecommendations } from './zhihu-recommendations';
import type { ZhihuAngle } from '@/domain/zhihu-recommendations';
import { ProductBrief } from './product-brief';
import { productPreviewSource } from '@/lib/product-image';
import { languages } from '@/lib/languages';
import { languagePreference } from '@/lib/language-preferences';
import { LanguageSelector } from './language-selector';
import { Welcome } from './welcome';
import { Button } from './ui/button';

const emptyInput: ProductInput = { description: '' };
const steps = [
  { label: 'Input', zh: '输入', icon: FileInput },
  { label: 'Diagnose', zh: '诊断', icon: Radar },
  { label: 'Create', zh: '创作', icon: Sparkles },
  { label: 'Validate', zh: '验证', icon: FlaskConical },
];

const interfaceLanguage = languagePreference('globalvibe-interface-language', 'zh');
const campaignLanguage = languagePreference('globalvibe-campaign-language', 'en');

const COLOR_MODE_KEY = 'globalvibe-color-mode';
const colorModeListeners = new Set<() => void>();
let colorModeMemoryOverride: ColorMode | null = null;

function subscribeColorMode(listener: () => void) {
  const onStorage = () => {
    colorModeMemoryOverride = null;
    listener();
  };
  colorModeListeners.add(listener);
  window.addEventListener('storage', onStorage);
  const systemMode = window.matchMedia('(prefers-color-scheme: dark)');
  systemMode.addEventListener('change', listener);
  return () => {
    colorModeListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
    systemMode.removeEventListener('change', listener);
  };
}

function getColorModeSnapshot(): ColorMode {
  if (colorModeMemoryOverride) return colorModeMemoryOverride;
  try {
    const saved = window.localStorage.getItem(COLOR_MODE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage restrictions
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getColorModeServerSnapshot(): ColorMode {
  return 'light';
}

function makeCopilotRequestId(op: number): string {
  return `cp-${Date.now()}-${op}-${Math.random().toString(36).slice(2, 8)}`;
}

export function Studio() {
  const [welcome, setWelcome] = useState(true);
  const locale = useSyncExternalStore(interfaceLanguage.subscribe, interfaceLanguage.getSnapshot, interfaceLanguage.getServerSnapshot);
  const setLocale = interfaceLanguage.set;
  const copyLanguage = useSyncExternalStore(campaignLanguage.subscribe, campaignLanguage.getSnapshot, campaignLanguage.getServerSnapshot);
  const colorMode = useSyncExternalStore(subscribeColorMode, getColorModeSnapshot, getColorModeServerSnapshot);
  const [targetLocales, setTargetLocales] = useState<Locale[]>([copyLanguage]);
  const [glossary, setGlossary] = useState<BrandGlossary>(defaultGlossary);
  const [localeDrafts, setLocaleDrafts] = useState<LocaleDrafts>({});
  const [retryingLocale, setRetryingLocale] = useState<Locale>();
  const [draftReady, setDraftReady] = useState(false);
  const [persistenceError, setPersistenceError] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  const projectFile = useRef<HTMLInputElement>(null);
  const [localeViolations, setLocaleViolations] = useState<LocaleViolationMap>({});
  const [localeFailed, setLocaleFailed] = useState<Locale[]>([]);
  const [getrun, setGetrun] = useState<GetRunStatus>({ configured: false, model: null });
  const [creatorSearchConfigured, setCreatorSearchConfigured] = useState<boolean | null>(null);
  const [aiMode, setAiMode] = useState<AiMode>('mock');
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const [projectToolsOpen, setProjectToolsOpen] = useState(false);
  const projectToolsButton = useRef<HTMLButtonElement>(null);
  const [visualTheme, setVisualTheme] = useState<VisualTheme>('indigo');

  const [input, setInput] = useState<ProductInput>(emptyInput);
  const [market, setMarket] = useState('us');
  const [audience, setAudience] = useState('general');
  const [custom, setCustom] = useState('');
  const [selected, setSelected] = useState<Channel[]>(['TikTok', 'Instagram', 'Website']);
  const [dirty, setDirty] = useState(false);

  const [flow, setFlow] = useState<WorkflowState>({ status: 'empty' });
  const [channel, setChannel] = useState<Channel>('TikTok');
  const [version, setVersion] = useState<1 | 2>(1);
  const [refining, setRefining] = useState(false);
  const [error, setError] = useState<'localize' | 'test' | 'refine'>();
  const [imageError, setImageError] = useState(false);
  const [campaignError, setCampaignError] = useState<string>();
  const [localizationFailure, setLocalizationFailure] = useState<string>();
  const [zhihuInsights, setZhihuInsights] = useState<ZhihuInsightPack>();
  const [selectedZhihuIds, setSelectedZhihuIds] = useState<string[]>([]);
  const [knownZhihuSources, setKnownZhihuSources] = useState<Record<string, ZhihuSourceRef>>({});
  const [zhihuLoading, setZhihuLoading] = useState(false);
  const [zhidaLoading, setZhidaLoading] = useState(false);
  const [zhihuError, setZhihuError] = useState<ZhihuErrorCode>();
  const [zhidaError, setZhidaError] = useState<ZhihuErrorCode>();
  const [workspaceTab, setWorkspaceTab] = useState<'campaign' | 'creators' | 'ideas'>('campaign');
  const [copilotScope, setCopilotScope] = useState<{ label: string; text?: string }>();
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotMessages, setCopilotMessages] = useState<CopilotMessage[]>([]);
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotUndo, setCopilotUndo] = useState<{
    versionNumber: 1 | 2;
    channel: Channel;
    previousAsset: PlatformAsset;
    appliedSnapshotKey: string;
    messageId: string;
  }>();

  const campaignRequest = useRef<AbortController>(null);
  const zhihuRequest = useRef<AbortController>(null);
  const zhidaRequest = useRef<AbortController>(null);
  const copilotRequest = useRef<AbortController>(null);
  const copilotOp = useRef(0);
  const zhihuLastQuery = useRef<string | undefined>(undefined);
  const zhihuContext = useRef<{
    profile: ProductProfile;
    description: string;
    config: LocalizationConfig;
    risks: CulturalRisk[];
  }>(null);
  const zhihuProductEpoch = useRef(0);
  const zhihuSearchOp = useRef(0);
  const demoMenuRef = useRef<HTMLDivElement>(null);
  const blobUrls = useRef<Set<string>>(new Set());
  const imageUploadEpoch = useRef(0);
  const operation = useRef(0);

  const t = translate(locale);
  const result = 'result' in flow ? flow.result : undefined;
  const feedback = 'feedback' in flow ? flow.feedback : undefined;
  const activeVersion = result?.versions.find(item => item.number === version);
  const activeAsset = activeVersion?.assets.find(item => item.channel === channel);
  const activeLocale = result?.config.copyLanguage ?? copyLanguage;
  const localeAssets: LocaleAssetMap = {};
  for (const [code, draft] of Object.entries(localeDrafts)) {
    localeAssets[code as Locale] = draft.flow.result.versions[0]?.assets;
  }
  if (result?.versions[0]?.assets.length) localeAssets[activeLocale] = result.versions[0].assets;
  const busy = flow.status === 'analyzing' || flow.status === 'creating' || flow.status === 'testing' || refining;
  const draftLocales = Object.keys(localeAssets) as Locale[];
  const activeMarketProfile = result?.config.market ?? (markets.find(item => item.id === market) ?? markets[0]);
  const deterministicRuleHits = runDeterministicComplianceRules({
    marketId: activeMarketProfile.id,
    copyLanguage: result?.config.copyLanguage ?? copyLanguage,
    briefText: result?.sourceDescription ?? input.description,
    assets: activeVersion?.assets ?? [],
  });
  const complianceSnippetsMap = new Map<string, { title: string; url: string; content: string }>();
  if (zhihuInsights?.source === 'live') {
    for (const item of zhihuInsights.items) {
      complianceSnippetsMap.set(item.url, { title: item.title, url: item.url, content: item.excerpt });
    }
  }
  for (const src of Object.values(knownZhihuSources)) {
    if (!complianceSnippetsMap.has(src.url)) {
      complianceSnippetsMap.set(src.url, { title: src.title, url: src.url, content: src.excerpt });
    }
  }
  const productCategoryText = result?.profile.name ?? input.description;
  const complianceChecklist = generateComplianceChecklist(
    productCategoryText,
    activeMarketProfile.name,
    [...complianceSnippetsMap.values()],
  );
  const copilotSnapshotKey =
    result && activeVersion && activeAsset
      ? `${result.profile.name}|${result.config.market.id}|v${activeVersion.number}|${channel}|${assetFingerprint(activeAsset)}`
      : '';
  const feedbackStatus = draftFeedbackStatus(feedback ?? [], channel, copilotSnapshotKey);
  const step =
    flow.status === 'empty' || flow.status === 'ready'
      ? 0
      : flow.status === 'analyzing'
        ? 1
        : flow.status === 'creating' || flow.status === 'generated'
          ? 2
          : 3;

  const matchedPreset = findDemoPreset(input);
  const project = result
    ? locale === 'zh'
      ? result.profile.nameZh ?? result.profile.name
      : result.profile.name
    : matchedPreset
      ? locale === 'zh'
        ? matchedPreset.profile.nameZh ?? matchedPreset.profile.name
        : matchedPreset.profile.name
      : t('Untitled project', '未命名项目');

  useEffect(() => {
    checkGetRunStatus().then(status => {
      setGetrun(status);
      if (status.configured) setAiMode('live');
    });
  }, []);

  useEffect(() => {
    const activeSrcs = new Set([input.image?.src, result?.image?.src].filter(Boolean));
    for (const url of Array.from(blobUrls.current)) {
      if (!activeSrcs.has(url)) {
        URL.revokeObjectURL(url);
        blobUrls.current.delete(url);
      }
    }
  }, [input.image?.src, result?.image?.src]);

  useEffect(() => {
    const urls = blobUrls.current;
    return () => {
      campaignRequest.current?.abort();
      zhihuRequest.current?.abort();
      zhidaRequest.current?.abort();
      copilotRequest.current?.abort();
      for (const url of Array.from(urls)) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = languages[locale].html;
  }, [locale]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/creators', { signal: controller.signal, cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(data => setCreatorSearchConfigured(data?.discoveryConfigured === true))
      .catch(() => { if (!controller.signal.aborted) setCreatorSearchConfigured(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.colorMode = colorMode;
    document.documentElement.style.colorScheme = colorMode;
  }, [colorMode]);

  function toggleColorMode() {
    const next: ColorMode = colorMode === 'dark' ? 'light' : 'dark';
    try {
      window.localStorage.setItem(COLOR_MODE_KEY, next);
      colorModeMemoryOverride = null;
    } catch {
      colorModeMemoryOverride = next;
    }
    colorModeListeners.forEach(listener => listener());
  }

  useEffect(() => {
    if (!demoMenuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (demoMenuRef.current && !demoMenuRef.current.contains(e.target as Node)) {
        setDemoMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [demoMenuOpen]);

  function buildConfig(mktId = market, audId = audience, customText = custom, chs = selected): LocalizationConfig {
    const baseAudience = audiences.find(item => item.id === audId) ?? audiences[4];
    return {
      market: markets.find(item => item.id === mktId) ?? markets[0],
      audience: audId === 'custom' ? { ...baseAudience, name: customText.trim(), zh: customText.trim() } : baseAudience,
      channels: [...chs],
      copyLanguage,
    };
  }

  function resetCopilotState() {
    setCopilotScope(undefined);
    setWorkspaceTab('campaign');
    copilotOp.current++;
    copilotRequest.current?.abort();
    setCopilotMessages([]);
    setCopilotLoading(false);
    setCopilotUndo(undefined);
  }

  function resetZhihuState() {
    zhihuProductEpoch.current++;
    zhihuSearchOp.current++;
    zhihuRequest.current?.abort();
    zhidaRequest.current?.abort();
    zhihuContext.current = null;
    zhihuLastQuery.current = undefined;
    setZhihuInsights(undefined);
    setSelectedZhihuIds([]);
    setKnownZhihuSources({});
    setZhihuLoading(false);
    setZhidaLoading(false);
    setZhihuError(undefined);
    setZhidaError(undefined);
  }

  function toSourceRef(item: ZhihuReference): ZhihuSourceRef {
    return {
      id: item.id,
      title: item.title,
      url: item.url,
      author: item.author || '知乎出海答主',
      ...(item.authorBadge ? { authorBadge: item.authorBadge } : {}),
      excerpt: item.excerpt,
      ...(item.featuredComments?.length ? { featuredComments: item.featuredComments } : {}),
      ...(item.livedContext ? { livedContext: item.livedContext } : {}),
      ...(item.proofToken ? { proofToken: item.proofToken } : {}),
    };
  }

  async function triggerZhihuSearch(
    profile: ProductProfile,
    description: string,
    config: LocalizationConfig,
    risks: CulturalRisk[],
    customQuery?: string,
    keepExisting = false,
  ) {
    if (!keepExisting) {
      zhihuProductEpoch.current++;
      zhidaRequest.current?.abort();
      setZhidaLoading(false);
      setZhidaError(undefined);
      setZhihuInsights(undefined);
      setSelectedZhihuIds([]);
      setKnownZhihuSources({});
    }
    const searchOp = ++zhihuSearchOp.current;
    zhihuRequest.current?.abort();
    zhihuContext.current = { profile, description, config, risks };
    zhihuLastQuery.current = customQuery;
    const controller = new AbortController();
    zhihuRequest.current = controller;
    setZhihuError(undefined);
    setZhihuLoading(true);
    try {
      const pack = await fetchZhihuInsights(
        { profile, description, config, risks, query: customQuery },
        controller.signal,
      );
      if (searchOp !== zhihuSearchOp.current) return;
      if (pack.source === 'live' && pack.items.length > 0) {
        const mapped = Object.fromEntries(pack.items.map(it => [it.id, toSourceRef(it)]));
        setKnownZhihuSources(prev => (keepExisting ? { ...prev, ...mapped } : mapped));
        setSelectedZhihuIds(prev =>
          keepExisting && prev.length > 0 ? prev.slice(0, 3) : pack.items.map(it => it.id).slice(0, 3),
        );
      } else if (!keepExisting) {
        setSelectedZhihuIds([]);
      }
      setZhihuInsights(prev =>
        keepExisting && prev?.zhidaBrief
          ? {
              ...pack,
              zhidaBrief: prev.zhidaBrief,
              zhidaLocale: prev.zhidaLocale,
              zhidaSource: prev.zhidaSource,
              zhidaDegradedReason: prev.zhidaDegradedReason,
            }
          : pack,
      );
      return pack;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (searchOp === zhihuSearchOp.current) {
        setZhihuError(err instanceof ZhihuClientError ? err.code : 'upstream');
      }
    } finally {
      if (searchOp === zhihuSearchOp.current) setZhihuLoading(false);
    }
  }

  function restoreDraft(snapshot: PersistedCampaignSnapshot) {
    operation.current++;
    campaignRequest.current?.abort();
    resetZhihuState();
    resetCopilotState();
    campaignLanguage.set(snapshot.copyLanguage);
    setWelcome(!snapshot.inStudio);
    setInput(snapshot.input);
    setMarket(snapshot.market);
    setAudience(snapshot.audience);
    setCustom(snapshot.custom);
    setSelected(snapshot.selected);
    setGlossary(snapshot.glossary);
    setTargetLocales(snapshot.targetLocales ?? [snapshot.copyLanguage]);
    setLocaleDrafts(snapshot.localeDrafts ?? {});
    setLocaleFailed(snapshot.failedLocales ?? []);
    setLocaleViolations({});
    setRetryingLocale(undefined);
    setDirty(snapshot.dirty);
    setFlow(snapshot.flow);
    setChannel(snapshot.channel);
    setVersion(snapshot.version);
    setVisualTheme(snapshot.visualTheme);
    setRefining(false);
    setError(undefined);
    setCampaignError(undefined);
    setLocalizationFailure(undefined);
    setImageError(false);
    if ('result' in snapshot.flow) {
      const { profile, config, risks, sourceDescription } = snapshot.flow.result;
      void triggerZhihuSearch(profile, sourceDescription ?? snapshot.input.description, config, risks);
    }
  }

  // Restore browser storage after hydration.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const snapshot = loadPersistedCampaignDraft();
    if (snapshot) restoreDraft(snapshot);
    setDraftReady(true);
    // Mount-only hydration. The stored draft supersedes initial browser preferences.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!draftReady || flow.status === 'analyzing' || flow.status === 'creating'
      || flow.status === 'testing' || refining) return;
    if (welcome && flow.status === 'empty' && !input.description && !input.image) return;
    const snapshot = serializeCampaignSnapshot({
      inStudio: !welcome, input, market, audience, custom, selected, copyLanguage, glossary,
      dirty, flow, channel, version, visualTheme, targetLocales, failedLocales: localeFailed, localeDrafts,
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaveFailed(!savePersistedCampaignDraft(snapshot));
  }, [draftReady, welcome, input, market, audience, custom, selected, copyLanguage, glossary,
    dirty, flow, channel, version, visualTheme, targetLocales, localeFailed, localeDrafts, refining]);

  function exportProject() {
    const snapshot = serializeCampaignSnapshot({
      inStudio: true, input, market, audience, custom, selected, copyLanguage, glossary,
      dirty, flow, channel, version, visualTheme, targetLocales, failedLocales: localeFailed, localeDrafts,
    }, { stripProofTokens: true });
    if (!downloadCampaignSnapshotJson(snapshot, result?.profile.name ?? 'localchemy')) {
      setPersistenceError(translate(locale)('Project exceeds the 4 MB export limit.', '项目超过 4 MB 导出限制。'));
      return;
    }
    setPersistenceError('');
  }

  async function importProject(file: File) {
    try {
      if (file.size > MAX_SNAPSHOT_BYTES) throw new Error('Snapshot exceeds 4 MB.');
      const parsed = parsePersistedCampaignJson(await file.text());
      if (!parsed.ok) throw new Error(parsed.error);
      restoreDraft({ ...parsed.snapshot, inStudio: true });
      setPersistenceError('');
    } catch (failure) {
      setPersistenceError(`${translate(locale)('Project import failed', '项目导入失败')} · ${failure instanceof Error ? failure.message : 'Invalid project file.'}`);
    }
  }

  function openLocaleDraft(code: Locale) {
    const draft = localeDrafts[code];
    if (code === activeLocale || !draft || !('result' in flow) || busy || retryingLocale) return;
    const previous = activeLocale;
    setLocaleDrafts(drafts => {
      const next = { ...drafts };
      delete next[code];
      if (flow.result.versions[0]?.assets.length) next[previous] = { flow, version };
      return next;
    });
    const switched = { ...draft.flow.result, image: draft.flow.result.image ?? result?.image ?? input.image };
    setFlow({ ...draft.flow, result: switched });
    setVersion(draft.version);
    if (!switched.config.channels.includes(channel)) setChannel(switched.config.channels[0]);
    resetCopilotState();
    setCopilotOpen(false);
    setError(undefined);
    setCampaignError(undefined);
  }

  async function retryLocaleDraft(code: Locale) {
    if (!result || !localeFailed.includes(code) || dirty || busy || retryingLocale || !getrun.configured || aiMode !== 'live') return;
    const run = ++operation.current;
    const controller = new AbortController();
    campaignRequest.current = controller;
    setRetryingLocale(code);
    try {
      const points = result.versions[0].sellingPoints;
      const retry = await fanoutLocales({
        profile: result.profile,
        description: result.sourceDescription ?? input.description,
        sellingPoints: points,
        config: result.config,
        targetLocales: [code],
        zhihuSources: selectedZhihuIds.map(id => knownZhihuSources[id]).filter(source => source?.proofToken),
        glossary,
        signal: controller.signal,
      });
      const assets = retry.assets[code];
      if (run !== operation.current || !assets?.length) return;
      const draft: LocaleDrafts[Locale] = {
        version: 1,
        flow: { status: 'generated', result: {
          ...result,
          config: { ...result.config, copyLanguage: code },
          versions: [{ number: 1, source: 'getrun', sellingPoints: points, assets, changes: [] }],
        } },
      };
      if (activeLocale === code && !activeVersion?.assets.length) {
        setFlow(draft.flow);
        setVersion(1);
        resetCopilotState();
        setCopilotOpen(false);
      } else {
        setLocaleDrafts(drafts => ({ ...drafts, [code]: draft }));
      }
      setLocaleViolations(previous => ({ ...previous, [code]: retry.violations[code] }));
      setLocaleFailed(previous => previous.filter(failed => failed !== code));
    } catch {
      // Keep this locale marked failed so it can be retried again.
    } finally {
      if (run === operation.current) setRetryingLocale(undefined);
    }
  }

  function clearLanguageDrafts() {
    setLocaleDrafts({});
    setLocaleViolations({});
    setLocaleFailed([]);
    setRetryingLocale(undefined);
  }

  function handleSelectChannel(next: Channel) {
    setCopilotScope(undefined);
    copilotOp.current++;
    copilotRequest.current?.abort();
    setCopilotLoading(false);
    setChannel(next);
  }

  function handleSelectVersion(next: 1 | 2) {
    setCopilotScope(undefined);
    copilotOp.current++;
    copilotRequest.current?.abort();
    setCopilotLoading(false);
    setVersion(next);
  }

  function handleToggleAiMode() {
    copilotOp.current++;
    copilotRequest.current?.abort();
    setCopilotLoading(false);
    setAiMode(mode => (mode === 'live' ? 'mock' : 'live'));
  }

  function buildSimulatedCopilotReply(
    instruction: string,
    targetAsset: PlatformAsset,
    targetLocale: Locale,
  ): { reply: string; blockedReason?: string; edits: CopilotEdit[] } {
    const blockedMatch =
      /\b(?:FDA|UL|CE|FCC|TSA|halal|whitening|bleaching|wines?|champagnes?|cocktails?)\b|(?:^|[^\d.])100\s*%|(?:^|\s)#\s*1\b|绝对|销冠|第一|美白|红酒|酒精/i.test(
        instruction,
      );
    const scopedLabel = instruction.match(/^Edit only the section "([^"]+)"/)?.[1];
    const first = targetAsset.sections.find(section => section.label === scopedLabel) ?? targetAsset.sections[0];
    if (blockedMatch) {
      return {
        reply:
          targetLocale === 'zh'
            ? '当前处于模拟模式：已拦截未核验认证或敏感违规词请求，仅保留符合海外平台规范的既有表达。'
            : 'Simulation mode: blocked unverified certification or sensitive wording and kept the copy compliant.',
        blockedReason:
          targetLocale === 'zh'
            ? '合规护栏：原商品简报未提供对应认证或绝对化依据，严禁直接写入海外推广文案。'
            : 'Compliance guardrail: unverified certifications or absolute claims cannot be added without brief evidence.',
        edits: [],
      };
    }
    if (!first) {
      return {
        reply: targetLocale === 'zh' ? '当前渠道暂无可修改字段。' : 'No editable sections available for this channel.',
        edits: [],
      };
    }
    const tweaked = /口语|conversational|自然|casual/i.test(instruction)
      ? `Picture this: ${first.text.replace(/^POV:\s*/i, '')}`
      : /真诚|去营销|克制|authentic|salesy/i.test(instruction)
        ? first.text.replace(/!+/g, '.').replace(/\b(ultimate|revolutionary|best)\b/gi, 'practical')
        : first.text.replace(/!+/g, '.').replace(/\s+/g, ' ').trim();
    const campaignLocale = result?.config.copyLanguage ?? 'en';
    if (campaignLocale !== 'en') {
      return {
        reply: targetLocale === 'zh' ? '此语种的 AI 改写需要实时模式。' : 'AI rewrites for this language require live mode.',
        edits: [],
      };
    }
    const finalTweaked = tweaked === first.text ? `Quick note: ${first.text}` : tweaked;
    return {
      reply:
        targetLocale === 'zh'
          ? `已按你的要求（模拟模式）微调 ${targetAsset.channel} 的「${first.label}」，请核对下方 Diff 后点击应用。`
          : `Refined "${first.label}" for ${targetAsset.channel} (Simulation Mode). Review the diff below before applying.`,
      edits: [
        {
          label: first.label,
          oldText: first.text,
          newText: finalTweaked,
          reason: targetLocale === 'zh' ? '按指令调整表达语态（模拟模式示例）' : 'Adjusted tone per instruction (simulation preview)',
        },
      ],
    };
  }

  async function sendCopilotInstruction(
    instruction: string,
    retryMeta?: { errorMessageId: string; requestId?: string },
    options?: {
      targetCritique?: CopilotTargetCritique;
      overrideChannel?: Channel;
      overrideAsset?: PlatformAsset;
      overrideSnapshotKey?: string;
      forceReplace?: boolean;
      evidenceSource?: ZhihuSourceRef;
      evidenceEdit?: CopilotEdit;
      communityDraft?: CopilotMessage['communityDraft'];
    },
  ) {
    const trimmed = instruction.trim();
    const targetChannel = options?.overrideChannel ?? channel;
    const targetAsset = options?.overrideAsset ?? activeAsset;
    const snapshotAtSend = options?.overrideSnapshotKey ?? copilotSnapshotKey;
    if (!trimmed || (copilotLoading && !options?.forceReplace) || !result || !activeVersion || !targetAsset) return;

    const op = ++copilotOp.current;
    const targetVersionNumber = activeVersion.number;
    const requestId =
      retryMeta?.requestId ?? makeCopilotRequestId(op);
    const historyForModel = copilotMessages
      .filter((m, idx, arr) => {
        if (m.errorCode) return false;
        if (m.targetChannel !== targetChannel || m.targetVersion !== targetVersionNumber) return false;
        if (m.role === 'user' && arr[idx + 1]?.errorCode) return false;
        return true;
      })
      .slice(-8)
      .map(m => ({ role: m.role, content: m.content }));

    const appendBounded = (prev: CopilotMessage[], next: CopilotMessage) => [...prev, next].slice(-40);

    if (!retryMeta) {
      setCopilotMessages(prev =>
        appendBounded(prev, {
          id: `u-${Date.now()}-${op}`,
          role: 'user',
          content: trimmed,
          targetChannel,
          targetVersion: targetVersionNumber,
        }),
      );
    } else {
      setCopilotMessages(prev => prev.filter(m => m.id !== retryMeta.errorMessageId));
    }

    const useLive = aiMode === 'live' && getrun.configured;
    if (!useLive) {
      const sim = options?.evidenceEdit
        ? { reply: locale === 'zh' ? '已按社区讨论提出一个开场问题。请核对差异后应用。'
          : 'Suggested an opening question based on the community discussion. Review the diff before applying.',
          edits: [options.evidenceEdit], blockedReason: undefined }
        : buildSimulatedCopilotReply(trimmed, targetAsset, locale);
      setCopilotMessages(prev =>
        appendBounded(prev, {
          id: `a-${Date.now()}-${op}`,
          role: 'assistant',
          content: sim.reply,
          blockedReason: sim.blockedReason,
          edits: sim.edits,
          targetChannel,
          targetVersion: targetVersionNumber,
          snapshotKey: snapshotAtSend,
          source: 'simulation',
          communityDraft: options?.communityDraft,
        }),
      );
      return;
    }

    copilotRequest.current?.abort();
    const controller = new AbortController();
    copilotRequest.current = controller;
    setCopilotLoading(true);

    try {
      const res = await runGetRunCopilot(
        {
          locale,
          requestId,
          profile: result.profile,
          description: result.sourceDescription ?? input.description,
          config: result.config,
          channel: targetChannel,
          asset: targetAsset,
          risks: result.risks,
          zhihuInsights,
          zhihuSources: options?.evidenceSource
            ? [options.evidenceSource].filter(source => source.proofToken)
            : selectedZhihuIds.map(id => knownZhihuSources[id]).filter(source => source?.proofToken),
          feedback,
          targetCritique: options?.targetCritique,
          history: historyForModel,
          instruction: trimmed,
        },
        controller.signal,
      );
      if (op !== copilotOp.current) return;
      if (!res) {
        setCopilotMessages(prev =>
          appendBounded(prev, {
            id: `e-${Date.now()}-${op}`,
            role: 'assistant',
            content: '',
            errorCode: 'config',
            targetChannel,
            targetVersion: targetVersionNumber,
            snapshotKey: snapshotAtSend,
            retryInstruction: trimmed,
            retryRequestId: requestId,
            retryTargetCritique: options?.targetCritique,
            retryEvidenceSource: options?.evidenceSource,
            communityDraft: options?.communityDraft,
          }),
        );
        return;
      }
      const editsWithBaseline: CopilotEdit[] = res.edits.map(edit => ({
        ...edit,
        oldText: targetAsset.sections.find(s => s.label === edit.label)?.text,
      }));
      setCopilotMessages(prev =>
        appendBounded(prev, {
          id: `a-${Date.now()}-${op}`,
          role: 'assistant',
          content: res.reply,
          blockedReason: res.blockedReason,
          edits: editsWithBaseline,
          targetChannel,
          targetVersion: targetVersionNumber,
          snapshotKey: snapshotAtSend,
          source: 'live',
          communityDraft: options?.communityDraft,
        }),
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (op === copilotOp.current) {
        const code = err instanceof CampaignError ? err.message : 'upstream';
        setCopilotMessages(prev =>
          appendBounded(prev, {
            id: `e-${Date.now()}-${op}`,
            role: 'assistant',
            content: '',
            errorCode: code,
            targetChannel,
            targetVersion: targetVersionNumber,
            snapshotKey: snapshotAtSend,
            retryInstruction: trimmed,
            retryRequestId: requestId,
            retryTargetCritique: options?.targetCritique,
            retryEvidenceSource: options?.evidenceSource,
            communityDraft: options?.communityDraft,
          }),
        );
      }
    } finally {
      if (op === copilotOp.current) setCopilotLoading(false);
    }
  }

  function applyCommunityAngle(
    angle: Pick<ZhihuAngle, 'channel' | 'hooks' | 'verify'>,
    evidenceSource?: ZhihuSourceRef,
    idea?: { title: string; url?: string },
  ) {
    if (!result || !activeVersion) return;
    const targetAsset = activeVersion.assets.find(asset => asset.channel === angle.channel);
    const section = targetAsset?.sections.find(item => /hook|headline|post title|subject line/i.test(item.label))
      ?? targetAsset?.sections[0];
    if (!targetAsset || !section) return;
    const copyLanguage = result.config.copyLanguage ?? 'en';
    const hook = angle.hooks[copyLanguage === 'zh' ? 0 : 1];
    const openingField = /hook|headline|post title|subject line/i.test(section.label);
    const evidenceEdit = copyLanguage === 'en' || copyLanguage === 'zh' ? {
      label: section.label,
      oldText: section.text,
      newText: openingField ? hook : `${hook} ${section.text}`,
      reason: angle.verify,
    } : undefined;
    const snapshotKey = `${result.profile.name}|${result.config.market.id}|v${activeVersion.number}|${angle.channel}|${assetFingerprint(targetAsset)}`;
    handleSelectChannel(angle.channel);
    setWorkspaceTab('campaign');
    setCopilotOpen(true);
    const prompt = `Edit only the section "${section.label}". Address this buyer question: "${angle.hooks[1]}" Use the linked discussion only to choose the question. Preserve verified brief facts and leave any unsupported claim for checking.`;
    void sendCopilotInstruction(prompt, undefined, {
      overrideChannel: angle.channel,
      overrideAsset: targetAsset,
      overrideSnapshotKey: snapshotKey,
      forceReplace: true,
      evidenceSource,
      evidenceEdit,
      communityDraft: idea && { ...idea, field: section.label, edit: evidenceEdit },
    });
  }

  function useZhihuAngle(angle: ZhihuAngle) {
    applyCommunityAngle(angle, knownZhihuSources[angle.origin.sourceId]);
  }

  function useMarketingIdea(idea: MarketingIdeaCard) {
    if (!activeVersion) return;
    const targetAsset = activeVersion.assets.find(asset => asset.channel === idea.recommendedChannel) ?? activeAsset;
    if (!targetAsset) return;
    const hooks: readonly [string, string] = idea.id === 'idea-pain-flip'
      ? ['日常使用最容易卡在哪里？看一次实际操作。', 'Where does the everyday setup get tricky? Watch it in use.']
      : idea.seasonalContext
        ? ['这个时节用得上吗？先看一个实际场景。', 'How would it fit this season? See one real-use scenario.']
        : ['它适合什么场景？选购之前，先看使用条件。', 'What is it suited for? Check the conditions before choosing.'];
    const source = idea.evidenceSources.find(item => item.isLive && item.proofToken);
    const origin = source?.url ?? idea.evidenceSources.find(item => item.isLive)?.url;
    applyCommunityAngle({
      channel: targetAsset.channel,
      hooks,
      verify: locale === 'zh' ? '核对实际场景、使用条件和产品规格。' : 'Verify the use case, conditions and product specs.',
    }, source ? knownZhihuSources[source.id] : undefined, {
      title: locale === 'zh' ? idea.titleZh : idea.title,
      url: origin && /^https:\/\//i.test(origin) ? origin : undefined,
    });
  }

  function openManualCommunityDraft(message: CopilotMessage) {
    const draft = message.communityDraft;
    if (!draft || !activeAsset || copilotLoading || message.snapshotKey !== copilotSnapshotKey) return;
    const edit = draft.edit;
    if (edit) {
      setCopilotMessages(previous => previous.map(item => item.id === message.id ? {
        ...item,
        content: t('Review this opening before applying it.', '先查看这个开场草稿，再决定是否应用。'),
        errorCode: undefined,
        edits: [edit],
        source: 'simulation',
      } : item));
      return;
    }
    const index = activeAsset.sections.findIndex(section => section.label === draft.field);
    if (index < 0) return;
    setCopilotOpen(false);
    requestAnimationFrame(() => document.getElementById(`edit-section-${index}`)?.focus());
  }

  function fixFeedbackWithCopilot(item: ConsumerFeedback) {
    if (!result || !activeVersion || dirty || draftFeedbackStatus([item], channel, copilotSnapshotKey) !== 'current') return;
    const targetChannel = item.testedChannel ?? channel;
    const targetAsset =
      activeVersion.assets.find(a => a.channel === targetChannel) ??
      activeAsset ??
      activeVersion.assets[0];
    if (!targetAsset) return;

    const resolvedChannel = targetAsset.channel;
    const targetSnapshotKey = `${result.profile.name}|${result.config.market.id}|v${activeVersion.number}|${resolvedChannel}|${assetFingerprint(targetAsset)}`;
    if (resolvedChannel !== channel) {
      handleSelectChannel(resolvedChannel);
    }
    setCopilotOpen(true);

    const sectionLabel = item.issue?.sectionLabel ?? targetAsset.sections[0]?.label ?? 'Copy';
    const concern = locale === 'zh' ? item.trustConcernsZh ?? item.trustConcerns : item.trustConcerns;
    const suggestedDirection =
      locale === 'zh'
        ? item.issue?.suggestedDirectionZh ?? item.issue?.suggestedDirection ?? concern
        : item.issue?.suggestedDirection ?? concern;
    const prompt =
      locale === 'zh'
        ? `请针对海外消费者「${item.persona.name}」对「${sectionLabel}」的槽点（${concern}）进行定向优化：${suggestedDirection}`
        : `Resolve ${item.persona.name}'s critique on "${sectionLabel}" (${concern}): ${suggestedDirection}`;

    const targetCritique: CopilotTargetCritique = {
      personaName: item.persona.name,
      sectionLabel,
      ...(item.issue?.quoteVerified && item.issue.quote ? { quote: item.issue.quote } : {}),
      concern: item.trustConcerns,
      suggestedDirection: item.issue?.suggestedDirection ?? item.trustConcerns,
      ...(item.sourceIds?.length ? { sourceIds: item.sourceIds } : {}),
    };

    void sendCopilotInstruction(prompt, undefined, {
      targetCritique,
      overrideChannel: resolvedChannel,
      overrideAsset: targetAsset,
      overrideSnapshotKey: targetSnapshotKey,
      forceReplace: true,
    });
  }

  function editCampaignAsset(next: PlatformAsset) {
    if (!activeVersion || flow.status === 'testing' || refining || copilotLoading) return;
    setCopilotUndo(undefined);
    setFlow(prev => {
      if (!('result' in prev)) return prev;
      return { ...prev, result: { ...prev.result, versions: prev.result.versions.map(item =>
        item.number === activeVersion.number ? { ...item, assets: item.assets.map(asset => asset.channel === next.channel ? next : asset) } : item,
      ) } };
    });
  }

  function applyCopilotEdits(messageId: string, edits: CopilotEdit[]) {
    if (!result || !activeVersion || !activeAsset || !edits.length) return;
    const msg = copilotMessages.find(m => m.id === messageId);
    if (!msg || msg.applied || msg.discarded || msg.snapshotKey !== copilotSnapshotKey) return;

    const editMap = new Map(edits.map(e => [e.label, e.newText]));
    const updatedSections = activeAsset.sections.map(sec =>
      editMap.has(sec.label) ? { ...sec, text: editMap.get(sec.label)! } : sec,
    );
    const updatedVisual =
      activeAsset.channel === 'Website' && activeAsset.visual && updatedSections.length >= 4
        ? {
            headline: updatedSections[0].text,
            benefits: updatedSections[2].text
              .split(/\n|;|•/)
              .map(line => line.trim().replace(/^[-•*]\s*/, ''))
              .filter(Boolean)
              .slice(0, 4),
            cta: updatedSections[3].text,
          }
        : activeAsset.visual;

    const updatedAsset: PlatformAsset = {
      ...activeAsset,
      sections: updatedSections,
      visual: updatedVisual,
    };

    const appliedSnapshotKey = `${result.profile.name}|${result.config.market.id}|v${activeVersion.number}|${channel}|${assetFingerprint(updatedAsset)}`;

    setCopilotUndo({
      versionNumber: activeVersion.number,
      channel,
      previousAsset: activeAsset,
      appliedSnapshotKey,
      messageId,
    });
    setFlow(prev => {
      if (!('result' in prev)) return prev;
      return {
        ...prev,
        result: {
          ...prev.result,
          versions: prev.result.versions.map(ver =>
            ver.number === activeVersion.number
              ? { ...ver, assets: ver.assets.map(a => (a.channel === channel ? updatedAsset : a)) }
              : ver,
          ),
        },
      };
    });
    setCopilotMessages(prev => prev.map(m => (m.id === messageId ? { ...m, applied: true } : m)));
  }

  function undoCopilotApply() {
    if (!copilotUndo || !result || copilotSnapshotKey !== copilotUndo.appliedSnapshotKey) return;
    const { versionNumber, channel: undoChannel, previousAsset, messageId } = copilotUndo;
    setFlow(prev => {
      if (!('result' in prev)) return prev;
      return {
        ...prev,
        result: {
          ...prev.result,
          versions: prev.result.versions.map(ver =>
            ver.number === versionNumber
              ? { ...ver, assets: ver.assets.map(a => (a.channel === undoChannel ? previousAsset : a)) }
              : ver,
          ),
        },
      };
    });
    setCopilotMessages(prev => prev.map(m => (m.id === messageId ? { ...m, applied: false } : m)));
    setCopilotUndo(undefined);
  }

  function toggleZhihuSource(item: ZhihuReference) {
    if (!zhihuInsights || zhihuInsights.source !== 'live') return;
    setKnownZhihuSources(prev => ({ ...prev, [item.id]: toSourceRef(item) }));
    setSelectedZhihuIds(prev => {
      if (prev.includes(item.id)) return prev.filter(id => id !== item.id);
      const next = [...prev, item.id];
      return next.length > 3 ? next.slice(next.length - 3) : next;
    });
  }

  function removeZhihuSourceById(id: string) {
    setSelectedZhihuIds(prev => prev.filter(existing => existing !== id));
  }

  async function searchComplianceThreads(): Promise<ComplianceSearchOutcome> {
    const ctx = zhihuContext.current ?? (result ? {
      profile: result.profile, description: result.sourceDescription ?? input.description,
      config: result.config, risks: result.risks,
    } : undefined);
    if (!ctx) return 'needs-brief';
    const productEpoch = zhihuProductEpoch.current;
    const query = buildDimensionQueries({
      corpus: `${ctx.profile.name} ${ctx.description}`,
      productNameZh: ctx.profile.nameZh,
      description: ctx.description,
      marketLabel: ctx.config.market.zh,
      limit: 1,
    })[0];
    // An explicit search always runs, including retries of the currently selected query.
    const pack = await triggerZhihuSearch(ctx.profile, ctx.description, ctx.config, ctx.risks, query, true);
    if (productEpoch !== zhihuProductEpoch.current) return 'cancelled';
    const requirements = pack?.source === 'live' ? generateComplianceChecklist(
      ctx.profile.name, ctx.config.market.name,
      pack.items.map(item => ({ title: item.title, url: item.url, content: item.excerpt })),
    ) : [];
    return complianceSearchOutcome(pack, requirements.length);
  }

  function selectZhihuQuery(query: string) {
    const ctx = zhihuContext.current;
    if (!ctx || (query === zhihuInsights?.activeQuery && !zhihuError)) return;
    void triggerZhihuSearch(ctx.profile, ctx.description, ctx.config, ctx.risks, query, true);
  }

  function retryZhihuSearch() {
    const ctx = zhihuContext.current;
    if (!ctx || zhihuLoading) return;
    void triggerZhihuSearch(
      ctx.profile,
      ctx.description,
      ctx.config,
      ctx.risks,
      zhihuLastQuery.current ?? zhihuInsights?.activeQuery,
      Boolean(zhihuInsights),
    );
  }

  async function askZhida() {
    const ctx = zhihuContext.current;
    if (!ctx || zhidaLoading) return;
    const epochSnapshot = zhihuProductEpoch.current;
    zhidaRequest.current?.abort();
    const controller = new AbortController();
    zhidaRequest.current = controller;
    setZhidaError(undefined);
    setZhidaLoading(true);
    try {
      const res = await fetchZhidaSummary(
        { locale, profile: ctx.profile, config: ctx.config, risks: ctx.risks },
        controller.signal,
      );
      if (epochSnapshot !== zhihuProductEpoch.current) return;
      setZhihuInsights(prev =>
        prev
          ? {
              ...prev,
              zhidaBrief: res.summary,
              zhidaLocale: locale,
              zhidaSource: res.source,
              zhidaDegradedReason: res.degradedReason,
            }
          : prev,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (epochSnapshot === zhihuProductEpoch.current) {
        setZhidaError(err instanceof ZhihuClientError ? err.code : 'upstream');
      }
    } finally {
      if (epochSnapshot === zhihuProductEpoch.current) setZhidaLoading(false);
    }
  }

  function markEdited(nextInput = input, productChanged = false) {
    operation.current++;
    campaignRequest.current?.abort();
    setCampaignError(undefined);
    setError(undefined);
    setRefining(false);
    setRetryingLocale(undefined);
    const hasBrief = Boolean(nextInput.image || nextInput.description.trim());
    if (productChanged || !result || flow.status === 'creating') {
      clearLanguageDrafts();
      resetZhihuState();
      resetCopilotState();
      setDirty(false);
      setVersion(1);
      setFlow({ status: hasBrief ? 'ready' : 'empty' });
      return;
    }
    if (flow.status === 'testing') {
      setFlow({ status: 'generated', result });
    }
    setDirty(true);
  }

  function updateInput(next: ProductInput) {
    setInput(next);
    markEdited(next, true);
  }

  async function updateImage(file?: File) {
    if (file && !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setImageError(true);
      return;
    }
    setImageError(false);
    if (!file) {
      imageUploadEpoch.current++;
      updateInput({ ...input, image: undefined });
      return;
    }
    const epoch = ++imageUploadEpoch.current;
    const dataUrl = await compressImageToDataUrl(file);
    if (epoch !== imageUploadEpoch.current) return;
    if (!dataUrl) {
      setImageError(true);
      return;
    }
    setInput(prev => ({ ...prev, image: { src: dataUrl, dataUrl, name: file.name } }));
    markEdited({ ...input, image: { src: dataUrl, dataUrl, name: file.name } }, true);
  }

  async function loadDemo(caseId: DemoCaseId = 'powerbank') {
    imageUploadEpoch.current++;
    const preset = demoPresets[caseId];
    const presetConfig = { ...buildConfig(preset.market, preset.audience, '', preset.channels), copyLanguage: 'en' as const };
    campaignLanguage.set('en');
    setTargetLocales(['en']);
    clearLanguageDrafts();
    setDemoMenuOpen(false);
    setProjectToolsOpen(false);
    operation.current++;
    campaignRequest.current?.abort();
    resetCopilotState();
    setCampaignError(undefined);
    setLocalizationFailure(undefined);
    setError(undefined);
    setRefining(false);
    setImageError(false);
    setDirty(false);
    setVersion(1);

    setMarket(preset.market);
    setAudience(preset.audience);
    setCustom('');
    setSelected(preset.channels);
    setGlossary(preset.defaultGlossary ?? defaultGlossary);
    setChannel(preset.channels[0]);
    setVisualTheme(caseId === 'beauty' ? 'travertine' : caseId === 'coffee' ? 'obsidian' : 'indigo');

    const baseImage = preset.input.image;
    setInput(preset.input);

    setFlow({
      status: 'feedback-ready',
      feedback: preset.feedback.map((response, index) => {
        const asset = preset.assetsV1.find(item => item.channel === preset.channels[0])!;
        const section = asset.sections[index % asset.sections.length];
        const quote = section.text.slice(0, 110);
        return {
          ...response,
          sourceIds: [],
          groundingStatus: 'unverified_hypothesis' as const,
          persona: { ...response.persona, archetype: (['convenience', 'skeptic', 'specialist'] as const)[index % 3] },
          scores: [{ clarity: 4, relevance: 4, trust: 3 }, { clarity: 3, relevance: 4, trust: 2 }, { clarity: 4, relevance: 3, trust: 3 }][index % 3],
          issue: { sectionLabel: section.label, quote, quoteVerified: true, severity: 'Medium' as const, suggestedDirection: response.trustConcerns, suggestedDirectionZh: response.trustConcernsZh },
          testedChannel: asset.channel,
          testedSnapshotKey: `${preset.profile.name}|${preset.market}|v1|${asset.channel}|${assetFingerprint(asset)}`,
        };
      }),
      result: {
        profile: preset.profile,
        sourceDescription: preset.input.description,
        config: presetConfig,
        image: preset.input.image,
        risks: preset.risks,
        versions: [
          {
            number: 1,
            source: 'mock',
            sellingPoints: preset.points,
            assets: preset.assetsV1,
            changes: [],
          },
        ],
      },
    });
    void triggerZhihuSearch(preset.profile, preset.input.description, presetConfig, preset.risks);

    if (baseImage?.src) {
      const dataUrl = await compressImageToDataUrl(baseImage.src);
      if (dataUrl) {
        setInput(prev => (prev.image?.src === baseImage.src ? { ...prev, image: { ...prev.image, dataUrl } } : prev));
      }
    }
  }

  function reset() {
    imageUploadEpoch.current++;
    clearPersistedCampaignDraft();
    clearLanguageDrafts();
    setTargetLocales([copyLanguage]);
    setSaveFailed(false);
    setPersistenceError('');
    operation.current++;
    campaignRequest.current?.abort();
    resetZhihuState();
    resetCopilotState();
    setInput(emptyInput);
    setMarket('us');
    setAudience('general');
    setCustom('');
    setSelected(['TikTok', 'Instagram', 'Website']);
    setGlossary(defaultGlossary);
    setChannel('TikTok');
    setVisualTheme('indigo');
    setDirty(false);
    setRefining(false);
    setVersion(1);
    setError(undefined);
    setCampaignError(undefined);
    setLocalizationFailure(undefined);
    setImageError(false);
    setFlow({ status: 'empty' });
  }

  async function fallbackToPresetOrMock(
    run: number,
    snapshotInput: ProductInput,
    settings: LocalizationConfig,
    warningCode?: string,
  ) {
    if (settings.copyLanguage && settings.copyLanguage !== 'en') {
      setLocalizationFailure(warningCode ? 'language' : undefined);
      setCampaignError('language');
      setFlow(prev => 'result' in prev ? { status: 'generated', result: prev.result } : { status: 'ready' });
      return;
    }
    const baseProfile = await localizationServices.analyzeProduct(snapshotInput);
    if (run !== operation.current) return;
    const [risks, sellingPoints] = await Promise.all([
      localizationServices.diagnoseCulture(snapshotInput, baseProfile, settings),
      localizationServices.localizeSellingPoints(snapshotInput, baseProfile, settings),
    ]);
    if (run !== operation.current) return;
    const assets = await localizationServices.generatePlatformAssets(baseProfile, sellingPoints, settings);
    if (run !== operation.current) return;
    setDirty(false);
    setCampaignError(warningCode);
    setLocalizationFailure(warningCode);
    setFlow({
      status: 'generated',
      result: {
        profile: baseProfile,
        sourceDescription: snapshotInput.description,
        config: settings,
        image: snapshotInput.image,
        risks,
        versions: [{ number: 1, source: 'mock', sellingPoints, assets, changes: [] }],
      },
    });
    if (!zhihuContext.current) {
      void triggerZhihuSearch(baseProfile, snapshotInput.description, settings, risks);
    }
  }

  async function skipWaitToSample() {
    clearLanguageDrafts();
    const run = ++operation.current;
    campaignRequest.current?.abort();
    await fallbackToPresetOrMock(run, input, buildConfig());
  }

  async function localize(retryLive = false) {
    if ((!input.image && !input.description.trim()) || !selected.length || (audience === 'custom' && !custom.trim())) return;
    const run = ++operation.current;
    const settings = buildConfig();
    clearLanguageDrafts();
    const snapshotInput: ProductInput = {
      description: input.description,
      image: input.image ? { ...input.image } : undefined,
    };
    setError(undefined);
    setCampaignError(undefined);
    setLocalizationFailure(undefined);
    resetZhihuState();
    resetCopilotState();
    setDirty(false);
    setVersion(1);
    setFlow({ status: 'analyzing' });
    if (!settings.channels.includes(channel)) setChannel(settings.channels[0]);

    try {
      const useLive = (retryLive || aiMode === 'live') && getrun.configured;
      if (!useLive) {
        await fallbackToPresetOrMock(run, snapshotInput, settings);
        return;
      }

      if (retryLive) setAiMode('live');
      const baseProfile = await mockServices.analyzeProduct(snapshotInput);
      if (run !== operation.current) return;
      const seedPoints = await mockServices.localizeSellingPoints(snapshotInput, baseProfile, settings);
      if (run !== operation.current) return;

      let readyInput = snapshotInput;
      if (snapshotInput.image?.src && !snapshotInput.image.dataUrl) {
        const dataUrl = await compressImageToDataUrl(snapshotInput.image.src);
        if (dataUrl) readyInput = { ...snapshotInput, image: { ...snapshotInput.image, dataUrl } };
      }
      if (run !== operation.current) return;

      const controller = new AbortController();
      campaignRequest.current = controller;

      try {
        const diagnosed = await runGetRunDiagnose(readyInput, seedPoints, settings, locale, controller.signal);
        if (run !== operation.current) return;
        if (!diagnosed) {
          await fallbackToPresetOrMock(run, readyInput, settings, 'output');
          return;
        }

        const partialVersion = {
          number: 1 as const,
          source: 'getrun' as const,
          sellingPoints: diagnosed.sellingPoints,
          assets: [],
          changes: [],
        };
        setFlow({
          status: 'creating',
          result: {
            profile: diagnosed.profile,
            sourceDescription: readyInput.description,
            config: settings,
            image: readyInput.image,
            risks: diagnosed.risks,
            versions: [partialVersion],
          },
        });
        const search = triggerZhihuSearch(diagnosed.profile, readyInput.description, settings, diagnosed.risks);
        let wait: number | undefined;
        const firstSources = await Promise.race([
          search,
          new Promise<undefined>(resolve => { wait = setTimeout(resolve, 2200); }),
        ]).finally(() => clearTimeout(wait));
        if (run !== operation.current) return;
        const sources = firstSources?.source === 'live'
          ? firstSources.items.filter(item => item.proofToken).map(toSourceRef).slice(0, 3)
          : [];

        const fanout = await fanoutLocales({
          profile: diagnosed.profile,
          description: readyInput.description,
          sellingPoints: diagnosed.sellingPoints,
          config: settings,
          targetLocales,
          zhihuSources: sources,
          glossary,
          signal: controller.signal,
        });
        if (run !== operation.current) return;

        setLocaleViolations(fanout.violations);
        setLocaleFailed(fanout.failed);

        const makeDraft = (code: Locale, assets: PlatformAsset[]): NonNullable<LocaleDrafts[Locale]> => ({
          version: 1,
          flow: { status: 'generated', result: {
            profile: diagnosed.profile,
            sourceDescription: readyInput.description,
            config: { ...settings, copyLanguage: code },
            image: readyInput.image,
            risks: diagnosed.risks,
            versions: [{ ...partialVersion, assets }],
          } },
        });
        const primary = fanout.locales[0];
        const primaryAssets = fanout.assets[primary];
        const active = primaryAssets?.length ? primary : fanout.locales.find(code => fanout.assets[code]?.length);
        const drafts: LocaleDrafts = {};
        for (const code of fanout.locales) {
          const assets = fanout.assets[code];
          if (assets?.length && code !== active) drafts[code] = makeDraft(code, assets);
        }
        setLocaleDrafts(drafts);
        if (!active) setLocalizationFailure('upstream');
        setFlow(makeDraft(active ?? primary, active ? fanout.assets[active] ?? [] : []).flow);
      } catch (failure) {
        if (run !== operation.current) return;
        const code = failure instanceof CampaignError ? failure.message : 'upstream';
        await fallbackToPresetOrMock(run, readyInput, settings, code);
      }
    } catch {
      if (run === operation.current) {
        setFlow({ status: 'ready' });
        setError('localize');
      }
    }
  }

  async function testConsumers() {
    if ((flow.status !== 'generated' && flow.status !== 'feedback-ready' && flow.status !== 'refined')
      || !result || !activeAsset || dirty || refining || retryingLocale) return;
    const run = ++operation.current;
    const settings = result.config;
    const targetVersion = activeVersion ?? result.versions.at(-1)!;
    const testedAsset =
      targetVersion.assets.find(a => a.channel === channel) ?? targetVersion.assets[0];
    const testedChannel = testedAsset?.channel ?? channel;
    const testedSnapshotKey = testedAsset
      ? `${result.profile.name}|${result.config.market.id}|v${targetVersion.number}|${testedChannel}|${assetFingerprint(testedAsset)}`
      : copilotSnapshotKey;
    const selectedZhihuSources = selectedZhihuIds
      .map(id => knownZhihuSources[id])
      .filter((s): s is ZhihuSourceRef => Boolean(s))
      .slice(0, 3);
    setError(undefined);
    setCampaignError(undefined);
    setFlow({ status: 'testing', result, feedback: [] });

    const useLive = aiMode === 'live' && getrun.configured;
    if (useLive) {
      const controller = new AbortController();
      campaignRequest.current = controller;
      try {
        const liveFeedback = await runGetRunFocusGroup(
          result.profile,
          targetVersion,
          settings,
          testedChannel,
          testedSnapshotKey,
          locale,
          controller.signal,
          selectedZhihuSources,
          zhihuInsights?.source === 'live' ? zhihuInsights.items : [],
        );
        if (run !== operation.current) return;
        if (liveFeedback?.length) {
          setFlow(prev => ('result' in prev ? { status: 'feedback-ready', result: prev.result, feedback: liveFeedback } : prev));
          return;
        }
      } catch (failure) {
        if (run !== operation.current) return;
        setCampaignError(failure instanceof CampaignError ? failure.message : 'upstream');
      }
    }

    try {
      const collected: ConsumerFeedback[] = [];
      const fallbackArchetypes: PersonaArchetype[] = ['convenience', 'skeptic', 'specialist'];
      const fallbackScores = [
        { clarity: 4, relevance: 4, trust: 4 },
        { clarity: 4, relevance: 3, trust: 3 },
        { clarity: 4, relevance: 4, trust: 3 },
      ];
      let idx = 0;
      for await (const response of localizationServices.simulateConsumers(result.profile, targetVersion, settings)) {
        if (run !== operation.current) return;
        const preferredSec =
          idx === 0 && testedChannel === 'Website'
            ? testedAsset?.sections.find(s => s.label === 'Subheadline') ?? testedAsset?.sections[0]
            : testedAsset?.sections[idx % Math.max(1, testedAsset?.sections.length ?? 1)];
        const rawSnippet =
          preferredSec?.text
            .split(/[.!?\n]/)
            .map(s => s.trim().replace(/^[“"']+|[”"']+$/g, ''))
            .find(s => s.length >= 8) ??
          preferredSec?.text.slice(0, 88).trim().replace(/^[“"']+|[”"']+$/g, '') ??
          '';
        const quote = rawSnippet.slice(0, 110);
        const enriched: ConsumerFeedback = {
          ...response,
          persona: {
            ...response.persona,
            archetype: response.persona.archetype ?? fallbackArchetypes[idx % 3],
          },
          scores: response.scores ?? fallbackScores[idx % 3],
          sourceIds: [],
          issue:
            response.issue ??
            (preferredSec
              ? {
                  sectionLabel: preferredSec.label,
                  quote,
                  quoteVerified: Boolean(quote && preferredSec.text.includes(quote)),
                  severity: idx === 1 ? 'High' : 'Medium',
                  suggestedDirection:
                    idx === 0 && result.profile.demoId === 'powerbank' && testedChannel === 'Website'
                      ? 'Promote the verified 1.06 lb (480 g) weight into the Website Subheadline alongside 6.0 in for commuter clarity.'
                      : response.trustConcerns,
                  suggestedDirectionZh:
                    idx === 0 && result.profile.demoId === 'powerbank' && testedChannel === 'Website'
                      ? '将已核验的 1.06 lb（480 g）重量直接前置到独立站副标题，方便通勤差旅买家一眼判断随身负重。'
                      : response.trustConcernsZh ?? response.trustConcerns,
                }
              : undefined),
          testedChannel,
          testedSnapshotKey,
        };
        idx += 1;
        collected.push(enriched);
        const snapshot = [...collected];
        setFlow(prev => ('result' in prev ? { status: 'testing', result: prev.result, feedback: snapshot } : prev));
      }
      if (run === operation.current) {
        setFlow(prev => ('result' in prev ? { status: 'feedback-ready', result: prev.result, feedback: collected } : prev));
      }
    } catch {
      if (run === operation.current) {
        setFlow(prev => ('result' in prev ? { status: 'generated', result: prev.result } : prev));
        setError('test');
      }
    }
  }

  async function refine() {
    if (flow.status !== 'feedback-ready' || dirty || refining || retryingLocale
      || feedbackStatus !== 'current') return;
    const run = ++operation.current;
    const { result: currentResult, feedback: currentFeedback } = flow;
    const settings = currentResult.config;
    setError(undefined);
    setRefining(true);
    setCampaignError(undefined);
    const v1 = currentResult.versions[0];
    const baseVersion = activeVersion ?? v1;

    try {
      const useLive = aiMode === 'live' && getrun.configured;
      if (useLive) {
        const controller = new AbortController();
        campaignRequest.current = controller;
        try {
          const refinedLive = await runGetRunRefine(
            currentResult.profile,
            baseVersion,
            currentFeedback,
            settings,
            locale,
            controller.signal,
            {
              description: currentResult.sourceDescription ?? input.description,
              baselineVersion: v1,
              zhihuPosts: zhihuInsights?.source === 'live' ? zhihuInsights.items : [],
            },
          );
          if (run !== operation.current) return;
          if (refinedLive) {
            if (!settings.channels.includes(channel)) setChannel(settings.channels[0]);
            setCopilotUndo(undefined);
            setFlow(prev =>
              'result' in prev
                ? {
                    status: 'refined',
                    result: { ...prev.result, versions: [prev.result.versions[0], refinedLive] },
                    feedback: currentFeedback,
                  }
                : prev,
            );
            handleSelectVersion(2);
            return;
          }
          if (v1.source === 'getrun') {
            setCampaignError('output');
            return;
          }
        } catch (failure) {
          if (run !== operation.current) return;
          const code = failure instanceof CampaignError ? failure.message : 'upstream';
          if (v1.source === 'getrun') {
            setCampaignError(code);
            return;
          }
          setCampaignError(code);
        }
      }

      if (v1.source === 'getrun') {
        setCampaignError('config');
        return;
      }

      const refinedMock = await localizationServices.refineContent(
        currentResult.profile,
        baseVersion,
        currentFeedback,
        settings,
        v1,
      );
      if (run !== operation.current) return;
      setCopilotUndo(undefined);
      setFlow(prev =>
        'result' in prev
          ? {
              status: 'refined',
              result: { ...prev.result, versions: [prev.result.versions[0], refinedMock] },
              feedback: currentFeedback,
            }
          : prev,
      );
      handleSelectVersion(2);
    } catch {
      if (run === operation.current) setError('refine');
    } finally {
      if (run === operation.current) setRefining(false);
    }
  }

  const statusLabels: Record<WorkflowState['status'], string> = {
    empty: t('Waiting for a product brief', '等待输入中文商品简报或加载演示案例'),
    ready: t('Ready to localize', '已就绪，点击「开始本地化」启动重构'),
    analyzing: t('Step 1/2 · Diagnosing cultural landmines & reframing points…', '第 1/2 步 · 正在诊断跨文化风险并重构核心卖点…'),
    creating: t('Step 2/2 · Diagnostics ready, generating channel copy…', '第 2/2 步 · 卖点诊断已就绪，正在生成多渠道目标语言物料…'),
    generated: t('Campaign assets & cultural tips ready', '推广物料与跨文化提示已生成'),
    testing: t('Running virtual overseas focus group…', '正在模拟海外目标消费者测试…'),
    'feedback-ready': feedbackStatus === 'other-channel' ? t('This channel has not been tested', '当前渠道未测试')
      : dirty || feedbackStatus !== 'current' ? t('Retest this version before refining', '请复测当前稿件后再采纳反馈')
      : t('Audience feedback ready', '客群反馈已就绪'),
    refined: t('Version 2 refined & ready for export', '版本 2 已精修完成，支持导出 PNG 海报与方案'),
  };

  const errorMessage =
    error === 'localize'
      ? t('Localization failed. Try starting it again.', '本地化处理失败，请重试。')
      : error === 'test'
        ? t('Virtual test failed. Run it again.', '虚拟客群测试失败，请重试。')
        : t('Refinement failed. Try again.', '版本优化失败，请重试。');

  const campaignMessages: Record<string, string> = {
    language: t('This campaign language requires live AI. No English fallback was substituted.', '此文案语言需要实时 AI，未自动替换为英文兜底文案。'),
    config: t('Live AI is currently unavailable.', '实时 AI 暂不可用。'),
    credentials: t('Live AI authorization failed. Contact the project administrator.', 'AI 服务授权异常，请联系项目管理员。'),
    quota: t('AI usage limit reached.', 'AI 服务已达到使用上限。'),
    timeout: t('AI request timed out.', 'AI 请求超时。'),
    output: t('The AI response could not be processed.', '未能处理 AI 返回的结果。'),
    integrity: t('AI-generated copy contained unsupported product or market compliance claims.', '已拦截 AI 文案中缺少依据的商品或地区合规声明。'),
    upstream: t('Live AI request did not complete.', '实时 AI 请求未完成。'),
  };
  const campaignMessage = campaignError
    ? `${campaignMessages[campaignError] ?? campaignMessages.upstream} ${
        campaignError === 'language' ? '' : flow.status === 'feedback-ready' && result?.versions[0]?.source === 'getrun'
          ? t('Version 1 preserved — click Refine to retry.', '已完好保留版本 1 原稿，可点击重试精修。')
          : t('Showing fallback copy.', '已自动切换为兜底方案展示。')
      }`
    : '';

  if (welcome) return <Welcome colorMode={colorMode} onColorMode={toggleColorMode} locale={locale} onLanguage={setLocale}
    onEnter={() => setWelcome(false)} onUpload={file => { setWelcome(false); void updateImage(file); }}
    onDemo={() => { setWelcome(false); void loadDemo(); }} />;

  return (
    <div className="studio-shell focused-studio">
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="brand brand-home" onClick={() => setWelcome(true)} aria-label={t('Localchemy welcome', 'Localchemy 欢迎页')}>
            <span className="brand-icon">
              <Globe2 size={21} />
            </span>
            <strong>
              Localchemy<span>.</span>
            </strong>
          </button>
          <div className="breadcrumb">
            <span>{t('Localization Studio', '跨境营销本地化工作台')}</span>
            <ChevronRight size={13} />
            <strong title={project}>{project}</strong>
          </div>
          <Button ref={projectToolsButton} variant="ghost" className="mobile-project-tools" aria-expanded={projectToolsOpen} aria-controls="project-tools"
            onClick={() => setProjectToolsOpen(open => !open)}>{t('More', '更多')}</Button>
          <div id="project-tools" className="top-actions" data-expanded={projectToolsOpen} onKeyDown={event => {
            if (event.key === 'Escape' && projectToolsOpen) {
              setDemoMenuOpen(false);
              setProjectToolsOpen(false);
              projectToolsButton.current?.focus();
            }
          }}>
            <div className="demo-dropdown" ref={demoMenuRef}>
              <Button onClick={() => setDemoMenuOpen(open => !open)} aria-expanded={demoMenuOpen} aria-haspopup="menu">
                <Sparkles size={14} />
                {t('Load Demo', '加载演示案例')}
                <ChevronDown size={13} />
              </Button>
              {demoMenuOpen && (
                <div className="demo-menu" role="menu">
                  {demoList.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      className="demo-menu-item"
                      onClick={() => loadDemo(item.id)}
                    >
                      <strong>{t(item.labelEn, item.labelZh)}</strong>
                      <small>{t(item.tagEn, item.tagZh)}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <input ref={projectFile} type="file" accept=".json,application/json" hidden onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void importProject(file);
            }} />
            <Button variant="ghost" onClick={exportProject} disabled={busy || flow.status === 'empty'}>
              {t('Export project JSON', '导出项目 JSON')}
            </Button>
            <Button variant="ghost" onClick={() => projectFile.current?.click()} disabled={busy || Boolean(retryingLocale)}>
              {t('Import project JSON', '导入项目 JSON')}
            </Button>
            <Button variant="ghost" onClick={reset} aria-label={t('Reset project', '重置项目')}>
              <RotateCcw size={14} />
              <span className="reset-label">{t('Reset', '重置')}</span>
            </Button>
            <Button
              className="color-mode-toggle"
              variant="ghost"
              aria-pressed={colorMode === 'dark'}
              onClick={toggleColorMode}
              aria-label={colorMode === 'dark' ? t('Switch to light mode', '切换为浅色模式') : t('Switch to dark mode', '切换为深色模式')}
              title={colorMode === 'dark' ? t('Switch to light mode', '切换为浅色模式') : t('Switch to dark mode', '切换为深色模式')}
            >
              {colorMode === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              <span>{colorMode === 'dark' ? t('Light', '浅色') : t('Dark', '深色')}</span>
            </Button>
            <LanguageSelector locale={locale} onChange={setLocale} />
          </div>
        </div>
      </header>

      <div className="workflow-strip">
        <div className="workflow-inner">
          <span className="workflow-title">
            <AudioLines size={16} />
            {t('Workflow', '全链路工作流')}
          </span>
          <ol className="steps" aria-label={t('Workflow progress', '工作流进度')}>
            {steps.map(({ label, zh, icon: Icon }, index) => (
              <li key={label} aria-current={step === index ? 'step' : undefined} className={step > index ? 'passed' : ''}>
                <span className="step-icon">
                  {step > index || flow.status === 'refined' ? <Check size={14} /> : <Icon size={14} />}
                </span>
                <span>{t(label, zh)}</span>
                {index < steps.length - 1 && <ChevronRight className="step-separator" size={13} />}
              </li>
            ))}
          </ol>
          <button
            type="button"
            className={`simulation ${aiMode === 'live' && getrun.configured ? 'live-badge' : ''}`}
            disabled={!getrun.configured}
            onClick={handleToggleAiMode}
            title={
              getrun.configured
                ? t('Switch between live AI and instant simulation', '切换实时 AI 与模拟演示')
                : t('Live AI is currently unavailable.', '实时 AI 暂不可用。')
            }
          >
            {aiMode === 'live' && getrun.configured ? <Zap size={13} /> : <FlaskConical size={13} />}
            <span>
              {aiMode === 'live' && getrun.configured
                ? t('Live AI mode', 'AI 实时模式')
                : t('Simulation Mode', '模拟演示模式')}
            </span>
          </button>
        </div>
      </div>

      <main className="workbench">
        <header className="campaign-context">
          <div><p className="context-eyebrow">{t('LOCALIZATION PROJECT', '跨境营销项目')}</p><h1>{project}</h1>
          <p>{result ? `${t(result.config.market.name, result.config.market.zh)} · ${t(result.config.audience.name, result.config.audience.zh)} · ${result.config.channels.join(', ')}` : t('Add a product brief to start your campaign.', '添加商品简报，开始创建营销方案。')}</p></div>
          <span className="neutral-pill">{activeVersion?.source === 'getrun' ? t('AI-generated draft', 'AI 生成草稿') : t('Demo / simulated content', '演示 / 模拟内容')} · {languages[result?.config.copyLanguage ?? 'en'].native}</span>
        </header>
        <nav className="project-workspaces" aria-label={t('Project workspace', '项目工作区')}>
          <Button aria-pressed={workspaceTab === 'campaign'} onClick={() => setWorkspaceTab('campaign')}>{t('Campaign', '营销方案')}</Button>
          <Button aria-pressed={workspaceTab === 'creators'} onClick={() => { setWorkspaceTab('creators'); setCopilotOpen(false); }}>
            {t('Creator shortlist', '达人名单')}
          </Button>
          <Button aria-pressed={workspaceTab === 'ideas'} aria-controls="idea-hub-workspace" onClick={() => { setWorkspaceTab('ideas'); setCopilotOpen(false); }}>{t('Idea Hub', '灵感中心')}</Button>
        </nav>
        <div hidden={workspaceTab !== 'campaign'}>
        {saveFailed && <p role="status">{t('The browser could not save this draft. Export project JSON to keep a copy.', '浏览器无法保存草稿，请导出项目 JSON 保留副本。')}</p>}
        {persistenceError && <p role="alert">{persistenceError}</p>}
        <details key={result ? 'with-result' : 'without-result'} className="brief-disclosure" open={!result || Boolean(localizationFailure) || undefined}>
          <summary><span>{t('Product brief', '商品简报')}{dirty && <em>{t(' · Changes need localization', ' · 修改后需重新本地化')}</em>}</span><span>{t('Edit product, audience & channels', '编辑产品、受众与渠道')} <ChevronDown size={16} /></span></summary>
        <ProductBrief
          copyLanguage={copyLanguage}
          onCopyLanguage={value => {
            campaignLanguage.set(value);
            // The campaign-language selector sets the primary output language.
            setTargetLocales(prev => resolveTargetLocales([value, ...prev], value));
            markEdited();
          }}
          input={input}
          market={market}
          audience={audience}
          custom={custom}
          selected={selected}
          locale={locale}
          status={flow.status}
          dirty={dirty}
          aiMode={aiMode}
          getrunConfigured={getrun.configured}
          onDescription={description => updateInput({ ...input, description })}
          onImage={updateImage}
          onMarket={value => {
            setMarket(value);
            markEdited();
          }}
          onAudience={value => {
            setAudience(value);
            markEdited();
          }}
          onCustom={value => {
            setCustom(value);
            markEdited();
          }}
          onChannel={value => {
            setSelected(channels.filter(item => (item === value ? !selected.includes(item) : selected.includes(item))));
            markEdited();
          }}
          draftSource={activeVersion?.assets.length ? activeVersion.source : undefined}
          generationError={localizationFailure ? campaignMessages[localizationFailure] ?? campaignMessages.upstream : undefined}
          onRetryLive={localizationFailure && getrun.configured ? () => void localize(true) : undefined}
          onStart={() => void localize()}
          onSkipToSample={aiMode === 'live' ? skipWaitToSample : undefined}
          imageError={imageError ? t('Choose a PNG, JPG, or WebP image.', '请选择 PNG、JPG 或 WebP 图片。') : ''}
        />
        <div className="brief-locale-block">
          <LocalePanel
            locale={locale}
            targetLocales={targetLocales}
            glossary={glossary}
            statuses={localeStatus(targetLocales, localeAssets, { failed: localeFailed, stale: dirty ? (Object.keys(localeAssets) as Locale[]) : [] })}
            violations={localeViolations}
            disabled={busy || Boolean(retryingLocale)}
            onTargetLocales={next => {
              setTargetLocales(next);
              // The primary language drives the single-locale contract downstream.
              if (next[0] && next[0] !== copyLanguage) campaignLanguage.set(next[0]);
              markEdited();
            }}
            onGlossary={next => {
              setGlossary(next);
              markEdited();
            }}
          />
        </div>
        </details>
        {result && <div className="campaign-risk-notice"><span>{t(`${result.risks.filter(r => r.level === 'High').length + deterministicRuleHits.filter(h => h.severity === 'High').length} high-priority issues to review`, `${result.risks.filter(r => r.level === 'High').length + deterministicRuleHits.filter(h => h.severity === 'High').length} 项高优先级问题待审阅`)}</span><Button variant="ghost" onClick={() => { const details = document.getElementById('market-review') as HTMLDetailsElement | null; if (details) { details.open = true; details.scrollIntoView({ block: 'start' }); details.querySelector('summary')?.focus(); } }}>{t('Review issues', '审阅问题')} <ChevronDown size={14} /></Button></div>}
        {(draftLocales.length > 1 || localeFailed.length > 0) && (
          <div className="locale-chips" role="group" aria-label={t('Language drafts', '语种草稿')}>
            {draftLocales.map(code => (
              <Button key={code} variant="ghost" aria-pressed={code === activeLocale}
                disabled={busy || Boolean(retryingLocale)} onClick={() => openLocaleDraft(code)}>
                {languages[code].native}
              </Button>
            ))}
            {localeFailed.map(code => (
              <Button key={`retry-${code}`} variant="ghost"
                disabled={busy || dirty || Boolean(retryingLocale) || !getrun.configured || aiMode !== 'live'}
                onClick={() => void retryLocaleDraft(code)}>
                {retryingLocale === code ? t('Retrying', '正在重试') : t('Retry', '重试')} {languages[code].native}
              </Button>
            ))}
          </div>
        )}
        {activeAsset && (
          <a href="#draft-testing" className="button button-outline draft-test-jump" onClick={event => {
            const testingPanel = document.getElementById('draft-testing');
            if (!testingPanel) return;
            event.preventDefault();
            testingPanel.focus({ preventScroll: true });
            testingPanel.scrollIntoView({ block: 'start' });
          }}>{t('Test this draft', '测试这份草稿')}</a>
        )}
        <CreativeWorkspace
          zhihuCitations={zhihuInsights?.source === 'live' ? zhihuInsights.items : []}
          locale={locale}
          status={flow.status}
          result={result}
          version={activeVersion}
          feedback={feedback}
          zhihuInsights={zhihuInsights}
          onVersion={handleSelectVersion}
          onAssetChange={editCampaignAsset}
          onAskCopilot={(label, text) => { setCopilotScope(label ? { label, text } : undefined); setCopilotOpen(true); }}
          editingDisabled={refining || copilotLoading || flow.status === 'testing'}
          channel={channel}
          visualTheme={visualTheme}
          onVisualTheme={setVisualTheme}
          onChannel={handleSelectChannel}
          onDemo={loadDemo}
        />
        {result && activeVersion && zhihuInsights && (() => {
          const scope = JSON.stringify([result.profile.name, result.sourceDescription ?? input.description, result.config.market.id]);
          const code = result.config.copyLanguage ?? 'en';
          return <ZhihuRecommendations
            key={`zhihu-recommendations:${scope}`}
            scope={scope}
            locale={locale}
            pack={zhihuInsights}
            channels={activeVersion.assets.map(asset => asset.channel)}
            product={result.profile.name}
            market={result.config.market.name}
            loading={zhihuLoading}
            disabled={dirty || refining || copilotLoading || flow.status === 'testing'
              || (code !== 'en' && code !== 'zh' && !(aiMode === 'live' && getrun.configured))}
            onUse={useZhihuAngle}
          />;
        })()}
        <Intelligence
          locale={locale}
          flow={flow}
          activeChannel={channel}
          currentSnapshotKey={copilotSnapshotKey}
          draftReady={Boolean(activeAsset) && !dirty && !retryingLocale}
          aiMode={aiMode}
          getrunConfigured={getrun.configured}
          refining={refining}
          copilotLoading={copilotLoading}
          zhihuInsights={zhihuInsights}
          selectedZhihuIds={selectedZhihuIds}
          selectedZhihuSources={selectedZhihuIds
            .map(id => knownZhihuSources[id])
            .filter((s): s is ZhihuSourceRef => Boolean(s))
            .slice(0, 3)}
          zhihuLoading={zhihuLoading}
          zhidaLoading={zhidaLoading}
          zhihuError={zhihuError}
          zhidaError={zhidaError}
          onSelectZhihuQuery={selectZhihuQuery}
          onToggleZhihuSource={toggleZhihuSource}
          onRemoveZhihuSource={removeZhihuSourceById}
          ruleHits={deterministicRuleHits}
          complianceChecklist={complianceChecklist}
          productCategoryLabel={productCategoryText || 'Product'}
          reviewScope={JSON.stringify([activeMarketProfile.id, result?.sourceDescription ?? input.description, productCategoryText])}
          marketId={activeMarketProfile.id}
          marketLabel={activeMarketProfile.name}
          onRunComplianceQuery={searchComplianceThreads}
          onRetryZhihuSearch={retryZhihuSearch}
          onAskZhida={askZhida}
          onFixWithCopilot={fixFeedbackWithCopilot}
          onTest={testConsumers}
          onRefine={refine}
        />
        </div>
        {!result && workspaceTab !== 'campaign' && <section className="workspace-start" aria-live="polite">
          <h2>{workspaceTab === 'ideas' ? t('Idea Hub', '灵感中心') : t('Creator shortlist', '达人名单')}</h2>
          <p>{t('Add a product brief to discover relevant ideas and creators.', '添加商品简报，探索相关创意与达人。')}</p>
          <div><Button onClick={() => setWorkspaceTab('campaign')}>{t('Product brief', '商品简报')}</Button><Button variant="outline" onClick={() => void loadDemo()}>{t('Load Demo', '加载演示案例')}</Button></div>
        </section>}
        {result && <div hidden={workspaceTab !== 'creators'}><CreatorWorkspace key={`${result.profile.name}|${result.config.market.id}|${result.config.audience.id}|${result.config.audience.name}`} locale={locale} result={result} asset={activeAsset} discoveryConfigured={creatorSearchConfigured} liveAi={aiMode === 'live' && getrun.configured} /></div>}
        <div id="idea-hub-workspace" hidden={workspaceTab !== 'ideas'}>
          {result && activeVersion && <IdeaHub
            key={`idea-hub:${JSON.stringify([result.profile.name, result.sourceDescription ?? input.description, result.config.market.id])}`}
            locale={locale}
            marketId={result.config.market.id}
            marketLabel={result.config.market.name}
            profile={result.profile}
            description={result.sourceDescription ?? input.description}
            zhihuInsights={zhihuLoading ? undefined : zhihuInsights}
            copilotLoading={dirty || refining || copilotLoading || flow.status === 'testing'
              || ((result.config.copyLanguage ?? 'en') !== 'en' && result.config.copyLanguage !== 'zh'
                && !(aiMode === 'live' && getrun.configured))}
            onApplyMarketingIdea={useMarketingIdea}
          />}
        </div>
      </main>

      <footer className="statusbar">
        <span role={error || campaignError ? 'alert' : 'status'}>
          <AudioLines size={14} />
          {error
            ? errorMessage
            : campaignError
              ? campaignMessage
              : refining
                ? t('Refining campaign assets…', '正在根据客群反馈优化版本 2…')
                : statusLabels[flow.status]}
        </span>
        <span>
          <CircleHelp size={13} />
          {t('Localchemy · Cross-Cultural Localization Engine', 'Localchemy · 跨境跨文化本地化引擎')}
        </span>
      </footer>

      {workspaceTab === 'campaign' && <CopyCopilot
        copyLanguage={result?.config.copyLanguage}
        locale={locale}
        open={copilotOpen}
        onOpenChange={setCopilotOpen}
        channel={channel}
        version={version}
        asset={activeAsset}
        aiMode={aiMode}
        getrunConfigured={getrun.configured}
        messages={copilotMessages}
        loading={copilotLoading}
        currentSnapshotKey={copilotSnapshotKey}
        canUndo={Boolean(
          copilotUndo &&
            result &&
            activeVersion?.number === copilotUndo.versionNumber &&
            channel === copilotUndo.channel &&
            copilotSnapshotKey === copilotUndo.appliedSnapshotKey,
        )}
        undoLabel={copilotUndo ? `${copilotUndo.channel} · V${copilotUndo.versionNumber}` : undefined}
        scope={copilotScope}
        onClearScope={() => setCopilotScope(undefined)}
        onDiscard={messageId => setCopilotMessages(prev => prev.map(message => message.id === messageId ? { ...message, discarded: true } : message))}
        visualTheme={visualTheme}
        image={productPreviewSource(result?.image)}
        onSend={instruction => void sendCopilotInstruction(copilotScope ? `Edit only the section "${copilotScope.label}"${copilotScope.text ? `, focusing on "${copilotScope.text.slice(0, 90)}"` : ''}. ${instruction}`.slice(0, 500) : instruction)}
        onRetry={message => {
          if (!message.retryInstruction || message.snapshotKey !== copilotSnapshotKey) return;
          void sendCopilotInstruction(
            message.retryInstruction,
            { errorMessageId: message.id, requestId: message.retryRequestId },
            {
              targetCritique: message.retryTargetCritique,
              evidenceSource: message.retryEvidenceSource,
              evidenceEdit: message.communityDraft?.edit,
              communityDraft: message.communityDraft,
            },
          );
        }}
        onManualDraft={openManualCommunityDraft}
        onApply={applyCopilotEdits}
        onUndo={undoCopilotApply}
      />}
    </div>
  );
}
