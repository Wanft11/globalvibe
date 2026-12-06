export type Channel = 'TikTok' | 'Instagram' | 'Reddit' | 'Website' | 'B2B Email';
export type Locale = import('../lib/languages').Language;
export type ColorMode = 'light' | 'dark';
export type VisualTheme = 'indigo' | 'travertine' | 'obsidian';
export type DemoCaseId = 'powerbank' | 'beauty' | 'coffee' | 'mammotion';
export type AiMode = 'live' | 'mock';

export interface ComplianceRuleHit {
  rule_id: string;
  rulesetVersion: string;
  severity: 'High' | 'Medium' | 'Low';
  category: 'absolute-claim' | 'disclaimer-mismatch' | 'currency-format' | 'missing-eu-requirements' | 'price-consistency';
  evidence_span: string;
  location: string;
  explanation: string;
  explanationZh: string;
  suggestion: string;
  suggestionZh: string;
}

export interface ProductImage {
  src: string;
  cleanSrc?: string;
  dataUrl?: string;
  name: string;
  demo?: DemoCaseId;
}

export interface ProductInput {
  description: string;
  image?: ProductImage;
}

export interface ProductProfile {
  name: string;
  nameZh?: string;
  attributes: string[];
  source: 'demo' | 'text' | 'image';
  demoId?: DemoCaseId;
}

export interface MarketProfile {
  id: string;
  name: string;
  zh: string;
  guidance: string;
  guidanceZh: string;
}

export interface AudienceProfile {
  id: string;
  name: string;
  zh: string;
}

export interface LocalizationConfig {
  copyLanguage?: Locale;
  market: MarketProfile;
  audience: AudienceProfile;
  channels: Channel[];
}

export interface SellingPoint {
  sourceIds?: string[];
  groundingStatus?: 'grounded' | 'unverified_hypothesis';
  id: string;
  original: string;
  literal: string;
  localized: string;
  highlight: string;
  reason: string;
  reasonZh?: string;
}

export const riskDimensions = [
  'Language & Tone',
  'Cultural Sensitivity',
  'Marketing Claims',
  'Visual Adaptation',
  'Units & Localization',
] as const;

export interface CulturalRisk {
  id: string;
  dimension: typeof riskDimensions[number];
  level: 'High' | 'Medium' | 'Low';
  original: string;
  explanation: string;
  explanationZh?: string;
  recommendation: string;
  recommendationZh?: string;
}

export interface PlatformAsset {
  channel: Channel;
  sections: { label: string; text: string }[];
  visual?: { headline: string; benefits: string[]; cta: string };
  culturalNotes?: string[];
  culturalNotesZh?: string[];
}

export type PersonaArchetype = 'convenience' | 'skeptic' | 'specialist';

export interface ConsumerPersona {
  id: string;
  name: string;
  profile: string;
  profileZh?: string;
  initials: string;
  archetype?: PersonaArchetype;
}

export interface FeedbackScores {
  clarity: number;
  relevance: number;
  trust: number;
}

export interface FeedbackIssue {
  sectionLabel: string;
  quote: string;
  quoteVerified?: boolean;
  severity: 'High' | 'Medium' | 'Low';
  suggestedDirection: string;
  suggestedDirectionZh?: string;
}

export interface ZhihuLivedContext {
  label: string;
  labelEn: string;
  snippet: string;
}

export interface ZhihuSourceRef {
  id: string;
  title: string;
  url: string;
  author: string;
  authorBadge?: string;
  excerpt: string;
  livedContext?: ZhihuLivedContext;
  featuredComments?: string[];
  proofToken?: string;
}

export interface ConsumerFeedback {
  sourceIds: string[];
  groundingStatus: 'grounded' | 'unverified_hypothesis';
  persona: ConsumerPersona;
  comment: string;
  commentZh?: string;
  purchaseInterest: string;
  purchaseInterestZh?: string;
  messageClarity: string;
  messageClarityZh?: string;
  trustConcerns: string;
  trustConcernsZh?: string;
  scores?: FeedbackScores;
  issue?: FeedbackIssue;
  matchedSources?: ZhihuSourceRef[];
  sourceRationale?: string;
  sourceRationaleZh?: string;
  testedChannel?: Channel;
  testedSnapshotKey?: string;
}

export interface CopilotTargetCritique {
  personaName: string;
  sectionLabel: string;
  quote?: string;
  concern: string;
  suggestedDirection: string;
  sourceIds?: string[];
}

export interface VersionRevisionTrace {
  channel: Channel;
  sectionLabel: string;
  beforeText: string;
  afterText: string;
  reason: string;
  reasonZh?: string;
  sourceIds: string[];
}

export interface ContentVersion {
  number: 1 | 2;
  source: 'mock' | 'getrun';
  sellingPoints: SellingPoint[];
  assets: PlatformAsset[];
  changes: string[];
  changesZh?: string[];
  revisionTraces?: VersionRevisionTrace[];
  referencedSources?: ZhihuSourceRef[];
}

export type CommunitySignalTier = 'actionable' | 'background';
export type CommunitySignalCategory = 'pain' | 'lived_scene' | 'competitor' | 'compliance';

