import type {
  CommunitySignalCategory,
  CommunitySignalTier,
  RedditCommentSnippet,
  RedditDegradedReason,
  RedditPainPost,
  RedditQuerySuggestion,
  RedditRadarPack,
} from './types';

export interface RawRedditComment {
  id?: string | number;
  author?: string;
  body?: string;
  score?: number;
  stickied?: boolean;
}

export interface RawRedditPost {
  id?: string | number;
  subreddit?: string;
  title?: string;
  selftext?: string;
  author?: string;
  score?: number;
  num_comments?: number;
  created_utc?: number | string;
  permalink?: string;
  url?: string;
  stickied?: boolean;
  over_18?: boolean;
}

export interface RedditTargetPlan {
  primary: { subreddit: string; query: string };
  suggestedQueries: RedditQuerySuggestion[];
}

const PAIN_PATTERNS: Array<[RegExp, string]> = [
  [/\b(issue|problem|bug|error|fail|failing|broken|brick|defect)\b/i, 'Reliability issue'],
  [/\b(remap|mapping|zone|rtk|signal|gps|disconnect|drop)\b/i, 'Setup / Signal friction'],
  [/\b(winter|storage|weather|rain|snow|frost|outdoor)\b/i, 'Seasonal / Storage'],
  [/\b(cable|cord|plug|port|usb-c|charging|watt)\b/i, 'Port / Cable friction'],
  [/\b(heavy|weight|bulky|size|fit|pocket|carry|travel)\b/i, 'Portability / Size'],
  [/\b(battery|drain|capacity|heat|hot|warm|overheat|noise)\b/i, 'Battery / Thermal'],
  [/\b(magnetic|magsafe|grip|slide|slip|attachment)\b/i, 'Mount / Fit concern'],
  [/\b(wish|hope|annoying|hate|frustrat|disappoint|return|refund)\b/i, 'Unmet expectation'],
  [/\b(worth|recommend|alternative|compare|vs|better|advice|help)\b|\?/i, 'Buyer hesitation / Q&A'],
];

const NON_EMPTY_SUBREDDITS: Record<string, RedditTargetPlan> = {
  mower: {
    primary: { subreddit: 'MammotionTechnology', query: '' },
    suggestedQueries: [
      { label: 'r/MammotionTechnology · Recent (30d)', subreddit: 'MammotionTechnology', query: '' },
      { label: 'RTK & Winter Storage', subreddit: 'MammotionTechnology', query: 'winter storage' },
      { label: 'Mapping & App Updates', subreddit: 'MammotionTechnology', query: 'map' },
    ],
  },
  powerbank: {
    primary: { subreddit: 'UsbCHardware', query: 'power bank' },
    suggestedQueries: [
      { label: 'r/UsbCHardware · Power Banks', subreddit: 'UsbCHardware', query: 'power bank' },
      { label: 'Built-in Cables & Failure', subreddit: 'UsbCHardware', query: 'cable' },
      { label: 'Magnetic / Travel Carry', subreddit: 'UsbCHardware', query: 'magnetic' },
    ],
  },
  charger: {
    primary: { subreddit: 'UsbCHardware', query: 'charger' },
    suggestedQueries: [
      { label: 'r/UsbCHardware · Chargers', subreddit: 'UsbCHardware', query: 'charger' },
      { label: 'GaN Heat & Wattage', subreddit: 'UsbCHardware', query: '100W' },
      { label: 'Multi-port Travel', subreddit: 'UsbCHardware', query: 'travel' },
    ],
  },
  beauty: {
    primary: { subreddit: 'redlighttherapy', query: '' },
    suggestedQueries: [
      { label: 'r/redlighttherapy · Buyer Q&A', subreddit: 'redlighttherapy', query: '' },
      { label: 'r/SkincareAddiction · Devices', subreddit: 'SkincareAddiction', query: 'device' },
      { label: 'Sensitivity & Routine', subreddit: 'redlighttherapy', query: 'wand' },
    ],
  },
  coffee: {
    primary: { subreddit: 'espresso', query: 'portable' },
    suggestedQueries: [
      { label: 'r/espresso · Portable Gear', subreddit: 'espresso', query: 'portable' },
      { label: 'Travel Grinder & Brewing', subreddit: 'espresso', query: 'travel' },
      { label: 'Cleanup & Pressure Issues', subreddit: 'espresso', query: 'issue' },
    ],
  },
  fragrance: {
    primary: { subreddit: 'luxurycandles', query: '' },
    suggestedQueries: [
      { label: 'r/luxurycandles · Home Scent', subreddit: 'luxurycandles', query: '' },
      { label: 'Diffusers & Gift Buying', subreddit: 'fragrance', query: 'diffuser' },
    ],
  },
  pets: {
    primary: { subreddit: 'pets', query: '' },
    suggestedQueries: [
      { label: 'r/pets · Recent Discussions', subreddit: 'pets', query: '' },
      { label: 'r/BuyItForLife · Pet Gear', subreddit: 'BuyItForLife', query: 'pet' },
    ],
  },
  baby: {
    primary: { subreddit: 'beyondthebump', query: 'stroller' },
    suggestedQueries: [
      { label: 'r/beyondthebump · Strollers', subreddit: 'beyondthebump', query: 'stroller' },
      { label: 'Travel & Fold Friction', subreddit: 'beyondthebump', query: 'travel stroller' },
    ],
  },
  tools: {
    primary: { subreddit: 'Tools', query: 'cordless' },
    suggestedQueries: [
      { label: 'r/Tools · Cordless Tools', subreddit: 'Tools', query: 'cordless' },
      { label: 'Battery & Durability', subreddit: 'Tools', query: 'battery' },
    ],
  },
  furniture: {
    primary: { subreddit: 'HomeDecorating', query: 'sofa' },
    suggestedQueries: [
      { label: 'r/HomeDecorating · Furniture', subreddit: 'HomeDecorating', query: 'sofa' },
      { label: 'r/BuyItForLife · Furniture', subreddit: 'BuyItForLife', query: 'furniture' },
    ],
  },
  apparel: {
    primary: { subreddit: 'BuyItForLife', query: 'jacket' },
    suggestedQueries: [
      { label: 'r/BuyItForLife · Apparel Quality', subreddit: 'BuyItForLife', query: 'jacket' },
      { label: 'r/frugalmalefashion · Fit & Value', subreddit: 'frugalmalefashion', query: 'review' },
    ],
  },
  default: {
    primary: { subreddit: 'BuyItForLife', query: 'recommend' },
    suggestedQueries: [
      { label: 'r/BuyItForLife · Durability', subreddit: 'BuyItForLife', query: 'recommend' },
      { label: 'r/gadgets · User Pain Points', subreddit: 'gadgets', query: 'review' },
    ],
  },
};

