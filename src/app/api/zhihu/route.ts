import { localize } from '@/lib/i18n';
import { createHash } from 'node:crypto';
import { buildDimensionQueries, extractProductNoun } from '@/lib/zhihu-query-matrix';
import { languageCodes, languages } from '@/lib/languages';
import { z } from 'zod';
import { productSearchScope, relevantZhihuItems } from '@/lib/zhihu-relevance';
import { zhihuQuestionUrl } from '@/lib/zhihu-question-url';
import { classifyZhihuSignal } from '@/domain/community-signal';
import { signZhihuSource } from '@/domain/zhihu-source-token';
import type {
  Channel,
  ZhihuDegradedReason,
  ZhihuInsightPack,
  ZhihuLivedContext,
  ZhihuReference,
  ZhihuQuestionAnswers,
} from '@/domain/types';

export const maxDuration = 30;

const ZHIHU_SEARCH_URL = 'https://developer.zhihu.com/api/v1/content/zhihu_search';
const ZHIHU_ANSWERS_URL = 'https://developer.zhihu.com/api/v1/content/question_answers';
const ZHIHU_ZHIDA_URL = 'https://developer.zhihu.com/v1/chat/completions';

const channelEnum = z.enum(['TikTok', 'Instagram', 'Reddit', 'Website', 'B2B Email']);
const localeEnum = z.enum(languageCodes);

const searchInputSchema = z.object({
  stage: z.literal('search'),
  query: z.string().trim().max(120).optional(),
  marketId: z.string().trim().max(32).optional(),
  marketZh: z.string().trim().max(40).optional(),
  audienceId: z.string().trim().max(32).optional(),
  audienceZh: z.string().trim().max(60).optional(),
  productNameZh: z.string().trim().max(160).optional(),
  description: z.string().trim().max(2500).optional(),
  channels: z.array(channelEnum).max(5).optional(),
  risks: z
    .array(
      z.object({
        dimension: z.string().max(60),
        level: z.enum(['High', 'Medium', 'Low']),
        original: z.string().max(400),
      }),
    )
    .max(8)
    .optional(),
});

const zhidaInputSchema = z.object({
  stage: z.literal('zhida'),
  locale: localeEnum.default('zh'),
  marketName: z.string().trim().min(1).max(80),
  productName: z.string().trim().min(1).max(160),
  channels: z.array(channelEnum).min(1).max(5),
  risksSummary: z.string().trim().min(1).max(1200),
});

const answersInputSchema = z.object({
  stage: z.literal('answers'),
  url: z.string().trim().max(400),
});

const requestSchema = z.discriminatedUnion('stage', [searchInputSchema, zhidaInputSchema, answersInputSchema]);

const cacheTtlMs = 15 * 60 * 1000;
const searchCache = new Map<string, { expiresAt: number; items: ZhihuReference[] }>();
const answersCache = new Map<string, { expiresAt: number; result: ZhihuQuestionAnswers }>();
const zhidaCache = new Map<string, { expiresAt: number; summary: string }>();

const ipWindowMs = 60 * 60 * 1000;
const maxPublicRequestsPerHour = 45;
const maxGlobalUpstreamPerHour = 300;
const ipHits = new Map<string, { count: number; resetAt: number }>();
let globalUpstreamWindow = { count: 0, resetAt: 0 };

// Process-wide upstream fetch budget (counts every real Zhihu API fetch, never cache hits).
// Multi-instance public deployments should back this with a shared rate-limit store.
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

