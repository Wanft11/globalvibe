/**
 * Category x compliance-dimension query matrix for Zhihu search.
 *
 * Before this module the compliance slot of `buildZhihuQueries` was a single
 * hard-coded string per hard-coded category, so any product outside power
 * banks / 3C chargers / skincare / kitchen appliances fell back to the generic
 * `跨境电商 {市场} 本土化 合规`, which returns almost no actionable seller
 * content. The matrix below pairs an extracted product noun with the
 * compliance dimensions that actually matter for that category, so apparel,
 * furniture, pet, baby, tools and outdoor products get usable queries too.
 *
 * Queries stay in Chinese on purpose: the upstream corpus is Zhihu.
 */

/** Compliance dimensions that generalise across every category. */
export type ComplianceDimension =
  | 'certification'
  | 'labeling'
  | 'platform'
  | 'tax'
  | 'logistics'
  | 'adLaw';

export interface CategoryProfile {
  id: string;
  /** Chinese category label used inside generated queries. */
  label: string;
  /** Matches product name + description + risk quotes. */
  pattern: RegExp;
  /** Noun used when extraction from the product name fails. */
  fallbackNoun: string;
  /** Highest-value dimensions first; only the first few are ever used. */
  dimensions: ComplianceDimension[];
}

/**
 * Ordered: the first matching profile wins, so narrow patterns come before
 * broad ones (e.g. power bank before generic 3C).
 */
const CATEGORY_PROFILES: CategoryProfile[] = [
  {
    id: 'power-bank',
    label: '充电宝',
    pattern: /充电宝|移动电源|毫安时|毫安|power\s*bank|\d\s*(?:mAh|Wh)\b/i,
    fallbackNoun: '充电宝',
    dimensions: ['certification', 'logistics', 'platform'],
  },
  {
    id: 'consumer-electronics',
    label: '3C数码',
    pattern: /氮化镓|充电器|快充站|桌面充|拓展坞|耳机|音箱|键盘|鼠标|GaN|charger/i,
    fallbackNoun: '充电器',
    dimensions: ['certification', 'platform', 'adLaw'],
  },
  {
    id: 'beauty',
    label: '美妆个护',
    pattern: /美白|淡斑|美容仪|护肤|精华|面霜|胶原|红光|skincare|beauty device/i,
    fallbackNoun: '护肤品',
    dimensions: ['adLaw', 'certification', 'platform'],
  },
  {
    id: 'home-appliance',
    label: '小家电',
    pattern: /咖啡|意式|萃取|研磨|奶泡|小家电|厨房|破壁|养生壶|空气炸/i,
    fallbackNoun: '小家电',
    dimensions: ['certification', 'platform', 'logistics'],
  },
  {
    id: 'baby',
    label: '母婴用品',
    pattern: /婴儿|婴童|幼儿|推车|safety\s*seat|安全座椅|奶瓶|辅食|纸尿裤|儿童/i,
    fallbackNoun: '母婴用品',
    // CPC / CPSIA is the dominant failure mode for this category.
    dimensions: ['certification', 'platform', 'adLaw'],
  },
  {
    id: 'pet',
    label: '宠物用品',
    pattern: /宠物|猫咪|猫砂|狗狗|犬|喂食器|饮水机|宠物窝|牵引绳/i,
    fallbackNoun: '宠物用品',
    dimensions: ['certification', 'platform', 'adLaw'],
  },
  {
    id: 'tools',
    label: '五金工具',
    pattern: /电钻|电动工具|角磨|扳手|螺丝刀|五金|工具箱|割草|链锯|无刷/i,
    fallbackNoun: '电动工具',
    dimensions: ['certification', 'logistics', 'platform'],
  },
  {
    id: 'furniture',
    label: '家居家具',
    pattern: /家具|办公桌|升降桌|沙发|床垫|衣柜|书架|餐桌|椅|收纳柜/i,
    fallbackNoun: '家具',
    // Oversize freight and formaldehyde/CARB rules dominate here.
    dimensions: ['logistics', 'certification', 'platform'],
  },
  {
    id: 'apparel',
    label: '服装服饰',
    pattern: /服装|针织|开衫|卫衣|连衣裙|T恤|外套|羽绒|牛仔|面料|羊毛|内衣|鞋/i,
    fallbackNoun: '服装',
    // Fiber-content labeling is the classic apparel rejection reason.
    dimensions: ['labeling', 'logistics', 'platform'],
  },
  {
    id: 'outdoor',
    label: '户外装备',
    pattern: /户外|露营|帐篷|登山|钓鱼|骑行|滑雪|背包|睡袋|折叠椅/i,
    fallbackNoun: '户外装备',
    dimensions: ['certification', 'logistics', 'platform'],
  },
];

