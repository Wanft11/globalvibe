/**
 * Compliance & certification checklist — data model and extraction logic.
 *
 * Step 1: `ComplianceChecklistItem` is the single structured record used by the UI,
 *         the Markdown export and the CSV export.
 * Step 2: `generateComplianceChecklist()` turns unstructured Zhihu search hits or
 *         discussion snippets into those records, keeping every requirement bound
 *         to the snippet it was derived from (no unsourced requirement is emitted).
 *
 * Design rules:
 * - Deterministic: same inputs always produce the same ids, order and content.
 * - Evidence-bound: a requirement is only emitted when a rule pattern actually
 *   matches snippet text, and the matching snippet becomes its source attribution.
 * - Non-authoritative: the output is a working checklist derived from community
 *   discussion, not legal advice. Action items tell the operator what to verify
 *   with an accredited lab, a notified body or the regulator.
 */

/** Markets the checklist can be scoped to. `Global` applies to every destination. */
export type ComplianceMarket = 'US' | 'EU' | 'UK' | 'Middle East' | 'Global';

/** Business impact if the requirement is ignored, worst case first. */
export type ComplianceRiskLevel =
  | 'High (Banned/Customs Seizure)'
  | 'Medium (Listing Removal)'
  | 'Low (Warning)';

/** One actionable compliance requirement with its source attribution. */
export type ComplianceStage = 'sampling' | 'listing' | 'fulfillment' | 'publishing';
export const complianceStages = ['sampling', 'listing', 'fulfillment', 'publishing'] as const;

export function checklistStage(requirement: string): ComplianceStage {
  if (/UN38\.3|carry-on/i.test(requirement)) return 'fulfillment';
  if (/advertising|GDPR|vulnerability reporting/i.test(requirement)) return 'publishing';
  if (/responsible person|registration|listing|SCPN|CPNP|document pack|labeling|warning/i.test(requirement)) return 'listing';
  return 'sampling';
}

export interface ComplianceChecklistItem {
  /** Stable slug, unique per (market, requirement): e.g. `us-ul2056-certification`. */
  id: string;
  market: ComplianceMarket;
  /** Product domain the requirement belongs to, e.g. `Electrical / Battery`. */
  category: string;
  /** Short requirement label, e.g. `UL2056 Certification`. */
  requirementName: string;
  riskLevel: ComplianceRiskLevel;
  /** Imperative next step for the operator, e.g. `Obtain an ISO/IEC 17025 ... report`. */
  actionItem: string;
  trigger?: string;
  /** Title of the Zhihu discussion the requirement was extracted from. */
  zhihuSourceTitle: string;
  /** Canonical https Zhihu URL of that discussion. */
  zhihuSourceUrl: string;
}

/** Raw, unstructured input: one Zhihu search hit, answer or article excerpt. */
export interface ZhihuComplianceSnippet {
  title: string;
  url: string;
  content: string;
}

/** Options for tuning extraction without editing the rule registry. */
export interface GenerateChecklistOptions {
  /**
   * Hosts accepted as a source. Defaults to Zhihu. A snippet whose URL is not
   * https, carries credentials or lives off-allowlist is dropped, because an
   * unverifiable source cannot back a compliance claim.
   */
  allowedHosts?: string[];
  /** Emit `Global` rules in addition to the resolved market's rules. Default true. */
  includeGlobalRules?: boolean;
  /** Hard cap on emitted items, applied after risk-ordered sorting. */
  maxItems?: number;
}

/* ------------------------------------------------------------------ *
 * Normalization: free-text market and category -> canonical values
 * ------------------------------------------------------------------ */

const MARKET_PATTERNS: Array<{ market: ComplianceMarket; re: RegExp }> = [
  { market: 'Middle East', re: /middle\s*east|\bmena\b|\bgcc\b|gulf|saudi|\buae\b|dubai|qatar|kuwait|oman|bahrain|中东|海湾|沙特|阿联酋|迪拜|卡塔尔/i },
  { market: 'UK', re: /united\s*kingdom|\buk\b|\bgb\b|britain|british|england|英国|英区/i },
  { market: 'EU', re: /european\s*union|\beu\b|\beea\b|europe|germany|france|spain|italy|netherlands|poland|欧盟|欧洲|欧区|德国|法国|西班牙|意大利/i },
  { market: 'US', re: /united\s*states|\bu\.?s\.?a?\b|america|北美|美国|美区/i },
];

