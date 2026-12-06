import { normalizeGlossary, resolveTargetLocales, type BrandGlossary } from './brand-glossary';
import type {
  Channel,
  ConsumerFeedback,
  ContentVersion,
  DemoCaseId,
  Locale,
  LocalizationResult,
  ProductImage,
  ProductInput,
  VisualTheme,
  WorkflowState,
  ZhihuSourceRef,
} from '../domain/types';

export const CAMPAIGN_DRAFT_STORAGE_KEY = 'globalvibe-campaign-draft-v1';
export const CREATOR_STORAGE_PREFIX = 'globalvibe-creators-v1:';
export const MAX_SNAPSHOT_BYTES = 4_000_000;

const VALID_CHANNELS = new Set<Channel>(['TikTok', 'Instagram', 'Reddit', 'Website', 'B2B Email']);
const VALID_MARKETS = new Set(['us', 'uk', 'eu', 'me']);
const VALID_LANGUAGES = new Set<Locale>(['zh', 'en', 'de', 'fr', 'es', 'it', 'da', 'pt', 'ja', 'ko']);
const VALID_VISUAL_THEMES = new Set<VisualTheme>(['indigo', 'travertine', 'obsidian']);
const VALID_DEMOS = new Set<DemoCaseId>(['powerbank', 'beauty', 'coffee', 'mammotion']);
const VALID_FLOW_STATUSES = new Set(['empty', 'ready', 'generated', 'feedback-ready', 'refined']);

export type LocaleDrafts = Partial<Record<Locale, {
  flow: Extract<WorkflowState, { result: LocalizationResult }>;
  version: 1 | 2;
}>>;

export interface PersistedCampaignSnapshot {
  schemaVersion: 1;
  savedAt: string;
  inStudio: boolean;
  input: ProductInput;
  market: string;
  audience: string;
  custom: string;
  selected: Channel[];
  copyLanguage: Locale;
  glossary: BrandGlossary;
  dirty: boolean;
  flow: WorkflowState;
  channel: Channel;
  version: 1 | 2;
  visualTheme: VisualTheme;
  creatorsSnapshot?: Record<string, string>;
  targetLocales?: Locale[];
  failedLocales?: Locale[];
  localeDrafts?: LocaleDrafts;
}

function sanitizeProductImage(image?: ProductImage): ProductImage | undefined {
  if (!image) return undefined;
  const demo = image.demo && VALID_DEMOS.has(image.demo) ? image.demo : undefined;
  let src = typeof image.src === 'string' ? image.src.trim() : '';
  const dataUrl =
    typeof image.dataUrl === 'string' && image.dataUrl.startsWith('data:image/')
      ? image.dataUrl
      : undefined;
  const cleanSrc =
    typeof image.cleanSrc === 'string' && !image.cleanSrc.startsWith('blob:')
      ? image.cleanSrc.trim()
      : undefined;

  if (src.startsWith('blob:')) {
    if (dataUrl) {
      src = dataUrl;
    } else if (!demo) {
      return undefined;
    } else {
      src = '';
    }
  }
  if (!src && !dataUrl) return undefined;
  return {
    src: src || dataUrl!,
    name: typeof image.name === 'string' && image.name.trim() ? image.name.trim().slice(0, 180) : 'product-image',
    ...(cleanSrc ? { cleanSrc } : {}),
    ...(dataUrl ? { dataUrl } : {}),
    ...(demo ? { demo } : {}),
  };
}

function sanitizeSourceRefs(
  refs: ZhihuSourceRef[] | undefined,
  stripProofTokens: boolean,
): ZhihuSourceRef[] | undefined {
  if (!refs?.length) return undefined;
  return refs.map(ref => {
    if (!stripProofTokens) return { ...ref };
    const rest = { ...ref };
    delete rest.proofToken;
    return rest;
  });
}

function sanitizeFeedback(
  items: ConsumerFeedback[] | undefined,
  stripProofTokens: boolean,
): ConsumerFeedback[] | undefined {
  if (!items) return undefined;
  return items.map(fb => ({
    ...fb,
    ...(fb.matchedSources
      ? { matchedSources: sanitizeSourceRefs(fb.matchedSources, stripProofTokens) }
      : {}),
  }));
}

function sanitizeVersions(
  versions: ContentVersion[],
  stripProofTokens: boolean,
): ContentVersion[] {
  return versions.map(ver => ({
    ...ver,
    ...(ver.referencedSources
      ? { referencedSources: sanitizeSourceRefs(ver.referencedSources, stripProofTokens) }
      : {}),
  }));
}