const GENERIC_PROFILE: CategoryProfile = {
  id: 'generic',
  label: '跨境商品',
  pattern: /.^/,
  fallbackNoun: '商品',
  dimensions: ['certification', 'platform', 'logistics'],
};

/**
 * Product-noun suffixes used to cut a clean noun out of a long product name.
 * Longest first so `移动电源` wins over `电源`.
 */
const NOUN_SUFFIXES = [
  '安全座椅', '智能门锁', '空气炸锅', '扫地机器人', '投影仪',
  '移动电源', '充电宝', '充电器', '拓展坞', '美容仪', '咖啡机', '破壁机',
  '养生壶', '吹风机', '吸尘器', '加湿器', '净化器', '饮水机', '喂食器',
  '婴儿车', '推车', '奶瓶', '纸尿裤', '电钻', '角磨机', '工具箱',
  '办公桌', '升降桌', '床垫', '沙发', '衣柜', '书架', '餐桌', '收纳柜',
  '开衫', '卫衣', '连衣裙', '羽绒服', '牛仔裤', '面霜', '精华', '耳机',
  '音箱', '键盘', '鼠标', '帐篷', '睡袋', '背包', '手表', '支架', '躺椅', '边几',
  '露营灯', '香薰', '香氛', '礼盒',
];

/**
 * Longest first, so a longer suffix is considered before its own substrings
 * (`移动电源` before `电源`). Ties are broken by position in the source string,
 * not by list order.
 */
const NOUN_SUFFIXES_BY_LENGTH = [...NOUN_SUFFIXES].sort((a, b) => b.length - a.length);

/** Strips model numbers, latin text and punctuation from a product name. */
function cleanProductName(productNameZh: string): string {
  return productNameZh
    .replace(/[0-9A-Za-z.%+\-_/()（）【】[\]·,，。！!？?：:\s]+/g, ' ')
    .trim();
}

/**
 * Extracts a readable product noun.
 *
 * The previous implementation did `last.slice(-4)` on any token longer than
 * six characters, which cut words mid-morpheme: `实木升降办公桌` became
 * `降办公桌` and `智能猫咪饮水机` became `咪饮水机`. Those broken nouns then
 * went straight into the Zhihu query. Here a known-suffix match is tried
 * first, so the result is always a real word.
 */
export function extractProductNoun(productNameZh = '', description = ''): string {
  for (const source of [cleanProductName(productNameZh), description]) {
    if (!source) continue;
    // Longest match wins; on a tie the rightmost match wins, because in a
    // Chinese noun phrase the head noun sits at the tail (`实木升降办公桌`
    // -> `办公桌`, not the modifier `升降桌`). Deciding by list order would
    // make the result depend on how the array happens to be written.
    let best: { suffix: string; end: number } | null = null;
    for (const suffix of NOUN_SUFFIXES_BY_LENGTH) {
      const end = source.lastIndexOf(suffix) + suffix.length;
      if (end < suffix.length) continue;
      if (!best || suffix.length > best.suffix.length || (suffix.length === best.suffix.length && end > best.end)) {
        best = { suffix, end };
      }
    }
    if (best) return best.suffix;
  }

  const tokens = cleanProductName(productNameZh)
    .split(/\s+/)
    .filter(token => token.length >= 2);
  if (!tokens.length) return '';

  const last = tokens[tokens.length - 1];
  // No known suffix matched. Keep the whole token rather than slicing it into
  // a meaningless fragment; an over-long token is still a valid search term.
  return last.length > 8 ? last.slice(-6) : last;
}