// Single-process per-IP inbound guard (for AI Works single-instance demo;
// multi-instance public deployments should front this route with a shared edge/gateway limiter).
function checkPublicRateLimit(request: Request): boolean {
  const reqHostname = new URL(request.url).hostname;
  if (process.env.NODE_ENV !== 'production' && /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(reqHostname)) {
    return true;
  }

  const now = Date.now();
  const forwardedList = request.headers.get('x-forwarded-for')?.split(',').map(s => s.trim()).filter(Boolean);
  const ip =
    request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('cf-connecting-ip')?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    forwardedList?.[forwardedList.length - 1] ||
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

function checkSameOrigin(request: Request, method: 'GET' | 'POST'): boolean {
  const reqUrl = new URL(request.url);
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || reqUrl.protocol.replace(/:$/, '');
  const host =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || request.headers.get('host') || reqUrl.host;
  const expectedOrigin = `${proto}://${host}`;

  const site = request.headers.get('sec-fetch-site');
  const rawOrigin = request.headers.get('origin');
  const referer = request.headers.get('referer');

  if (site && site !== 'same-origin') return false;

  let parsedOrigin: string | null = null;
  if (rawOrigin) {
    try {
      parsedOrigin = new URL(rawOrigin).origin;
    } catch {
      return false;
    }
    if (parsedOrigin !== expectedOrigin && parsedOrigin !== reqUrl.origin) return false;
  }

  if (method === 'POST') {
    return Boolean(parsedOrigin) && (!site || site === 'same-origin');
  }

  return (
    site === 'same-origin' ||
    Boolean(parsedOrigin) ||
    Boolean(
      referer &&
        (referer === expectedOrigin ||
          referer.startsWith(`${expectedOrigin}/`) ||
          referer === reqUrl.origin ||
          referer.startsWith(`${reqUrl.origin}/`)),
    )
  );
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanTitle(raw: string): string {
  return stripHtml(raw).replace(/\s*-\s*知乎\s*$/, '').trim();
}

function sanitizeZhihuUrl(raw: string): string | undefined {
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'www.zhihu.com' ||
        parsed.hostname === 'zhuanlan.zhihu.com' ||
        parsed.hostname.endsWith('.zhihu.com'))
    ) {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

// Delegates to the shared matrix helper, which matches a known product-noun
// suffix instead of blindly slicing long tokens (that produced broken nouns
// such as `降办公桌` from `实木升降办公桌`).
function extractChineseNoun(productNameZh = '', description = ''): string {
  return extractProductNoun(productNameZh, description);
}

function buildZhihuQueries(input: z.infer<typeof searchInputSchema>): string[] {
  const corpus = `${input.productNameZh ?? ''} ${input.description ?? ''} ${(input.risks ?? []).map(r => r.original).join(' ')}`;
  const marketId = input.marketId ?? 'us';
  const livedMarket =
    marketId === 'me'
      ? '迪拜'
      : marketId === 'eu'
        ? '欧洲'
        : marketId === 'uk'
          ? '英国'
          : marketId === 'us'
            ? '美国'
            : input.marketZh?.trim() || '海外';
  const marketLabel =
    marketId === 'me' ? '中东' : marketId === 'eu' ? '欧盟' : marketId === 'uk' ? '英国' : '美国';
  const audId = input.audienceId ?? 'general';
  const chs: Channel[] = input.channels ?? [];
  const noun = extractChineseNoun(input.productNameZh, input.description);

  const candidates: string[] = [];

  // Slot #1: Target Market + Product + Lived Usage Scene.
  if (/充电宝|移动电源|毫安时|毫安|power\s*bank|\d\s*(?:mAh|Wh)\b/i.test(corpus)) {
    const scene = audId === 'outdoor' ? '露营' : audId === 'student' ? '留学' : '通勤';
    const travel = /登机|上飞机|坐飞机|航班|航司|机场|安检|carry.on|flight|airline/i.test(input.description ?? '');
    candidates.push(travel ? `${livedMarket} 充电宝 登机 安检` : `${livedMarket}${scene} 充电宝 使用体验`);
  } else if (/氮化镓|充电器|快充站|桌面充|拓展坞|耳机|音箱|键盘|鼠标|GaN|charger/i.test(corpus)) {
    const scene = audId === 'student' ? '留学' : '办公差旅';
    candidates.push(`${livedMarket}${scene} ${noun || '充电器'} 使用体验`);
  } else if (/美白|淡斑|美容仪|护肤|精华|面霜|胶原|红光|skincare|beauty device/i.test(corpus)) {
    const prod = /美容仪|射频|红光|beauty device/i.test(corpus) ? '美容仪' : '护肤精华';
    candidates.push(`${livedMarket}日常 ${prod} 使用体验`);
  } else if (/咖啡|意式|萃取|研磨|奶泡|小家电|厨房/i.test(corpus)) {
    const scene = audId === 'outdoor' || /户外|露营/.test(corpus) ? '露营' : '通勤';
    candidates.push(`${livedMarket}${scene} 便携咖啡机 使用体验`);
  } else if (marketId === 'me') {
    const topic = /香氛|香薰|无火/.test(corpus) ? '香氛送礼' : noun || '送礼';
    candidates.push(`迪拜生活 ${topic} 体验`);
  } else {
    const scene = audId === 'outdoor' ? '露营' : audId === 'student' ? '留学' : '日常';
    candidates.push(`${livedMarket}${scene} ${noun || '随身好物'} 使用体验`);
  }

  // Slot #2: compliance/operational query from the category x dimension matrix.
  // Previously this slot was one hard-coded string per hard-coded category, so
  // every other category collapsed to `跨境电商 {市场} 本土化 合规`.
  // The Middle East keeps its cultural-taboo entry first: no compliance
  // dimension expresses religious/visual taboos.
  if (marketId === 'me') candidates.push('中东 跨境电商 选品 禁忌');
  candidates.push(
    ...buildDimensionQueries({
      corpus,
      marketLabel,
      productNameZh: input.productNameZh,
      description: input.description,
      riskText: (input.risks ?? []).map(r => r.original).join(' '),
      limit: 2,
    }),
  );

  // 2. Channel-specific community playbook query (#3)
  if (chs.length) candidates.splice(2);
  if (marketId === 'me' && chs.includes('B2B Email')) {
    candidates.push('外贸 B2B 开发信 海外 采购商');
  } else if (chs.includes('Reddit')) {
    candidates.push('Reddit 海外推广 防封号 营销');
  } else if (chs.includes('TikTok')) {
    candidates.push('TikTok 出海 本土化 脚本 转化');
  } else if (chs.includes('B2B Email')) {
    candidates.push('外贸 B2B 开发信 海外 采购商');
  } else if (chs.includes('Instagram')) {
    candidates.push('Instagram 出海 品牌 视觉 种草');
  } else if (chs.includes('Website')) {
    candidates.push('跨境 独立站 落地页 转化率 优化');
  }

  const unique: string[] = [];
  for (const q of candidates) {
    const trimmed = q.trim();
    if (trimmed && !unique.includes(trimmed)) unique.push(trimmed);
    if (unique.length >= 3) break;
  }
  return unique.length ? unique : ['跨境电商 品牌出海 本土化 避坑'];
}

function buildFallbackReferences(activeQuery: string, marketId = 'us'): ZhihuReference[] {
  const searchUrl = (q: string) => `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(q)}`;
  if (/中东|宗教|斋月/.test(activeQuery) || marketId === 'me') {
    return [
      {
        id: 'fb-me-1',
        title: '中东跨境选品与视觉本地化避坑要点：酒精意象、着装规范与礼赠场景',
        excerpt: '进入阿联酋与沙特市场时，含酒精联想要彻底剥离（包括高脚酒杯器型比喻），视觉宜转向家庭待客（Majlis）与节庆礼赠语境。',
        url: searchUrl('中东 跨境电商 选品 禁忌'),
        author: '',
        contentType: 'Post',
        voteUpCount: 0,
        commentCount: 0,
      },
      {
        id: 'fb-me-2',
        title: '中国消费品牌出海中东：将参数卖点转化为家庭仪式感叙事',
        excerpt: '中东高客单人群对礼盒质感、真实材质说明高度敏感，避免虚构清真或无醇认证，如实标注成分并重构器型美学更稳妥。',
        url: searchUrl('出海 中东 本土化 营销'),
        author: '',
        contentType: 'Post',
        voteUpCount: 0,
        commentCount: 0,
      },
    ];
  }
  if (/护肤|美妆|功效/.test(activeQuery)) {
    return [
      {
        id: 'fb-beauty-1',
        title: '美妆个护出海欧美避坑要点：功效宣称红线与 Whitening 文化雷区',
        excerpt: '欧美市场严禁无临床支撑的医疗级承诺，且“美白（Whitening）”易触发肤色议题反感，主流 DTC 品牌普遍改用 Radiant Glow / Even-Toned。',
        url: searchUrl('美妆 出海 功效宣称 合规'),
        author: '',
        contentType: 'Post',
        voteUpCount: 0,
        commentCount: 0,
      },
      {
        id: 'fb-beauty-2',
        title: '家用美容仪独立站与社媒投放：从功能堆砌到日常护肤仪式感',
        excerpt: '不要出现“媲美医美院线”等易触发 FDA 审核的表述，聚焦温感按摩体验、可验证波长参数与极简视觉更有信服力。',
        url: searchUrl('美容仪 出海 合规'),
        author: '',
        contentType: 'Post',
        voteUpCount: 0,
        commentCount: 0,
      },
    ];
  }
  if (/Reddit/i.test(activeQuery)) {
    return [
      {
        id: 'fb-reddit-1',
        title: 'Reddit 出海推广避坑要点：透明亮明品牌身份替代隐性硬广',
        excerpt: 'Subreddit 版主与老用户极度排斥伪装素人的软文和营销口号，主动披露品牌团队身份、坦诚分享参数取舍并开放 AMA 答疑更稳妥。',
        url: searchUrl('Reddit 海外推广 防封号'),
        author: '',
        contentType: 'Post',
        voteUpCount: 0,
        commentCount: 0,
      },
      {
        id: 'fb-reddit-2',
        title: '海外社区冷启动避坑：新号养号、版规核查与非促销沟通模板',
        excerpt: '发帖前务必阅读对应板块置顶规则，杜绝“买一送一/清仓”字眼，用真实工程细节换取首批核心用户反馈。',
        url: searchUrl('Reddit 养号 避坑'),
        author: '',
        contentType: 'Post',
        voteUpCount: 0,
        commentCount: 0,
      },
    ];
  }
  return [
    {
      id: 'fb-gen-1',
      title: '跨境电商 3C 与小家电出海欧美：广告法违规词与参数本地化要点',
      excerpt: '“销冠王”“100%绝不发热”“防爆”等国内电商高频词在北美极易触发平台下架或安全恐慌，建议切换为瓦时（Wh）登机规范与英制尺寸对照。',
      url: searchUrl('跨境电商 出海 合规 文案'),
      author: '',
      contentType: 'Post',
      voteUpCount: 0,
      commentCount: 0,
    },
    {
      id: 'fb-gen-2',
      title: '从工厂卖点堆砌到海外 DTC 品牌叙事：落地页改写参考',
      excerpt: '海外消费者更看重具体生活场景（通勤差旅、桌面整洁、晨间萃取）与透明规格，砍掉感叹号轰炸能显著提升独立站信任度。',
      url: searchUrl('跨境 独立站 本土化 文案'),
      author: '',
      contentType: 'Post',
      voteUpCount: 0,
      commentCount: 0,
    },
  ];
}

interface RawZhihuItem {
  CreateTime?: string | number;
  EditTime?: string | number;
  RankingScore?: string | number;
  Headline?: string;
  Title?: string;
  ContentType?: string;
  ContentID?: string;
  ContentText?: string;
  Url?: string;
  CommentCount?: number;
  CommentInfoList?: Array<{ Content?: string }>;
  VoteUpCount?: number;
  AuthorName?: string;
  AuthorBadgeText?: string;
  AuthorityLevel?: string;
}

const PLACE_EN_MAP: Record<string, string> = {
  美国: 'the US', 北美: 'North America', 纽约: 'New York', 加州: 'California',
  洛杉矶: 'Los Angeles', 旧金山: 'San Francisco', 湾区: 'the Bay Area', 西雅图: 'Seattle',
  波士顿: 'Boston', 芝加哥: 'Chicago', 德州: 'Texas', 奥斯汀: 'Austin',
  英国: 'the UK', 伦敦: 'London', 曼彻斯特: 'Manchester', 爱丁堡: 'Edinburgh',
  欧洲: 'Europe', 欧盟: 'the EU', 德国: 'Germany', 柏林: 'Berlin',
  慕尼黑: 'Munich', 法兰克福: 'Frankfurt', 法国: 'France', 巴黎: 'Paris',
  荷兰: 'the Netherlands', 阿姆斯特丹: 'Amsterdam', 中东: 'the Middle East',
  迪拜: 'Dubai', 阿联酋: 'the UAE', 阿布扎比: 'Abu Dhabi', 沙特: 'Saudi Arabia',
  利雅得: 'Riyadh', 卡塔尔: 'Qatar', 多哈: 'Doha',
};

const HYPOTHETICAL_OR_FUTURE_RE =
  /如果|假如|假设|要是|万一|倘若|设想|倘使|以为|误以为|假装|扮演|模拟|打算去|准备去|计划去|想去|将来去|以后去|没去过|从未去过|还没去过|不在|没在|未在|并非在|没有|从未|从没|从来没|并未|并非|并不是|不是真的|假的|不实|虚构|[？?]$/;
const SENTENCE_RETRACTION_RE =
  /(?:并?不是真的|并非真实|并非事实|纯属虚构|都是假的|其实是假的|是假的|其实没去过|其实不在|其实并没有|其实没在|压根没去过|压根不在|根本没去过|根本没在|从来没去过|从未去过|开玩笑的|编造的|瞎编的|骗人的|只是举例|只是假设|仅作假设|举个例子)/;
const HEARSAY_OR_QUOTED_RE =
  /(?:朋友|同事|同学|亲戚|家人|客户|买家|用户|网友|别人|有人|读者|粉丝|群友|老板|室友|闺蜜|表姐|表哥|老外|当地人|答主|博主|评论区|听说|据说|看到有人|看别人|引用|转述)[^。！？\n]{0,18}(?:说|讲|提到|反映|反馈|表示|吐槽|告诉我|分享|写到|留言|推荐|安利|[:：]|["“「『])|["“「『][^"”」』]*(?:我在|本人在|坐标|常驻|定居)/;
const THIRD_PERSON_PREFIX_RE =
  /(?:如果|假如|假设|要是|万一|听说|据说|以为|不是|并非|他|她|朋友|同事|客户|买家|网友|别人|有人|[:：“"「『])\s*$/;
const THIRD_PERSON_RELATIVE_AFTER_PLACE_RE =
  /^[^，,；;。！？\n]{0,12}的(?:朋友|同事|同学|客户|买家|用户|亲戚|家人|表姐|表哥|闺蜜|室友|老板|老外|当地人|网友|粉丝|读者|博主|答主|人|华人|留学生)/;

const LIVED_SELF_RE = new RegExp(
  '(?:(?:^|[，,；;\\s])(?:我|本人)(?:曾经|之前|目前|现在|已经|一直)?(?:在|住在|常驻|定居在?)|^\\s*(?:坐标[:：]?|常驻|定居在?|住在|生活在|人在))\\s*'
  + '(' + Object.keys(PLACE_EN_MAP).join('|') + ')',
);

function extractLivedContext(fullText: string): ZhihuLivedContext | undefined {
  const sentences = fullText
    .split(/[。！？!?\n]+/)
    .map(s => s.trim())
    .filter(s => s.length >= 8);

  for (const sentence of sentences) {
    if (/[？?]$/.test(sentence) || SENTENCE_RETRACTION_RE.test(sentence)) continue;
    const selfMatch = sentence.match(LIVED_SELF_RE);
    if (!selfMatch) continue;
    const matchIndex = selfMatch.index ?? 0;
    const afterMatchIdx = matchIndex + selfMatch[0].length;
    const restAfterMatch = sentence.slice(afterMatchIdx);
    const clauseRelEnd = restAfterMatch.search(/[，,；;]/);
    const clauseEnd = clauseRelEnd >= 0 ? afterMatchIdx + clauseRelEnd : sentence.length;
    const prefixThroughClause = sentence.slice(0, clauseEnd);

    if (HYPOTHETICAL_OR_FUTURE_RE.test(prefixThroughClause) || HEARSAY_OR_QUOTED_RE.test(prefixThroughClause)) {
      continue;
    }
    const beforeMatch = sentence.slice(0, matchIndex);
    if (THIRD_PERSON_PREFIX_RE.test(beforeMatch)) continue;
    if (THIRD_PERSON_RELATIVE_AFTER_PLACE_RE.test(restAfterMatch)) continue;

    const place = selfMatch[1];
    const placeEn = PLACE_EN_MAP[place] ?? place;
    const context = sentence.slice(matchIndex).split(/[，,；;]/)[0];
    let actionZh = '';
    let actionEn = 'experiences';
    if (/留学|读研|读博|读书/.test(context)) {
      actionZh = '留学';
      actionEn = 'studying';
    } else if (/出差|通勤|转机|赶飞机|过安检|坐地铁/.test(context)) {
      actionZh = '通勤/差旅';
      actionEn = 'commuting/traveling';
    } else if (/工作|上班|外派/.test(context)) {
      actionZh = '工作';
      actionEn = 'working';
    }

    const start = Math.max(0, matchIndex - 12);
    const rawSlice = sentence.slice(start, start + 76).trim();
    const snippet = `${start > 0 ? '…' : ''}${rawSlice}${start + 76 < sentence.length ? '…' : ''}`.slice(0, 220);

    return {
      label: `作者自述在${place}${actionZh}`.slice(0, 80),
      labelEn: `Author notes ${actionEn} in ${placeEn}`.slice(0, 80),
      snippet,
    };
  }
  return undefined;
}

function zhihuDate(value: string | number | undefined): string | undefined {
  if (value === undefined || String(value).trim() === '') return;
  const raw = String(value).trim();
  const numeric = /^(?:\d{10}|\d{13})$/.test(raw) ? Number(raw) : undefined;
  const time = numeric === undefined ? Date.parse(raw) : raw.length === 10 ? numeric * 1000 : numeric;
  if (!Number.isFinite(time) || time < Date.UTC(2000, 0, 1) || time > Date.now() + 86400_000) return;
  return new Date(time).toISOString();
}

function normalizeItems(rawItems: RawZhihuItem[], query: string): ZhihuReference[] {
  const cleaned: Array<{ reference: ZhihuReference; priority: number; index: number }> = [];
  const timeSensitive = /认证|检测报告|VAT|税务|报税|平台规则|政策|清关|合规/i.test(query);
  const staleBefore = new Date();
  staleBefore.setUTCMonth(staleBefore.getUTCMonth() - 18);
  const seenTitles = new Set<string>();
  const seenIds = new Set<string>();

  for (const item of rawItems) {
    const title = cleanTitle(String(item.Title ?? '')).trim().slice(0, 220);
    const fullText = stripHtml(String(item.ContentText ?? '')).trim();
    const url = (sanitizeZhihuUrl(String(item.Url ?? '')) ?? '').trim();
    if (!url || url.length > 500 || !title || fullText.length < 20 || seenTitles.has(title)) continue;
    const livedContext = extractLivedContext(fullText);
    const excerpt = (fullText.length > 128 ? `${fullText.slice(0, 126).trim()}…` : fullText).trim();
    const rawType = String(item.ContentType ?? '');
    const contentType: ZhihuReference['contentType'] =
      rawType === 'Answer' ? 'Answer' : rawType === 'Article' ? 'Article' : 'Post';
    const id = String(item.ContentID || `zh-${cleaned.length}`).trim().slice(0, 80);
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    seenTitles.add(title);
    const author = (stripHtml(String(item.AuthorName ?? '')).trim() || '知乎出海答主').slice(0, 80);
    const rawBadge = stripHtml(String(item.AuthorBadgeText ?? '')).trim().slice(0, 120);
    const authorBadge = rawBadge || undefined;
    const featuredComments = [...new Set((Array.isArray(item.CommentInfoList) ? item.CommentInfoList : [])
      .slice(0, 20)
      .flatMap(comment => typeof comment?.Content === 'string'
        ? [stripHtml(comment.Content.slice(0, 2500)).replace(/\s+/g, ' ').trim().slice(0, 220).trim()]
        : [])
      .filter(Boolean))].slice(0, 3);
    const proofToken = signZhihuSource({
      id,
      title,
      url,
      author,
      authorBadge,
      excerpt,
      livedContext,
      featuredComments,
    });

    const createdAt = zhihuDate(item.CreateTime);
    const editDate = zhihuDate(item.EditTime);
    const editedAt = editDate && (!createdAt || editDate > createdAt) ? editDate : undefined;
    const currentAt = editedAt ?? createdAt;
    const ranking = item.RankingScore == null || String(item.RankingScore).trim() === '' ? NaN : Number(item.RankingScore);
    const promo = Number(/排行榜|亲测整理|榜单|实力推荐/.test(title)) * 3
      + Number(/(?:联系|微信|电话|咨询)[^。！\n]{0,12}(?:\+?86[- ]?)?1[3-9]\d{9}\b/.test(fullText)) * 4
      + Number(/服务(?:提供)?商|招商|代运营/.test(`${author} ${item.Headline ?? ''} ${rawBadge}`)) * 2;
    const marketHints = /美国/.test(query) ? /美国|纽约|加州|洛杉矶|旧金山|西雅图|波士顿|芝加哥|德州|奥斯汀/ :
      /英国/.test(query) ? /英国|伦敦|曼彻斯特|爱丁堡/ :
        /欧洲|欧盟/.test(query) ? /欧洲|欧盟|德国|柏林|法国|巴黎|荷兰/ :
          /中东|迪拜/.test(query) ? /中东|迪拜|阿联酋|沙特|卡塔尔/ : undefined;
    const livedMatch = livedContext && (!marketHints || marketHints.test(livedContext.label));
    const { signalTier, signalCategories } = classifyZhihuSignal({ title, fullText, contentType, livedContext });
    const priority = (livedMatch ? 2 : 0) + (marketHints?.test(`${title} ${excerpt}`) ? 1 : 0)
      + (Number(item.AuthorityLevel) >= 3 ? 0.5 : 0) - promo;
    cleaned.push({ priority, index: cleaned.length, reference: {
      id,
      title,
      excerpt,
      signalTier,
      signalCategories,
      relevanceText: fullText.slice(0, 1600),
      url,
      author,
      authorBadge,
      ...(livedContext ? { livedContext } : {}),
      ...(proofToken ? { proofToken } : {}),
      ...(featuredComments.length ? { featuredComments } : {}),
      contentType,
      voteUpCount: Math.max(0, Number(item.VoteUpCount ?? 0) || 0),
      commentCount: Math.max(0, Number(item.CommentCount ?? 0) || 0),
      authorityLevel: item.AuthorityLevel ? String(item.AuthorityLevel) : undefined,
      ...(createdAt ? { createdAt } : {}),
      ...(editedAt ? { editedAt } : {}),
      ...(Number.isFinite(ranking) ? { rankingScore: ranking } : {}),
      ...(timeSensitive && currentAt && Date.parse(currentAt) < staleBefore.getTime() ? { mayBeOutdated: true } : {}),
    } });
  }

  return cleaned.sort((a, b) => b.priority - a.priority
    || (timeSensitive ? (b.reference.editedAt ?? b.reference.createdAt ?? '').localeCompare(a.reference.editedAt ?? a.reference.createdAt ?? '') : 0)
    || a.index - b.index).map(item => item.reference);
}

async function queryZhihuSearch(
  secret: string,
  query: string,
  parentSignal: AbortSignal,
): Promise<{ ok: true; items: ZhihuReference[] } | { ok: false; reason: 'credentials' | 'quota' | 'upstream' }> {
  const now = Date.now();
  const cached = searchCache.get(query);
  if (cached && cached.expiresAt > now) {
    return { ok: true, items: cached.items };
  }

  if (!consumeUpstreamBudget()) {
    return { ok: false, reason: 'quota' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  const onAbort = () => controller.abort();
  parentSignal.addEventListener('abort', onAbort, { once: true });

  try {
    const url = new URL(ZHIHU_SEARCH_URL);
    url.searchParams.set('Query', query);
    url.searchParams.set('Count', '10');

    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${secret}`,
        'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
    });

    const json = (await res.json().catch(() => null)) as {
      Code?: number;
      Data?: { Items?: RawZhihuItem[] };
    } | null;

    if (!res.ok || !json || json.Code !== 0) {
      const code = json?.Code;
      if (res.status === 401 || res.status === 403 || code === 20001) return { ok: false, reason: 'credentials' };
      // 30001 and 30002 both mean the account quota ran out; 30002 is what the
      // live endpoint returns ("quota exceeded"), 30001 was the older code.
      if (res.status === 429 || code === 30001 || code === 30002) return { ok: false, reason: 'quota' };
      return { ok: false, reason: 'upstream' };
    }

    const items = normalizeItems(Array.isArray(json.Data?.Items) ? json.Data.Items : [], query);
    if (items.length) {
      if (searchCache.size > 120) {
        const firstKey = searchCache.keys().next().value;
        if (firstKey) searchCache.delete(firstKey);
      }
      searchCache.set(query, { expiresAt: now + cacheTtlMs, items });
    }
    return { ok: true, items };
  } catch {
    return { ok: false, reason: 'upstream' };
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener('abort', onAbort);
  }
}

async function queryQuestionAnswers(secret: string | undefined, questionUrl: string, signal: AbortSignal): Promise<ZhihuQuestionAnswers> {
  const unavailable = (degradedReason: ZhihuDegradedReason): ZhihuQuestionAnswers => ({
    source: 'fallback', answers: [], degradedReason,
  });
  if (!secret) return unavailable('unconfigured');
  const cached = answersCache.get(questionUrl);
  if (cached && cached.expiresAt > Date.now()) return cached.result;
  if (!consumeUpstreamBudget()) return unavailable('quota');

  const endpoint = new URL(ZHIHU_ANSWERS_URL);
  endpoint.searchParams.set('QuestionUrl', questionUrl);
  endpoint.searchParams.set('Limit', '8');
  try {
    const response = await fetch(endpoint, {
      headers: {
        Authorization: `Bearer ${secret}`,
        'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    });
    const body = await response.json().catch(() => null) as {
      Code?: number;
      Data?: { Items?: Array<{ Url?: unknown; Summary?: unknown }> };
    } | null;
    if (response.status === 429 || body?.Code === 30001 || body?.Code === 30002) return unavailable('quota');
    if ([401, 403].includes(response.status) || body?.Code === 20001) return unavailable('credentials');
    if (!response.ok || body?.Code !== 0) return unavailable('upstream');

    const answers = new Map<string, { url: string; excerpt: string }>();
    const prefix = `${questionUrl}/answer/`;
    for (const item of Array.isArray(body.Data?.Items) ? body.Data.Items : []) {
      if (typeof item?.Url !== 'string' || typeof item.Summary !== 'string') continue;
      const url = item.Url.split(/[?#]/)[0].replace(/\/$/, '');
      const excerpt = stripHtml(item.Summary).slice(0, 450);
      if (url.startsWith(prefix) && /^\d+$/.test(url.slice(prefix.length)) && excerpt) {
        answers.set(url, { url, excerpt });
        if (answers.size === 8) break;
      }
    }
    if (!answers.size) return unavailable('empty');
    const result: ZhihuQuestionAnswers = { source: 'live', answers: [...answers.values()] };
    if (answersCache.size >= 120) {
      const first = answersCache.keys().next().value;
      if (first) answersCache.delete(first);
    }
    answersCache.set(questionUrl, { expiresAt: Date.now() + cacheTtlMs, result });
    return result;
  } catch {
    return unavailable('upstream');
  }
}

export async function GET(request: Request) {
  if (!checkSameOrigin(request, 'GET')) {
    return Response.json({ error: 'origin' }, { status: 403 });
  }
  return Response.json({
    configured: Boolean(process.env.ZHIHU_ACCESS_SECRET?.trim()),
  });
}

export async function POST(request: Request) {
  if (!checkSameOrigin(request, 'POST')) {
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

  const secret = process.env.ZHIHU_ACCESS_SECRET?.trim();
  const payload = parsed.data;

  if (payload.stage === 'answers') {
    const questionUrl = zhihuQuestionUrl(payload.url);
    if (!questionUrl) return Response.json({ error: 'input' }, { status: 400 });
    return Response.json({ result: await queryQuestionAnswers(secret, questionUrl, request.signal) });
  }

  if (payload.stage === 'search') {
    const suggestedQueries = buildZhihuQueries(payload);
    const scope = productSearchScope(payload.productNameZh, payload.description);
    const market = payload.marketId ?? 'us';
    const requested = payload.query?.trim() || suggestedQueries[0];
    const activeQuery = scope && !scope.pattern.test(requested)
      ? `${scope.term} ${requested}`.slice(0, 120) : requested;
    if (secret && !suggestedQueries.includes(activeQuery)) {
      const index = suggestedQueries.indexOf(requested);
      if (index >= 0) suggestedQueries[index] = activeQuery;
      else {
        suggestedQueries.unshift(activeQuery);
        suggestedQueries.splice(3);
      }
    }

    if (!secret) {
      const fallbackPack: ZhihuInsightPack = {
        source: 'fallback',
        degradedReason: 'unconfigured',
        activeQuery,
        suggestedQueries,
        items: scope ? [] : buildFallbackReferences(activeQuery, payload.marketId),
        ...(scope ? { matchScope: 'none' as const } : {}),
      };
      return Response.json({ result: fallbackPack });
    }

    let searchRes = await queryZhihuSearch(secret, activeQuery, request.signal);
    let resolvedQuery = activeQuery;
    let items = searchRes.ok ? relevantZhihuItems(searchRes.items, scope, market) : [];
    if (searchRes.ok && scope && !items.some(item => item.marketMatch === 'target') && activeQuery !== scope.term) {
      const originalItems = searchRes.items;
      const backup = await queryZhihuSearch(secret, scope.term, request.signal);
      if (backup.ok) {
        const candidates = [...originalItems, ...backup.items.filter(item => !originalItems.some(first => first.id === item.id))];
        items = relevantZhihuItems(candidates, scope, market);
        if (items.some(item => !originalItems.some(first => first.id === item.id))) resolvedQuery = scope.term;
      } else if (!items.length) {
        searchRes = backup;
      }
    }
    items = items.map(item => {
      const { relevanceText, ...reference } = item;
      void relevanceText;
      return reference;
    });

    if (!searchRes.ok || items.length === 0) {
      const degradedReason: ZhihuDegradedReason = !searchRes.ok ? searchRes.reason : 'empty';
      const fallbackPack: ZhihuInsightPack = {
        source: 'fallback',
        degradedReason,
        activeQuery: resolvedQuery,
        suggestedQueries,
        items: scope ? [] : buildFallbackReferences(activeQuery, payload.marketId),
        ...(scope ? { matchScope: 'none' as const } : {}),
      };
      return Response.json({ result: fallbackPack });
    }

    const livePack: ZhihuInsightPack = {
      source: 'live',
      activeQuery: resolvedQuery,
      suggestedQueries,
      items,
      ...(scope ? { matchScope: items[0].marketMatch ?? 'none' } : {}),
    };
    return Response.json({ result: livePack });
  }

  // payload.stage === 'zhida' (Do NOT auto-retry POST per Zhihu Open Platform spec)
  const cacheKey = createHash('sha256')
    .update(
      JSON.stringify({
        locale: payload.locale,
        marketName: payload.marketName,
        productName: payload.productName,
        channels: [...payload.channels].sort(),
        risksSummary: payload.risksSummary,
      }),
    )
    .digest('hex');
  const cachedZhida = zhidaCache.get(cacheKey);
  if (cachedZhida && cachedZhida.expiresAt > Date.now()) {
    return Response.json({ result: { summary: cachedZhida.summary, source: 'live' as const } });
  }

  const fallbackSummary =
    payload.locale === 'zh'
      ? '1. 剥离绝对化排行与虚构认证，改用可核验规格与目标市场本地单位。\n2. 按渠道调性分层沟通：社媒讲真实场景痛点，社区帖主动亮明品牌身份。\n3. 先用小预算或客群模拟验证信任顾虑，再放大独立站与广告投放。'
      : [localize(payload.locale, 'Use verified product facts.'), localize(payload.locale, 'Adapt the message to the channel.'), localize(payload.locale, 'Review buyer concerns before publishing.')].map((line, index) => `${index + 1}. ${line}`).join('\n');

  if (!secret) {
    return Response.json({
      result: { summary: fallbackSummary, source: 'fallback' as const, degradedReason: 'unconfigured' as const },
    });
  }

  if (!consumeUpstreamBudget()) {
    return Response.json({
      result: { summary: fallbackSummary, source: 'fallback' as const, degradedReason: 'quota' as const },
    });
  }

  const prompt = (
    payload.locale === 'zh'
      ? `你是跨境出海营销顾问。针对【产品：${payload.productName}｜目标市场：${payload.marketName}｜渠道：${payload.channels.join(' / ')}｜待规避风险：${payload.risksSummary}】，请结合知乎跨境从业者实战经验，给出 3 条精炼、可直接执行的出海避坑建议（每条不超过 42 字，直接以 1. 2. 3. 分行输出，不写寒暄或免责声明）。`
      : `You are a cross-border DTC advisor. For [Product: ${payload.productName} | Market: ${payload.marketName} | Channels: ${payload.channels.join(', ')} | Detected Risks: ${payload.risksSummary}], synthesize 3 concise, actionable localization takeaways grounded in real cross-border seller experience (numbered 1. 2. 3. on separate lines, <= 22 words each, no intro/outro).`) + ` Respond in ${languages[payload.locale].name}.`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);
  const onAbort = () => controller.abort();
  request.signal.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(ZHIHU_ZHIDA_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secret}`,
        'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'zhida-fast-1p5',
        stream: false,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: controller.signal,
    });

    const json = (await res.json().catch(() => null)) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { code?: string };
    } | null;

    const summary = json?.choices?.[0]?.message?.content?.trim();
    if (!res.ok || !summary) {
      const degradedReason = res.status === 429 ? 'quota' : res.status === 401 || res.status === 403 ? 'credentials' : 'upstream';
      return Response.json({
        result: { summary: fallbackSummary, source: 'fallback' as const, degradedReason },
      });
    }

    if (zhidaCache.size > 80) {
      const firstKey = zhidaCache.keys().next().value;
      if (firstKey) zhidaCache.delete(firstKey);
    }
    zhidaCache.set(cacheKey, { expiresAt: Date.now() + cacheTtlMs, summary });
    return Response.json({ result: { summary, source: 'live' as const } });
  } catch {
    return Response.json({
      result: { summary: fallbackSummary, source: 'fallback' as const, degradedReason: 'upstream' as const },
    });
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener('abort', onAbort);
  }
}