export function selectRedditTargets(input: {
  productName?: string;
  productNameZh?: string;
  description?: string;
  marketId?: string;
}): RedditTargetPlan {
  const corpus = `${input.productName ?? ''} ${input.productNameZh ?? ''} ${input.description ?? ''}`.toLowerCase();

  if (/mammotion|luba|robot(?:ic)?\s*(?:lawn\s*)?mower|割草机器人|割草机/.test(corpus)) {
    return NON_EMPTY_SUBREDDITS.mower;
  }
  if (/power\s*bank|充电宝|移动电源|\bmah\b|\bwh\b/.test(corpus)) {
    return NON_EMPTY_SUBREDDITS.powerbank;
  }
  if (/charger|gan|氮化镓|充电器|快充站|拓展坞/.test(corpus)) {
    return NON_EMPTY_SUBREDDITS.charger;
  }
  if (/red[\s-]?light|facial\s*wand|beauty\s*device|skincare|serum|美容仪|射频|护肤|精华|面霜/.test(corpus)) {
    return NON_EMPTY_SUBREDDITS.beauty;
  }
  if (/espresso|coffee|咖啡|萃取|研磨/.test(corpus)) {
    return NON_EMPTY_SUBREDDITS.coffee;
  }
  if (/diffuser|fragrance|perfume|candle|oud|香氛|香薰|无火/.test(corpus)) {
    return NON_EMPTY_SUBREDDITS.fragrance;
  }
  if (/stroller|pushchair|baby|婴儿车|儿童推车|母婴/.test(corpus)) {
    return NON_EMPTY_SUBREDDITS.baby;
  }
  if (/pet|litter|dog|cat|宠物|猫砂|猫粮|狗粮/.test(corpus)) {
    return NON_EMPTY_SUBREDDITS.pets;
  }
  if (/drill|wrench|power\s*tool|电动工具|电钻|扳手/.test(corpus)) {
    return NON_EMPTY_SUBREDDITS.tools;
  }
  if (/sofa|chair|desk|furniture|家具|沙发|餐桌/.test(corpus)) {
    return NON_EMPTY_SUBREDDITS.furniture;
  }
  if (/dress|coat|jacket|apparel|clothing|服装|连衣裙|外套/.test(corpus)) {
    return NON_EMPTY_SUBREDDITS.apparel;
  }

  return NON_EMPTY_SUBREDDITS.default;
}