function sanitizeResult(
  result: LocalizationResult,
  stripProofTokens: boolean,
): LocalizationResult {
  const sanitizedImage = sanitizeProductImage(result.image);
  return {
    ...result,
    ...(sanitizedImage ? { image: sanitizedImage } : { image: undefined }),
    versions: sanitizeVersions(result.versions, stripProofTokens),
  };
}

function normalizeGlossarySnapshot(input: unknown, locale: Locale): BrandGlossary {
  if (!isPlainObject(input) || !Array.isArray(input.preferredTranslations)) return normalizeGlossary(input);
  const pairs: Record<string, string> = Object.create(null);
  for (const pair of input.preferredTranslations) {
    if (isPlainObject(pair) && typeof pair.source === 'string' && typeof pair.target === 'string') {
      pairs[pair.source] = pair.target;
    }
  }
  return normalizeGlossary({ ...input, preferredTranslations: { [locale]: pairs } });
}

function downgradeTransientFlow(
  flow: WorkflowState,
  input: ProductInput,
  stripProofTokens: boolean,
): WorkflowState {
  if (flow.status === 'analyzing' || flow.status === 'creating') {
    const hasBrief = Boolean(input.image || input.description.trim());
    return { status: hasBrief ? 'ready' : 'empty' };
  }
  if (flow.status === 'testing') {
    const cleanResult = sanitizeResult(flow.result, stripProofTokens);
    const hasFeedback = Array.isArray(flow.feedback) && flow.feedback.length > 0;
    return hasFeedback
      ? {
          status: 'feedback-ready',
          result: cleanResult,
          feedback: sanitizeFeedback(flow.feedback, stripProofTokens)!,
        }
      : { status: 'generated', result: cleanResult };
  }
  if (flow.status === 'generated') {
    return { status: 'generated', result: sanitizeResult(flow.result, stripProofTokens) };
  }
  if (flow.status === 'feedback-ready' || flow.status === 'refined') {
    return {
      status: flow.status,
      result: sanitizeResult(flow.result, stripProofTokens),
      feedback: sanitizeFeedback(flow.feedback, stripProofTokens) ?? [],
    };
  }
  return flow;
}