/** Map a free-text market label onto a canonical market; unknown -> `Global`. */
export function resolveComplianceMarket(market: string): ComplianceMarket {
  const value = (market || '').trim();
  if (!value) return 'Global';
  return MARKET_PATTERNS.find(entry => entry.re.test(value))?.market ?? 'Global';
}

const CATEGORY_PATTERNS: Array<{ category: string; re: RegExp }> = [
  { category: 'Electrical / Battery', re: /battery|batteries|lithium|power\s*bank|charger|adapter|\bpd\b|电池|锂电|充电宝|移动电源|充电器|电源/i },
  { category: 'Radio / Wireless Electronics', re: /wireless|bluetooth|\bwi-?fi\b|radio|\brf\b|2\.4\s*ghz|无线|蓝牙|射频/i },
  { category: 'Cosmetics / Ingredients', re: /cosmetic|skincare|serum|cream|sunscreen|fragrance|化妆品|护肤|精华|面霜|防晒|香水/i },
  { category: 'Beauty Device / Electrical Medical', re: /beauty\s*device|\brf\b\s*device|led\s*mask|laser|ipl|美容仪|射频仪|脱毛仪|光疗/i },
  { category: 'Small Kitchen Appliance', re: /coffee|kettle|blender|kitchen|appliance|咖啡机|厨电|小家电|电热/i },
  { category: 'Textile / Apparel', re: /apparel|textile|garment|clothing|fabric|服装|纺织|面料/i },
  { category: 'Food Contact / Supplement', re: /food\s*contact|supplement|ingestible|食品接触|保健品|膳食补充/i },
];

/** Map a free-text product category onto a canonical category label. */
export function resolveComplianceCategory(productCategory: string): string {
  const value = (productCategory || '').trim();
  if (!value) return 'General Consumer Goods';
  return CATEGORY_PATTERNS.find(entry => entry.re.test(value))?.category ?? value;
}

/* ------------------------------------------------------------------ *
 * Rule registry: the extraction knowledge base
 * ------------------------------------------------------------------ */

interface ComplianceRule {
  /** Requirement label used in the checklist and in the generated id. */
  requirementName: string;
  category: string;
  /** Markets this rule applies to. `Global` means every destination market. */
  markets: ComplianceMarket[];
  riskLevel: ComplianceRiskLevel;
  actionItem: string;
  /** Evidence pattern tested against `title + content` of a snippet. */
  evidence: RegExp;
  /**
   * Optional product gate. When present the rule only fires if the resolved or
   * raw product category matches, so a cosmetics brief never collects UL2056.
   */
  categoryGate?: RegExp;
}

const BATTERY_GATE = /battery|batteries|lithium|power\s*bank|charger|adapter|appliance|device|电池|锂电|充电宝|移动电源|充电器|家电|仪/i;
const COSMETICS_GATE = /cosmetic|skincare|serum|cream|sunscreen|fragrance|soap|化妆品|护肤|精华|面霜|防晒|香水|洗护/i;
const ELECTRONICS_GATE = /electronic|wireless|bluetooth|wi-?fi|radio|device|appliance|charger|battery|电子|无线|蓝牙|射频|家电|充电|电池|仪/i;

/**
 * Keyword → requirement knowledge base. Extend this array to teach the
 * extractor a new certification; nothing else needs to change.
 */