export function sanitizeRedditPermalink(
  rawPermalink: string | undefined,
  subreddit: string | undefined,
  id: string | undefined,
): string | undefined {
  const cleanSub = (subreddit ?? '').trim();
  const cleanId = (id ?? '').trim();

  if (rawPermalink) {
    const trimmed = rawPermalink.trim();
    let pathname = '';
    if (trimmed.startsWith('/')) {
      pathname = trimmed.split('?')[0];
    } else {
      try {
        const parsed = new URL(trimmed);
        const validHost =
          parsed.hostname === 'www.reddit.com' ||
          parsed.hostname === 'reddit.com' ||
          parsed.hostname === 'old.reddit.com';
        if (parsed.protocol !== 'https:' || !validHost) return undefined;
        pathname = parsed.pathname;
      } catch {
        return undefined;
      }
    }
    if (/^\/r\/[A-Za-z0-9_]{2,40}\/comments\/[a-z0-9]{4,12}(?:\/|$)/i.test(pathname)) {
      return `https://www.reddit.com${pathname.endsWith('/') ? pathname : `${pathname}/`}`;
    }
    return undefined;
  }

  if (/^[A-Za-z0-9_]{2,40}$/.test(cleanSub) && /^[a-z0-9]{4,12}$/i.test(cleanId)) {
    return `https://www.reddit.com/r/${cleanSub}/comments/${cleanId}/`;
  }
  return undefined;
}

export function isLikelyBotAuthor(author: string): boolean {
  const normalized = author.trim();
  if (!normalized) return true;
  if (/^\[?(deleted|removed)\]?$/i.test(normalized)) return true;
  if (
    /^(?:AutoModerator|RemindMeBot|SaveVideo|DownloadVideo|haikusbot|WikiTextBot|sneakpeekbot|TotesMessenger|RepostSleuthBot|transcribersofreddit|BackTickBot|GoodBot_BadBot|MetricBot|PriceBot|AffiliateBot|MonitorBot|HelperBot|SpamBot|ModBot|SearchBot)$/i.test(
      normalized,
    )
  ) {
    return true;
  }
  return (
    /(?:^|[_-])bot\d*$/i.test(normalized) ||
    /(?:helper|remind|spam|auto|repost|archive|transcriber|sneakpeek|wikitext|price|promo|metric|affiliate|monitor|search|save|download)bot\d*$/i.test(
      normalized,
    )
  );
}

function cleanText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractPainSignals(text: string): string[] {
  const hits: string[] = [];
  for (const [pattern, label] of PAIN_PATTERNS) {
    if (pattern.test(text) && !hits.includes(label)) {
      hits.push(label);
    }
    if (hits.length >= 3) break;
  }
  return hits;
}

function parseUnixSeconds(raw: number | string | undefined): string | undefined {
  if (raw === undefined || raw === null || String(raw).trim() === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  const ms = num > 1e12 ? num : num * 1000;
  if (ms < Date.UTC(2015, 0, 1) || ms > Date.now() + 86400_000) return undefined;
  return new Date(ms).toISOString();
}

export function normalizeRedditComments(rawComments: RawRedditComment[]): RedditCommentSnippet[] {
  const out: RedditCommentSnippet[] = [];
  const seen = new Set<string>();

  for (const raw of rawComments) {
    if (raw.stickied) continue;
    const author = cleanText(raw.author);
    if (isLikelyBotAuthor(author)) continue;
    const body = cleanText(raw.body);
    if (body.length < 20 || /^\[?(deleted|removed)\]?$/i.test(body)) continue;
    const trimmed = body.length > 240 ? `${body.slice(0, 237).trim()}…` : body;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      author,
      body: trimmed,
      score: Math.max(0, Number(raw.score ?? 0) || 0),
    });
  }

  return out.sort((a, b) => b.score - a.score).slice(0, 2);
}