export interface RedditCommentSnippet {
  author: string;
  body: string;
  score: number;
}

export interface ZhihuReference {
  id: string;
  title: string;
  excerpt: string;
  url: string;
  author: string;
  authorBadge?: string;
  livedContext?: ZhihuLivedContext;
  featuredComments?: string[];
  proofToken?: string;
  contentType: 'Answer' | 'Article' | 'Post';
  voteUpCount: number;
  commentCount: number;
  authorityLevel?: string;
  createdAt?: string;
  editedAt?: string;
  rankingScore?: number;
  mayBeOutdated?: boolean;
  signalTier?: CommunitySignalTier;
  signalCategories?: CommunitySignalCategory[];
  marketMatch?: 'target' | 'product-only';
  relevanceText?: string;
}

export interface ZhihuQuestionAnswer {
  url: string;
  excerpt: string;
}

export interface ZhihuQuestionAnswers {
  source: 'live' | 'fallback';
  answers: ZhihuQuestionAnswer[];
  degradedReason?: ZhihuDegradedReason;
}

export type ZhihuDegradedReason = 'unconfigured' | 'credentials' | 'quota' | 'empty' | 'upstream';
export type ZhihuErrorCode = 'quota' | 'network' | 'origin' | 'upstream';

export interface ZhihuInsightPack {
  source: 'live' | 'fallback';
  degradedReason?: ZhihuDegradedReason;
  activeQuery: string;
  suggestedQueries: string[];
  items: ZhihuReference[];
  matchScope?: 'target' | 'product-only' | 'none';
  zhidaBrief?: string;
  zhidaLocale?: Locale;
  zhidaSource?: 'live' | 'fallback';
  zhidaDegradedReason?: ZhihuDegradedReason;
}

export type RedditDegradedReason = 'quota' | 'empty' | 'upstream';

export interface RedditQuerySuggestion {
  label: string;
  subreddit: string;
  query: string;
}

export interface RedditPainPost {
  id: string;
  subreddit: string;
  title: string;
  excerpt: string;
  url: string;
  author: string;
  score: number;
  numComments: number;
  createdAt?: string;
  isRecent30d?: boolean;
  painSignals: string[];
  topComments?: RedditCommentSnippet[];
  signalTier?: CommunitySignalTier;
  signalCategories?: CommunitySignalCategory[];
  proofToken?: string;
}

export interface RedditRadarPack {
  source: 'live' | 'fallback';
  degradedReason?: RedditDegradedReason;
  subreddit: string;
  activeQuery: string;
  suggestedQueries: RedditQuerySuggestion[];
  retriedForPain?: boolean;
  items: RedditPainPost[];
}

export interface CommunitySourceEvidence {
  id: string;
  platform: 'reddit' | 'zhihu';
  title: string;
  author: string;
  url: string;
  snippet: string;
  isLive: boolean;
  signalTier?: CommunitySignalTier;
  topComment?: string;
  proofToken?: string;
}

export interface MarketingIdeaCard {
  id: string;
  angleTag: string;
  angleTagZh: string;
  title: string;
  titleZh: string;
  hookPreview: string;
  whyItWorks: string;
  whyItWorksZh: string;
  recommendedChannel: Channel;
  seasonalContext?: string;
  evidenceSources: CommunitySourceEvidence[];
}

export interface ProductInsightCard {
  id: string;
  painTitle: string;
  painTitleZh: string;
  userFriction: string;
  userFrictionZh: string;
  pmOpportunity: string;
  pmOpportunityZh: string;
  priority: 'P0' | 'P1';
  evidenceSources: CommunitySourceEvidence[];
}

export interface IdeaHubPack {
  marketingIdeas: MarketingIdeaCard[];
  productInsights: ProductInsightCard[];
  liveSourceCount: number;
}

export interface LocalizationResult {
  profile: ProductProfile;
  sourceDescription?: string;
  config: LocalizationConfig;
  image?: ProductImage;
  risks: CulturalRisk[];
  versions: ContentVersion[];
}

export interface CopilotEdit {
  label: string;
  oldText?: string;
  newText: string;
  reason: string;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  blockedReason?: string;
  edits?: CopilotEdit[];
  targetChannel?: Channel;
  targetVersion?: 1 | 2;
  snapshotKey?: string;
  applied?: boolean;
  discarded?: boolean;
  source?: 'live' | 'simulation';
  errorCode?: string;
  retryInstruction?: string;
  retryRequestId?: string;
  retryTargetCritique?: CopilotTargetCritique;
  retryEvidenceSource?: ZhihuSourceRef;
  communityDraft?: { title: string; url?: string; field: string; edit?: CopilotEdit };
}

export type WorkflowState =
  | { status: 'empty' | 'ready' | 'analyzing' }
  | { status: 'creating'; result: LocalizationResult }
  | { status: 'generated'; result: LocalizationResult }
  | { status: 'testing' | 'feedback-ready' | 'refined'; result: LocalizationResult; feedback: ConsumerFeedback[] };