export function serializeCampaignSnapshot(
  state: {
    inStudio: boolean;
    input: ProductInput;
    market: string;
    audience: string;
    custom: string;
    selected: Channel[];
    copyLanguage: Locale;
    glossary: BrandGlossary;
    dirty: boolean;
    flow: WorkflowState;
    channel: Channel;
    version: 1 | 2;
    visualTheme: VisualTheme;
    savedAt?: string;
    targetLocales?: Locale[];
    failedLocales?: Locale[];
    localeDrafts?: LocaleDrafts;
  },
  opts?: {
    stripProofTokens?: boolean;
    creatorsSnapshot?: Record<string, string>;
  },
): PersistedCampaignSnapshot {
  const stripProofTokens = Boolean(opts?.stripProofTokens);
  const cleanImage = sanitizeProductImage(state.input.image);
  const cleanInput: ProductInput = {
    description: state.input.description,
    ...(cleanImage ? { image: cleanImage } : {}),
  };
  const safeFlow = downgradeTransientFlow(state.flow, cleanInput, stripProofTokens);

  let safeCreators: Record<string, string> | undefined;
  if (opts?.creatorsSnapshot) {
    const filtered: Record<string, string> = {};
    for (const [k, v] of Object.entries(opts.creatorsSnapshot)) {
      if (k.startsWith(CREATOR_STORAGE_PREFIX) && typeof v === 'string' && v.length <= 400_000) {
        filtered[k] = v;
      }
    }
    if (Object.keys(filtered).length > 0) safeCreators = filtered;
  }

  const targetLocales = resolveTargetLocales(state.targetLocales, state.copyLanguage);
  const localeDrafts: LocaleDrafts = {};
  for (const [code, draft] of Object.entries(state.localeDrafts ?? {})) {
    const savedFlow = downgradeTransientFlow(draft.flow, cleanInput, stripProofTokens);
    if ('result' in savedFlow) {
      localeDrafts[code as Locale] = {
        flow: { ...savedFlow, result: { ...savedFlow.result, image: undefined } },
        version: draft.version,
      };
    }
  }
  return {
    schemaVersion: 1,
    savedAt: state.savedAt ?? new Date().toISOString(),
    inStudio: Boolean(state.inStudio),
    input: cleanInput,
    market: VALID_MARKETS.has(state.market) ? state.market : 'us',
    audience: state.audience || 'general',
    custom: state.custom || '',
    selected: state.selected.filter(ch => VALID_CHANNELS.has(ch)),
    copyLanguage: VALID_LANGUAGES.has(state.copyLanguage) ? state.copyLanguage : 'en',
    glossary: normalizeGlossarySnapshot(state.glossary, state.copyLanguage),
    targetLocales,
    failedLocales: (state.failedLocales ?? []).filter(code => targetLocales.includes(code)),
    localeDrafts,
    dirty: Boolean(state.dirty),
    flow: safeFlow,
    channel: VALID_CHANNELS.has(state.channel) ? state.channel : 'Website',
    version: state.version === 2 ? 2 : 1,
    visualTheme: VALID_VISUAL_THEMES.has(state.visualTheme) ? state.visualTheme : 'indigo',
    ...(safeCreators ? { creatorsSnapshot: safeCreators } : {}),
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function validateGlossaryField(raw: unknown): boolean {
  if (raw === undefined) return true;
  if (!isPlainObject(raw)) return false;
  if (raw.protectedTerms !== undefined && (!Array.isArray(raw.protectedTerms) || raw.protectedTerms.some(t => typeof t !== 'string'))) {
    return false;
  }
  if (raw.bannedTerms !== undefined && (!Array.isArray(raw.bannedTerms) || raw.bannedTerms.some(t => typeof t !== 'string'))) {
    return false;
  }
  if (
    raw.preferredTranslations !== undefined &&
    (Array.isArray(raw.preferredTranslations)
      ? raw.preferredTranslations.some(
        p => !isPlainObject(p) || typeof p.source !== 'string' || typeof p.target !== 'string',
      )
      : !isPlainObject(raw.preferredTranslations))
  ) {
    return false;
  }
  return true;
}

function validateResultPayload(raw: unknown): boolean {
  if (!isPlainObject(raw)) return false;
  const profile = raw.profile;
  const config = raw.config;
  const risks = raw.risks;
  const versions = raw.versions;

  if (
    !isPlainObject(profile) ||
    typeof profile.name !== 'string' ||
    !profile.name.trim() ||
    !Array.isArray(profile.attributes) ||
    profile.attributes.some(a => typeof a !== 'string') ||
    typeof profile.source !== 'string'
  ) {
    return false;
  }

  if (!isPlainObject(config) || !isPlainObject(config.market) || !isPlainObject(config.audience)) {
    return false;
  }
  if (
    typeof config.market.id !== 'string' ||
    !VALID_MARKETS.has(config.market.id) ||
    typeof config.market.name !== 'string' ||
    typeof config.market.zh !== 'string'
  ) {
    return false;
  }
  if (
    typeof config.audience.id !== 'string' ||
    typeof config.audience.name !== 'string' ||
    typeof config.audience.zh !== 'string'
  ) {
    return false;
  }
  if (
    !Array.isArray(config.channels) ||
    config.channels.length === 0 ||
    config.channels.some(ch => typeof ch !== 'string' || !VALID_CHANNELS.has(ch as Channel))
  ) {
    return false;
  }
  if (
    config.copyLanguage !== undefined &&
    (typeof config.copyLanguage !== 'string' || !VALID_LANGUAGES.has(config.copyLanguage as Locale))
  ) {
    return false;
  }
  if (!validateGlossaryField(config.glossary)) {
    return false;
  }

  if (!Array.isArray(risks) || risks.some(r => !isPlainObject(r) || typeof r.dimension !== 'string' || typeof r.level !== 'string')) {
    return false;
  }

  if (!Array.isArray(versions) || versions.length === 0) return false;
  for (const ver of versions) {
    if (!isPlainObject(ver) || (ver.number !== 1 && ver.number !== 2) || (ver.source !== 'mock' && ver.source !== 'getrun')) {
      return false;
    }
    if (!Array.isArray(ver.sellingPoints) || ver.sellingPoints.some(sp => !isPlainObject(sp) || typeof sp.localized !== 'string')) {
      return false;
    }
    if (!Array.isArray(ver.assets)) return false;
    for (const asset of ver.assets) {
      if (
        !isPlainObject(asset) ||
        typeof asset.channel !== 'string' ||
        !VALID_CHANNELS.has(asset.channel as Channel) ||
        !Array.isArray(asset.sections) ||
        asset.sections.some(sec => !isPlainObject(sec) || typeof sec.label !== 'string' || typeof sec.text !== 'string')
      ) {
        return false;
      }
      if (asset.visual !== undefined) {
        if (
          !isPlainObject(asset.visual) ||
          typeof asset.visual.headline !== 'string' ||
          !Array.isArray(asset.visual.benefits) ||
          asset.visual.benefits.some(b => typeof b !== 'string') ||
          typeof asset.visual.cta !== 'string'
        ) {
          return false;
        }
      }
      if (
        (asset.culturalNotes !== undefined && (!Array.isArray(asset.culturalNotes) || asset.culturalNotes.some(n => typeof n !== 'string'))) ||
        (asset.culturalNotesZh !== undefined && (!Array.isArray(asset.culturalNotesZh) || asset.culturalNotesZh.some(n => typeof n !== 'string')))
      ) {
        return false;
      }
    }
    if (!Array.isArray(ver.changes) || ver.changes.some(c => typeof c !== 'string')) {
      return false;
    }
  }

  return true;
}

function validateFeedbackArray(raw: unknown): boolean {
  if (!Array.isArray(raw)) return false;
  return raw.every(
    fb =>
      isPlainObject(fb) &&
      isPlainObject(fb.persona) &&
      typeof fb.persona.name === 'string' &&
      typeof fb.persona.profile === 'string' &&
      typeof fb.comment === 'string',
  );
}

export function parsePersistedCampaignJson(
  raw: string,
): { ok: true; snapshot: PersistedCampaignSnapshot } | { ok: false; error: string } {
  if (!raw || raw.length > MAX_SNAPSHOT_BYTES) {
    return { ok: false, error: 'Snapshot file is empty or exceeds size limit (4 MB).' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax.' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Snapshot root must be a JSON object.' };
  }

  const obj = parsed;
  if (obj.schemaVersion !== 1) {
    return { ok: false, error: 'Unsupported snapshot schemaVersion.' };
  }
  if (typeof obj.savedAt !== 'string' || !obj.savedAt.trim() || typeof obj.inStudio !== 'boolean') {
    return { ok: false, error: 'Missing required snapshot metadata (savedAt/inStudio).' };
  }
  if (typeof obj.market !== 'string' || !VALID_MARKETS.has(obj.market)) {
    return { ok: false, error: 'Invalid or unsupported target market.' };
  }
  if (typeof obj.audience !== 'string' || typeof obj.custom !== 'string' || typeof obj.dirty !== 'boolean') {
    return { ok: false, error: 'Invalid audience or draft flags in snapshot.' };
  }
  if (typeof obj.copyLanguage !== 'string' || !VALID_LANGUAGES.has(obj.copyLanguage as Locale)) {
    return { ok: false, error: 'Invalid copyLanguage in snapshot.' };
  }
  if (
    !Array.isArray(obj.selected) ||
    obj.selected.some(ch => typeof ch !== 'string' || !VALID_CHANNELS.has(ch as Channel))
  ) {
    return { ok: false, error: 'Snapshot must specify at least one valid distribution channel.' };
  }
  if (typeof obj.channel !== 'string' || !VALID_CHANNELS.has(obj.channel as Channel)) {
    return { ok: false, error: 'Invalid active channel in snapshot.' };
  }
  if (obj.version !== 1 && obj.version !== 2) {
    return { ok: false, error: 'Invalid version number in snapshot.' };
  }
  if (typeof obj.visualTheme !== 'string' || !VALID_VISUAL_THEMES.has(obj.visualTheme as VisualTheme)) {
    return { ok: false, error: 'Invalid visualTheme in snapshot.' };
  }
  if (!validateGlossaryField(obj.glossary)) {
    return { ok: false, error: 'Invalid glossary structure in snapshot.' };
  }
  if (!isPlainObject(obj.input) || typeof obj.input.description !== 'string') {
    return { ok: false, error: 'Invalid product input in snapshot.' };
  }
  if (!isPlainObject(obj.flow)) {
    return { ok: false, error: 'Missing workflow state in snapshot.' };
  }

  const flowObj = obj.flow;
  if (typeof flowObj.status !== 'string' || !VALID_FLOW_STATUSES.has(flowObj.status)) {
    return { ok: false, error: 'Invalid workflow status in snapshot.' };
  }

  if (flowObj.status !== 'empty' && flowObj.status !== 'ready') {
    if (!validateResultPayload(flowObj.result)) {
      return { ok: false, error: 'Snapshot result payload is incomplete or malformed.' };
    }
    if ((flowObj.status === 'feedback-ready' || flowObj.status === 'refined') && !validateFeedbackArray(flowObj.feedback)) {
      return { ok: false, error: 'Snapshot feedback payload is incomplete or malformed.' };
    }
  }

  if (obj.creatorsSnapshot !== undefined) {
    if (!isPlainObject(obj.creatorsSnapshot)) {
      return { ok: false, error: 'Invalid creatorsSnapshot format.' };
    }
    for (const [k, v] of Object.entries(obj.creatorsSnapshot)) {
      if (!k.startsWith(CREATOR_STORAGE_PREFIX) || typeof v !== 'string') {
        return { ok: false, error: `Invalid creator storage key: ${k}` };
      }
    }
  }

  const drafts: LocaleDrafts = {};
  if (obj.localeDrafts !== undefined) {
    if (!isPlainObject(obj.localeDrafts)) return { ok: false, error: 'Invalid language drafts.' };
    for (const [code, entry] of Object.entries(obj.localeDrafts)) {
      if (!VALID_LANGUAGES.has(code as Locale) || !isPlainObject(entry)
        || (entry.version !== 1 && entry.version !== 2) || !isPlainObject(entry.flow)
        || !validateResultPayload(entry.flow.result)) return { ok: false, error: 'Invalid language draft.' };
      const draft = entry.flow;
      if (!isPlainObject(draft.result) || !isPlainObject(draft.result.config) || draft.result.config.copyLanguage !== code
        || (draft.status !== 'generated' && draft.status !== 'feedback-ready' && draft.status !== 'refined')
        || ((draft.status === 'feedback-ready' || draft.status === 'refined') && !validateFeedbackArray(draft.feedback))) {
        return { ok: false, error: 'Invalid workflow in language draft.' };
      }
      drafts[code as Locale] = { flow: draft as unknown as NonNullable<LocaleDrafts[Locale]>['flow'], version: entry.version };
    }
  }

  const normalized = serializeCampaignSnapshot(
    {
      inStudio: obj.inStudio,
      input: obj.input as unknown as ProductInput,
      market: obj.market,
      audience: obj.audience,
      custom: obj.custom,
      selected: obj.selected as Channel[],
      copyLanguage: obj.copyLanguage as Locale,
      glossary: normalizeGlossarySnapshot(obj.glossary, obj.copyLanguage as Locale),
      targetLocales: resolveTargetLocales(obj.targetLocales, obj.copyLanguage as Locale),
      failedLocales: Array.isArray(obj.failedLocales) ? obj.failedLocales.filter(code => VALID_LANGUAGES.has(code)) : [],
      localeDrafts: drafts,
      dirty: obj.dirty,
      flow: obj.flow as unknown as WorkflowState,
      channel: obj.channel as Channel,
      version: obj.version,
      visualTheme: obj.visualTheme as VisualTheme,
      savedAt: obj.savedAt,
    },
    {
      creatorsSnapshot: obj.creatorsSnapshot as Record<string, string> | undefined,
    },
  );

  return { ok: true, snapshot: normalized };
}

export function savePersistedCampaignDraft(snapshot: PersistedCampaignSnapshot): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const serialized = JSON.stringify(snapshot);
    if (serialized.length > MAX_SNAPSHOT_BYTES) return false;
    window.localStorage.setItem(CAMPAIGN_DRAFT_STORAGE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

export function loadPersistedCampaignDraft(): PersistedCampaignSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CAMPAIGN_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = parsePersistedCampaignJson(raw);
    return parsed.ok ? parsed.snapshot : null;
  } catch {
    return null;
  }
}

export function clearPersistedCampaignDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CAMPAIGN_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function downloadCampaignSnapshotJson(
  snapshot: PersistedCampaignSnapshot,
  projectName: string,
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const slug =
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'localchemy-campaign';
  const blob = new Blob([JSON.stringify(snapshot)], {
    type: 'application/json;charset=utf-8',
  });
  if (blob.size > MAX_SNAPSHOT_BYTES) return false;
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = `${slug}-workspace.json`;
  anchor.rel = 'noopener';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(href), 1500);
  return true;
}