export const COMPLIANCE_RULES: readonly ComplianceRule[] = [
  {
    requirementName: 'UL2056 Certification',
    category: 'Electrical / Battery',
    markets: ['US'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Obtain an ISO/IEC 17025 accredited UL2056 test report for the finished power bank before shipping, and keep the report ID on the listing record.',
    evidence: /\bul\s*-?\s*2056\b/i,
    categoryGate: BATTERY_GATE,
  },
  {
    requirementName: 'UN38.3 Transport Test Report',
    category: 'Electrical / Battery',
    markets: ['Global'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Secure the UN38.3 test summary plus an MSDS from the cell supplier and attach both to every air/sea booking; freight forwarders reject lithium cargo without them.',
    evidence: /\bun\s*-?\s*38\.?3\b|空运鉴定|运输鉴定|锂电池运输/i,
    categoryGate: BATTERY_GATE,
  },
  {
    requirementName: 'Watt-Hour Rating & Carry-On Labeling',
    category: 'Electrical / Battery',
    markets: ['Global'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Print the true Wh rating on the product and retail box, and verify the marketing copy against the 100Wh carry-on threshold; overstated capacity triggers airline and customs seizure.',
    evidence: /\b\d{2,3}(?:\.\d)?\s*wh\b|100\s*wh|carry[-\s]*on|\btsa\b|登机|随身携带/i,
    categoryGate: BATTERY_GATE,
  },
  {
    requirementName: 'FCC ID Lab Testing (Part 15)',
    category: 'Radio / Wireless Electronics',
    markets: ['US'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Run FCC Part 15 emissions testing at an accredited lab, register the FCC ID / Grantee Code, and apply the compliance statement to the label and manual.',
    evidence: /\bfcc\s*(id|part\s*15|认证|测试)?\b/i,
    categoryGate: ELECTRONICS_GATE,
  },
  {
    requirementName: 'DOE Energy Efficiency (Level VI)',
    category: 'Electrical / Battery',
    markets: ['US'],
    riskLevel: 'Medium (Listing Removal)',
    actionItem: 'Confirm the external power supply meets DOE Level VI efficiency and register the model in the DOE CCMS database before listing.',
    evidence: /\bdoe\b|level\s*(vi|6)\b|能效(?:等级|标准)?|efficiency\s*level/i,
    categoryGate: ELECTRONICS_GATE,
  },
  {
    requirementName: 'California Prop 65 Warning',
    category: 'General Consumer Goods',
    markets: ['US'],
    riskLevel: 'Medium (Listing Removal)',
    actionItem: 'Screen the BOM against the Prop 65 substance list and place the compliant short-form warning on the packaging and the California listing page.',
    evidence: /prop(?:osition)?\s*-?\s*65|加州\s*65/i,
  },
  {
    requirementName: 'FDA MoCRA Facility & Product Listing',
    category: 'Cosmetics / Ingredients',
    markets: ['US'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Register the manufacturing facility and list every product in FDA Cosmetics Direct under MoCRA, and name a US agent with a safety substantiation file on hand.',
    evidence: /\bmocra\b|化妆品监管现代化|\bfda\b[^。.]{0,24}(cosmetic|化妆品|备案|registration)/i,
    categoryGate: COSMETICS_GATE,
  },
  {
    requirementName: 'FDA 510(k) / Class II Device Clearance',
    category: 'Beauty Device / Electrical Medical',
    markets: ['US'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Classify the device with FDA; if any claim is therapeutic, file 510(k) clearance and establishment registration, or restrict all copy to cosmetic-only claims.',
    evidence: /510\s*\(?k\)?|class\s*(ii|2)\s*device|医疗器械|二类器械/i,
  },
  {
    requirementName: 'CE Marking & EU Declaration of Conformity',
    category: 'General Consumer Goods',
    markets: ['EU'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Compile the technical file, issue the EU Declaration of Conformity under every applicable directive (LVD / EMC / RED), and affix CE marking before customs clearance.',
    evidence: /\bce\s*(mark(?:ing)?|认证|标志)\b|declaration\s*of\s*conformity|\bdoc\b|\bred\b\s*direct|\bemc\b|\blvd\b/i,
  },
  {
    requirementName: 'EU GPSR Responsible Person',
    category: 'General Consumer Goods',
    markets: ['EU'],
    riskLevel: 'Medium (Listing Removal)',
    actionItem: 'Appoint an EU-based Responsible Person, print their name and address on the product or packaging, and upload the details to each marketplace compliance portal.',
    evidence: /\bgpsr\b|responsible\s*person|欧代|授权代表|产品安全法规/i,
  },
  {
    requirementName: 'EU EPR Registration (WEEE / Battery / Packaging)',
    category: 'General Consumer Goods',
    markets: ['EU'],
    riskLevel: 'Medium (Listing Removal)',
    actionItem: 'Register WEEE, battery and packaging EPR numbers per destination country, then file each number in the marketplace seller account before the listing goes live.',
    evidence: /\bweee\b|\bepr\b|battery\s*regulation|packaging\s*(law|regulation)|包装法|电池法|回收注册/i,
  },
  {
    requirementName: 'EU RoHS & REACH Substance Compliance',
    category: 'General Consumer Goods',
    markets: ['EU'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Hold an accredited RoHS test report and screen the BOM against the REACH SVHC candidate list; file a SCIP notification where an SVHC exceeds 0.1%.',
    evidence: /\brohs\b|\breach\b|\bsvhc\b|\bscip\b|有害物质限制/i,
  },
  {
    requirementName: 'EU Cyber Resilience Act (CRA) Vulnerability Reporting',
    category: 'Radio / Wireless Electronics',
    markets: ['EU'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Establish a 24h/72h/14d vulnerability & OTA incident reporting workflow and track software BOM/update support periods for connected devices sold in the EU.',
    evidence: /\bcra\b|cyber\s*resilience\s*act|网络弹性法案|漏洞[^\n。]{0,16}(?:24|72)\s*小时/i,
    categoryGate: ELECTRONICS_GATE,
  },
  {
    requirementName: 'EU GDPR Camera & Cloud Data Notice',
    category: 'Radio / Wireless Electronics',
    markets: ['EU'],
    riskLevel: 'Medium (Listing Removal)',
    actionItem: 'Publish clear GDPR privacy notices, retention limits, and user opt-outs for any onboard camera, video streaming, or cloud-synced mapping data.',
    evidence: /\bgdpr\b|通用数据保护|隐私合规|摄像头[^\n。]{0,12}隐私|云端数据/i,
    categoryGate: ELECTRONICS_GATE,
  },
  {
    requirementName: 'EU CPNP Cosmetic Notification',
    category: 'Cosmetics / Ingredients',
    markets: ['EU'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Have the EU Responsible Person notify the product on CPNP and assemble the PIF with a qualified safety assessor CPSR before the first shipment.',
    evidence: /\bcpnp\b|\bpif\b|\bcpsr\b|安全评估报告|化妆品通报/i,
    categoryGate: COSMETICS_GATE,
  },
  {
    requirementName: 'UKCA Marking & UK Responsible Person',
    category: 'General Consumer Goods',
    markets: ['UK'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Apply UKCA marking against UK designated standards and appoint a UK-based Responsible Person or importer named on the packaging.',
    evidence: /\bukca\b|英国\s*(认证|标志)|uk\s*designated\s*standard/i,
  },
  {
    requirementName: 'UK SCPN Cosmetic Notification',
    category: 'Cosmetics / Ingredients',
    markets: ['UK'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Submit the UK SCPN notification through the UK Responsible Person and keep a UK-format PIF, separate from the EU CPNP file.',
    evidence: /\bscpn\b|英国化妆品通报|uk\s*cosmetic\s*notification/i,
    categoryGate: COSMETICS_GATE,
  },
  {
    requirementName: 'Restricted Ingredient Screening',
    category: 'Cosmetics / Ingredients',
    markets: ['Global'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Audit the full INCI list against each destination market’s banned and restricted annexes, and reformulate or drop the SKU where a substance is prohibited.',
    evidence: /hydroquinone|对苯二酚|\bmercury\b|汞|禁用成分|restricted\s*ingredient|banned\s*ingredient|违禁成分/i,
    categoryGate: COSMETICS_GATE,
  },
  {
    requirementName: 'GCC Conformity (G-Mark / SASO / SFDA)',
    category: 'General Consumer Goods',
    markets: ['Middle East'],
    riskLevel: 'High (Banned/Customs Seizure)',
    actionItem: 'Obtain the GCC Conformity Certificate (G-Mark) with a SASO SABER product/shipment certificate, or an SFDA/MoIAT registration where the category requires it.',
    evidence: /\bg[-\s]?mark\b|\bsaso\b|\bsaber\b|\bsfda\b|\bmoiat\b|\bgcc\b\s*(conformity|certificate)?|海湾认证/i,
  },
  {
    requirementName: 'Arabic Labeling & Halal Material Evidence',
    category: 'General Consumer Goods',
    markets: ['Middle East'],
    riskLevel: 'Medium (Listing Removal)',
    actionItem: 'Add compliant Arabic labeling (ingredients, origin, importer) and document material origin; obtain halal certification where ingredients or components are animal-derived.',
    evidence: /\bhalal\b|清真|arabic\s*label|阿拉伯语标签|porcine|猪源|gelatin|明胶|\balcohol\b|酒精/i,
  },
  {
    requirementName: 'Marketplace Compliance Document Pack',
    category: 'General Consumer Goods',
    markets: ['Global'],
    riskLevel: 'Medium (Listing Removal)',
    actionItem: 'Pre-upload the test reports, certificates and safety datasheet to the marketplace compliance dashboard; dangerous-goods and certification gaps cause automated listing suppression.',
    evidence: /amazon[^。.]{0,20}(合规|审核|电池|battery|compliance)|listing\s*(removed|suppress|takedown)|下架|审核不通过|dangerous\s*goods/i,
  },
  {
    requirementName: 'Advertising Claim Substantiation',
    category: 'General Consumer Goods',
    markets: ['Global'],
    riskLevel: 'Low (Warning)',
    actionItem: 'Back every performance, efficacy or “fastest/best” claim with dated test evidence, and remove absolute medical or superlative wording from overseas copy.',
    evidence: /\bftc\b|\basa\b\s*(ruling|uk)?|misleading|虚假宣传|功效宣称|夸大宣传|claim\s*substantiation/i,
  },
];

/* ------------------------------------------------------------------ *
 * Extraction helpers
 * ------------------------------------------------------------------ */

const DEFAULT_ALLOWED_HOSTS = ['zhihu.com', 'zhuanlan.zhihu.com'];

/** Severity order used for sorting and for keeping the worst-case duplicate. */
const RISK_WEIGHT: Record<ComplianceRiskLevel, number> = {
  'High (Banned/Customs Seizure)': 0,
  'Medium (Listing Removal)': 1,
  'Low (Warning)': 2,
};

/** Negation window: `无需 FCC`, `not required`, `不用做 CE` must not create a requirement. */
const NEGATION_RE = /(?:不需要|无需|不用|不必|没有强制|非强制|\b(?:no|not|without|exempt(?:ed)?\s*from|doesn't\s*need|do(?:es)?\s*not\s*(?:need|require))\b)[^。.;；]{0,16}$/i;

/** Accept only verifiable https source URLs on the allowed hosts. */
function normalizeSourceUrl(rawUrl: string, allowedHosts: string[]): string | undefined {
  try {
    const url = new URL((rawUrl || '').trim());
    if (url.protocol !== 'https:' || url.username || url.password) return undefined;
    const host = url.hostname.toLowerCase();
    const allowed = allowedHosts.some(entry => host === entry || host.endsWith(`.${entry}`));
    if (!allowed) return undefined;
    url.hash = '';
    return url.toString();
  } catch {
    return undefined;
  }
}

/** `UL2056 Certification` + `US` -> `us-ul2056-certification`. */
function buildItemId(market: ComplianceMarket, requirementName: string): string {
  const slug = `${market}-${requirementName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'compliance-item';
}

/** True when the rule's evidence appears in the text and is not negated. */
function hasEvidence(text: string, evidence: RegExp): boolean {
  // Clone with the global flag so matchAll can inspect each hit's position.
  const scanner = new RegExp(evidence.source, evidence.flags.includes('g') ? evidence.flags : `${evidence.flags}g`);
  for (const match of text.matchAll(scanner)) {
    const index = match.index ?? 0;
    const before = text.slice(Math.max(0, index - 24), index);
    if (!NEGATION_RE.test(before)) return true;
  }
  return false;
}

/** A rule is in scope when its market and product gates both match the brief. */
function isRuleInScope(
  rule: ComplianceRule,
  market: ComplianceMarket,
  categoryHaystack: string,
  includeGlobalRules: boolean,
): boolean {
  const marketMatch =
    rule.markets.includes(market) ||
    (includeGlobalRules && rule.markets.includes('Global')) ||
    market === 'Global';
  if (!marketMatch) return false;
  return !rule.categoryGate || rule.categoryGate.test(categoryHaystack);
}

/* ------------------------------------------------------------------ *
 * Step 2: public extraction entry point
 * ------------------------------------------------------------------ */

/**
 * Parse unstructured Zhihu snippets into a deduplicated, risk-ordered checklist.
 *
 * @param productCategory Free text from the brief, e.g. `便携快充充电宝` or `RF beauty device`.
 * @param targetMarket    Free text destination, e.g. `US`, `欧盟`, `Middle East`.
 * @param zhihuSnippets   Search hits or discussion excerpts to mine for requirements.
 * @returns Checklist items sorted by risk (High → Low), then category, then requirement.
 */
export function generateComplianceChecklist(
  productCategory: string,
  targetMarket: string,
  zhihuSnippets: Array<{ title: string; url: string; content: string }>,
  options: GenerateChecklistOptions = {},
): ComplianceChecklistItem[] {
  const allowedHosts = options.allowedHosts ?? DEFAULT_ALLOWED_HOSTS;
  const includeGlobalRules = options.includeGlobalRules ?? true;

  const market = resolveComplianceMarket(targetMarket);
  const canonicalCategory = resolveComplianceCategory(productCategory);
  // Gates are tested against both the raw brief and the canonical label so that
  // `充电宝` and `Electrical / Battery` unlock the same rules.
  const categoryHaystack = `${productCategory} ${canonicalCategory}`;

  const inScopeRules = COMPLIANCE_RULES.filter(rule =>
    isRuleInScope(rule, market, categoryHaystack, includeGlobalRules),
  );

  // Keyed by requirement id so one requirement is never listed twice; the first
  // matching snippet wins, which keeps ordering stable for the same input array.
  const byId = new Map<string, ComplianceChecklistItem>();

  for (const snippet of Array.isArray(zhihuSnippets) ? zhihuSnippets : []) {
    const sourceUrl = normalizeSourceUrl(snippet?.url ?? '', allowedHosts);
    if (!sourceUrl) continue; // Unverifiable source -> cannot back a requirement.

    const title = (snippet.title || '').trim();
    const text = `${title}\n${snippet.content || ''}`;
    if (!text.trim()) continue;

    for (const rule of inScopeRules) {
      if (!hasEvidence(text, rule.evidence)) continue;

      const itemMarket: ComplianceMarket = rule.markets.includes('Global') && !rule.markets.includes(market)
        ? 'Global'
        : market === 'Global'
          ? rule.markets[0]
          : market;
      const id = buildItemId(itemMarket, rule.requirementName);
      if (byId.has(id)) continue;

      byId.set(id, {
        id,
        market: itemMarket,
        // Rule category wins for specialised rules; fall back to the brief's domain.
        category: rule.category === 'General Consumer Goods' ? canonicalCategory : rule.category,
        requirementName: rule.requirementName,
        riskLevel: rule.riskLevel,
        actionItem: rule.actionItem,
        trigger: text.match(rule.evidence)?.[0]?.replace(/\s+/g, ' ').trim().slice(0, 160),
        zhihuSourceTitle: title || 'Zhihu discussion',
        zhihuSourceUrl: sourceUrl,
      });
    }
  }

  const items = [...byId.values()].sort(
    (a, b) =>
      RISK_WEIGHT[a.riskLevel] - RISK_WEIGHT[b.riskLevel] ||
      a.category.localeCompare(b.category) ||
      a.requirementName.localeCompare(b.requirementName),
  );

  return typeof options.maxItems === 'number' ? items.slice(0, Math.max(0, options.maxItems)) : items;
}

/** Count items per risk level — handy for UI badges and export headers. */
export function summarizeChecklistRisk(
  items: ComplianceChecklistItem[],
): Record<ComplianceRiskLevel, number> {
  const summary: Record<ComplianceRiskLevel, number> = {
    'High (Banned/Customs Seizure)': 0,
    'Medium (Listing Removal)': 0,
    'Low (Warning)': 0,
  };
  for (const item of items) summary[item.riskLevel] += 1;
  return summary;
}