export function normalizeRedditItems(
  rawItems: RawRedditPost[],
  opts: {
    subreddit: string;
    windowDays?: number;
    classifySignal?: (args: {
      title: string;
      body: string;
      painSignals: string[];
    }) => {
      signalTier: CommunitySignalTier;
      signalCategories: CommunitySignalCategory[];
      isShippingOnly?: boolean;
    };
    signSource?: (source: {
      id: string;
      title: string;
      url: string;
      author: string;
      excerpt: string;
    }) => string | undefined;
  },
): RedditPainPost[] {
  const windowDays = opts.windowDays ?? 30;
  const recentCutoff = Date.now() - windowDays * 86400_000;
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();
  const ranked: Array<{ post: RedditPainPost; priority: number; index: number }> = [];

  for (const raw of rawItems) {
    if (raw.stickied || raw.over_18) continue;
    const rawId = String(raw.id ?? '').trim();
    const author = cleanText(raw.author);
    if (!rawId || isLikelyBotAuthor(author)) {
      continue;
    }

    const title = cleanText(raw.title).slice(0, 220);
    if (title.length < 8 || /^\[?(deleted|removed)\]?$/i.test(title)) continue;

    const body = cleanText(raw.selftext);
    if (/^\[?(deleted|removed)\]?$/i.test(body) && title.length < 15) continue;

    const subreddit = cleanText(raw.subreddit) || opts.subreddit;
    const url = sanitizeRedditPermalink(raw.permalink, subreddit, rawId);
    if (!url) continue;

    const normTitle = title.toLowerCase();
    const id = `rd-${rawId}`.slice(0, 48);
    // Validate both uniqueness keys BEFORE mutating either set
    if (seenIds.has(id) || seenTitles.has(normTitle)) continue;
    seenIds.add(id);
    seenTitles.add(normTitle);

    const rawExcerptSource = body && !/^\[?(deleted|removed)\]?$/i.test(body) ? body : title;
    const excerpt =
      rawExcerptSource.length > 180 ? `${rawExcerptSource.slice(0, 177).trim()}…` : rawExcerptSource;
    const createdAt = parseUnixSeconds(raw.created_utc);
    const isRecent30d = Boolean(createdAt && Date.parse(createdAt) >= recentCutoff);
    const score = Math.max(0, Number(raw.score ?? 0) || 0);
    const numComments = Math.max(0, Number(raw.num_comments ?? 0) || 0);
    const painSignals = extractPainSignals(`${title} ${body}`);
    const classified = opts.classifySignal
      ? opts.classifySignal({ title, body, painSignals })
      : {
          signalTier: (painSignals.some(s => s !== 'Buyer hesitation / Q&A')
            ? 'actionable'
            : 'background') as CommunitySignalTier,
          signalCategories: [] as CommunitySignalCategory[],
          isShippingOnly: false,
        };
    const proofToken = opts.signSource?.({
      id,
      title,
      url,
      author: `u/${author} · r/${subreddit}`,
      excerpt,
    });

    const priority =
      (classified.signalTier === 'actionable' ? 2.5 : classified.isShippingOnly ? -2 : 0) +
      painSignals.length * 1.5 +
      (body.length >= 40 ? 1.5 : 0) +
      Math.min(2, Math.log1p(score + numComments) * 0.45) +
      (isRecent30d ? 1 : 0);

    ranked.push({
      priority,
      index: ranked.length,
      post: {
        id,
        subreddit,
        title,
        excerpt,
        url,
        author,
        score,
        numComments,
        ...(createdAt ? { createdAt, isRecent30d } : {}),
        painSignals,
        signalTier: classified.signalTier,
        signalCategories: classified.signalCategories,
        ...(proofToken ? { proofToken } : {}),
      },
    });
  }

  return ranked
    .sort((a, b) => b.priority - a.priority || a.index - b.index)
    .slice(0, 4)
    .map(entry => entry.post);
}

export function buildRedditFallbackPack(
  target: RedditTargetPlan,
  reason: RedditDegradedReason,
  activeSubreddit?: string,
  activeQuery?: string,
): RedditRadarPack {
  const sub = activeSubreddit || target.primary.subreddit;
  const query = activeQuery ?? target.primary.query;
  const searchUrl = (s: string, q: string) =>
    `https://www.reddit.com/r/${encodeURIComponent(s)}/search/?q=${encodeURIComponent(q || 'issue OR review')}&restrict_sr=1&sort=new&t=month`;

  return {
    source: 'fallback',
    degradedReason: reason,
    subreddit: sub,
    activeQuery: query,
    suggestedQueries: target.suggestedQueries,
    items: [
      {
        id: `rd-fb-${sub.toLowerCase()}-1`,
        subreddit: sub,
        title: `Search r/${sub} recent 30-day buyer discussions (${query || 'setup & issues'})`,
        excerpt: `Live Reddit mirror temporarily degraded (${reason}). Open r/${sub} directly to inspect unfiltered buyer pain points from the past 30 days.`,
        url: searchUrl(sub, query),
        author: `r/${sub}`,
        score: 0,
        numComments: 0,
        painSignals: ['Direct subreddit search'],
      },
    ],
  };
}