/** Resolves the first matching category profile, or the generic one. */
export function resolveCategoryProfile(corpus: string): CategoryProfile {
  return CATEGORY_PROFILES.find(profile => profile.pattern.test(corpus)) ?? GENERIC_PROFILE;
}

type DimensionTemplate = (noun: string, label: string, marketLabel: string) => string;

const DIMENSION_TEMPLATES: Record<ComplianceDimension, DimensionTemplate> = {
  certification: (noun, _label, marketLabel) => `${noun} 出海 ${marketLabel} 认证 合规`,
  labeling: (noun, _label, marketLabel) => `${noun} 出口 ${marketLabel} 成分标签 合规`,
  platform: (_noun, label, marketLabel) => `${label} 亚马逊 ${marketLabel} 违规 下架 申诉`,
  tax: (_noun, _label, marketLabel) => `跨境电商 ${marketLabel} VAT 税务 结汇 合规`,
  logistics: noun => `${noun} 海外仓 头程 清关 费用`,
  adLaw: (noun, _label, marketLabel) => `${noun} ${marketLabel} 广告法 违规词 宣称`,
};

/**
 * Risk-text signals that promote a dimension ahead of the category default.
 * The diagnose stage emits marketing/cultural dimensions only, so the risk
 * *quotes* are a better signal than the dimension names.
 */
const RISK_SIGNALS: Array<{ dimension: ComplianceDimension; pattern: RegExp }> = [
  { dimension: 'certification', pattern: /认证|certif|\bUL\b|\bFCC\b|\bCE\b|\bFDA\b|\bCPC\b|\bPSE\b|检测报告/i },
  { dimension: 'adLaw', pattern: /绝对化|最|第一|销冠|无效宣称|营销宣称|功效|疗效|whitening|claim/i },
  { dimension: 'labeling', pattern: /标签|成分|材质|面料|标识|label/i },
  { dimension: 'logistics', pattern: /空运|海运|清关|物流|仓|运费|电池运输|MSDS/i },
  { dimension: 'tax', pattern: /税|VAT|结汇|报关|发票/i },
  { dimension: 'platform', pattern: /封号|下架|申诉|违规|账号|listing/i },
];

export interface DimensionQueryInput {
  corpus: string;
  marketLabel: string;
  productNameZh?: string;
  description?: string;
  /** Risk quotes from the diagnose stage, used to re-prioritise dimensions. */
  riskText?: string;
  /** How many queries to return. */
  limit?: number;
}

/**
 * Builds compliance/operational queries for any category.
 *
 * Dimension order: signals detected in the risk quotes first (highest value,
 * because the product actually tripped them), then the category defaults.
 */
export function buildDimensionQueries(input: DimensionQueryInput): string[] {
  const { corpus, marketLabel, riskText = '', limit = 2 } = input;
  const profile = resolveCategoryProfile(corpus);
  const noun = extractProductNoun(input.productNameZh, input.description) || profile.fallbackNoun;

  const signalled = RISK_SIGNALS.filter(signal => signal.pattern.test(riskText)).map(s => s.dimension);
  const ordered: ComplianceDimension[] = [];
  for (const dimension of [...signalled, ...profile.dimensions]) {
    if (!ordered.includes(dimension)) ordered.push(dimension);
  }

  const queries: string[] = [];
  for (const dimension of ordered) {
    const query = DIMENSION_TEMPLATES[dimension](noun, profile.label, marketLabel).trim();
    if (query && !queries.includes(query)) queries.push(query);
    if (queries.length >= limit) break;
  }
  return queries;
}
