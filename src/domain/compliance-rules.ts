import ruleset from '../rules/v2026-12.json' with { type: 'json' };
import type { ComplianceRuleHit, Locale, PlatformAsset } from './types';

export const COMPLIANCE_RULESET_VERSION: string = ruleset.version;
export const COMPLIANCE_RULESET_DISCLAIMER_EN: string = ruleset.disclaimer;
export const COMPLIANCE_RULESET_DISCLAIMER_ZH: string = ruleset.disclaimerZh;

const SEVERITY_WEIGHT: Record<ComplianceRuleHit['severity'], number> = {
  High: 0,
  Medium: 1,
  Low: 2,
};

const ATTRIBUTION_CUE_RE =
  /(?:frost\s*&?\s*sullivan|nielsen|euromonitor|statista|idc|gartner|gfk|source\s*:|based\s+on|per\s+[^\n,.]{2,40}report|来源[:：]?|依据|报告|统计)/i;
const DATE_OR_SCOPE_RE = /20\d{2}|19\d{2}|\d{4}\.\d{1,2}/;

const ABSOLUTE_CLAIM_RE =
  /\b(?:world['’]s\s*(?:#\s*1|no\.?\s*1|first|best)|global\s*(?:#\s*1|no\.?\s*1)|no\.?\s*1\s+brand|#\s*1\s+brand|100%\s*(?:maintenance[- ]free|safe|risk[- ]free|guaranteed|effective|natural|waterproof)|guaranteed\s+(?:results|zero|no\s+issues))\b|全球第一|世界第一|全网(?:销量)?第一|销冠|绝对安全|100%\s*(?:无忧|不坏|免维护|防爆|有效)|零风险/gi;

const STANDALONE_SUPERLATIVE_RE =
  /\b(?:world['’]s\s*best|best[- ]in[- ]the[- ]world|first[- ]ever\s+worldwide)\b/gi;

function isSubstantiatedInContext(text: string, index: number, matchLen: number): boolean {
  const windowStart = Math.max(0, index - 80);
  const windowEnd = Math.min(text.length, index + matchLen + 120);
  const snippet = text.slice(windowStart, windowEnd);
  return ATTRIBUTION_CUE_RE.test(snippet) && DATE_OR_SCOPE_RE.test(snippet);
}

/** Rule 1: Unsubstantiated superlatives or absolute guarantees (High). */
export function ruleAbsoluteClaims(text: string, location: string): ComplianceRuleHit[] {
  if (!text.trim()) return [];
  const hits: ComplianceRuleHit[] = [];
  const seen = new Set<string>();

  for (const scanner of [ABSOLUTE_CLAIM_RE, STANDALONE_SUPERLATIVE_RE]) {
    const re = new RegExp(scanner.source, scanner.flags);
    for (const match of text.matchAll(re)) {
      const span = match[0].trim();
      const idx = match.index ?? 0;
      if (!span || seen.has(span.toLowerCase())) continue;
      if (isSubstantiatedInContext(text, idx, match[0].length)) continue;
      seen.add(span.toLowerCase());
      hits.push({
        rule_id: 'CLAIM_UNSUBSTANTIATED_ABSOLUTE',
        rulesetVersion: COMPLIANCE_RULESET_VERSION,
        severity: 'High',
        category: 'absolute-claim',
        evidence_span: span,
        location,
        explanation: 'Superlative or absolute guarantee lacks an inline dated third-party source or measurable test scope.',
        explanationZh: '绝对化排名或 100% 保证表述缺少同期第三方出处与统计口径，易触发广告法合规风险（需人工复核）。',
        suggestion: 'Remove the superlative or attach a dated, verifiable third-party study/period and measurable specification.',
        suggestionZh: '建议删去绝对化措辞，或补充可核验的第三方研究机构与统计时间区间，并用具体实测参数替代。',
      });
    }
  }
  return hits;
}

/** Rule 2: Financial / legal disclaimer region mismatch (High). */
export function ruleDisclaimerRegionMismatch(text: string, marketId: string, location: string): ComplianceRuleHit[] {
  if (!text.trim()) return [];
  const hits: ComplianceRuleHit[] = [];
  const market = (marketId || '').toLowerCase();

  const patterns: Array<{ markets: string[]; re: RegExp; expected: string; expectedZh: string }> = [
    {
      markets: ['eu', 'us', 'me'],
      re: /(?:18\s*\+\s*,\s*)?uk\s+residents?\s+only|klarna\s+uk|fca\s+regulated\s+(?:in\s+)?the\s+uk/gi,
      expected: market === 'eu' ? 'EU/EEA resident terms (or country-specific consumer credit disclosure)' : 'target-market terms',
      expectedZh: market === 'eu' ? '欧盟/目标国适用的本地分期与消费者保护条款' : '对应目标市场的本地法律免责条款',
    },
    {
      markets: ['uk'],
      re: /(?:18\s*\+\s*,\s*)?eu\s+residents?\s+only|(?:18\s*\+\s*,\s*)?us\s+residents?\s+only/gi,
      expected: 'UK resident disclosure (18+, UK residents only)',
      expectedZh: '英国本地适用声明（18+, UK residents only）',
    },
    {
      markets: ['us'],
      re: /(?:18\s*\+\s*,\s*)?eu\s+residents?\s+only/gi,
      expected: 'US state/federal eligibility disclosure',
      expectedZh: '美国本地适用条款说明',
    },
  ];

  for (const rule of patterns) {
    if (!rule.markets.includes(market)) continue;
    const re = new RegExp(rule.re.source, rule.re.flags);
    for (const match of text.matchAll(re)) {
      const span = match[0].trim();
      hits.push({
        rule_id: 'DISCLAIMER_REGION_MISMATCH',
        rulesetVersion: COMPLIANCE_RULESET_VERSION,
        severity: 'High',
        category: 'disclaimer-mismatch',
        evidence_span: span,
        location,
        explanation: `Financial or legal disclaimer references another jurisdiction ("${span}") for a ${market.toUpperCase()} target page.`,
        explanationZh: `金融/法务免责声明疑似从其他站点直接搬运（「${span}」与当前目标市场不匹配，需人工复核）。`,
        suggestion: `Replace "${span}" with ${rule.expected}.`,
        suggestionZh: `请将「${span}」替换为${rule.expectedZh}。`,
      });
    }
  }

  // Also flag UK + EU currency symbol mix inside the same copy block
  if (/£\s*\d/.test(text) && /€\s*\d|\d\s*€/.test(text)) {
    const ukMatch = text.match(/£\s*\d[\d.,]*/)?.[0] ?? '£';
    hits.push({
      rule_id: 'DISCLAIMER_REGION_MISMATCH',
      rulesetVersion: COMPLIANCE_RULESET_VERSION,
      severity: 'High',
      category: 'disclaimer-mismatch',
      evidence_span: ukMatch,
      location,
      explanation: 'Mixed GBP (£) and EUR (€) symbols appear in the same copy block, indicating uncleaned cross-region text.',
      explanationZh: '同一文案块中混用英镑（£）与欧元（€），存在跨站点文案串台风险（需人工复核）。',
      suggestion: 'Standardize all currency symbols and regional disclosures to the single destination store.',
      suggestionZh: '请统一为当前目标站点唯一货币符号与地区免责声明。',
    });
  }

  return hits;
}

/** Rule 3: Currency & number locale formatting check (Medium). */
export function ruleCurrencyAndNumberFormat(
  text: string,
  marketId: string,
  copyLanguage: Locale | string,
  location: string,
): ComplianceRuleHit[] {
  if (!text.trim()) return [];
  const hits: ComplianceRuleHit[] = [];
  const market = (marketId || '').toLowerCase();

  const foreignCurrencyByMarket: Record<string, { re: RegExp; expected: string; expectedZh: string }> = {
    eu: { re: /(?:£\s*\d[\d.,]*|US\$\s*\d[\d.,]*|\$\s*\d[\d.,]*)/g, expected: 'EUR (€)', expectedZh: '欧元（€）' },
    uk: { re: /(?:€\s*\d[\d.,]*|\d[\d.,]*\s*€|US\$\s*\d[\d.,]*|\$\s*\d[\d.,]*)/g, expected: 'GBP (£)', expectedZh: '英镑（£）' },
    us: { re: /(?:€\s*\d[\d.,]*|\d[\d.,]*\s*€|£\s*\d[\d.,]*)/g, expected: 'USD ($)', expectedZh: '美元（$）' },
  };

  const marketCurrencyRule = foreignCurrencyByMarket[market];
  if (marketCurrencyRule) {
    const matches = Array.from(text.matchAll(marketCurrencyRule.re));
    if (matches.length) {
      const span = matches[0][0].trim();
      hits.push({
        rule_id: 'CURRENCY_LOCALE_FORMAT',
        rulesetVersion: COMPLIANCE_RULESET_VERSION,
        severity: 'Medium',
        category: 'currency-format',
        evidence_span: span,
        location,
        explanation: `Found non-local currency expression "${span}" for target market ${market.toUpperCase()}.`,
        explanationZh: `检测到非目标市场货币表示「${span}」，与当前市场结算货币${marketCurrencyRule.expectedZh}不一致（需人工复核）。`,
        suggestion: `Display pricing in ${marketCurrencyRule.expected} matching the target storefront locale.`,
        suggestionZh: `建议统一改写为目标站点的${marketCurrencyRule.expectedZh}标价与本地格式。`,
      });
    }
  }

  // Flag contradictory thousands notation inside EU copy (e.g. both €1,999 and €1.999) or US-comma thousands in DE/FR/IT/ES
  const hasCommaThousandsEuro = /(?:€\s*\d{1,3},\d{3}(?!\d)|\d{1,3},\d{3}\s*€)/.test(text);
  const hasDotThousandsEuro = /(?:€\s*\d{1,3}\.\d{3}(?!\d)|\d{1,3}\.\d{3}\s*€)/.test(text);
  if (hasCommaThousandsEuro && hasDotThousandsEuro) {
    const span = text.match(/€\s*\d{1,3},\d{3}|\d{1,3},\d{3}\s*€/)?.[0] ?? '€';
    hits.push({
      rule_id: 'CURRENCY_LOCALE_FORMAT',
      rulesetVersion: COMPLIANCE_RULESET_VERSION,
      severity: 'Medium',
      category: 'currency-format',
      evidence_span: span,
      location,
      explanation: 'Mixed European dot-thousands (€1.999) and Anglo comma-thousands (€1,999) formatting in the same copy.',
      explanationZh: '同一文案中混用欧式小数点千分位（€1.999）与美式逗号千分位（€1,999），需统一格式。',
      suggestion: 'Pick a single locale-consistent number and currency formatting convention.',
      suggestionZh: '请按目标站点语言规范统一千分位与小数点写法。',
    });
  } else if (
    market === 'eu' &&
    ['de', 'fr', 'es', 'it'].includes(copyLanguage) &&
    hasCommaThousandsEuro
  ) {
    const span = text.match(/€\s*\d{1,3},\d{3}|\d{1,3},\d{3}\s*€/)?.[0] ?? '€';
    hits.push({
      rule_id: 'CURRENCY_LOCALE_FORMAT',
      rulesetVersion: COMPLIANCE_RULESET_VERSION,
      severity: 'Medium',
      category: 'currency-format',
      evidence_span: span,
      location,
      explanation: `Continental EU (${copyLanguage.toUpperCase()}) copy uses comma-thousands "${span}" instead of dot/space separators.`,
      explanationZh: `欧洲小语种（${copyLanguage.toUpperCase()}）站点出现了美式逗号千分位「${span}」（需人工复核）。`,
      suggestion: 'Format European prices using locale grouping (e.g., €1.999 / 1 999 €) and decimal commas.',
      suggestionZh: '建议改用目标国家规范的数字千分位与小数点（如 €1.999 / 1 999 €）。',
    });
  }

  return hits;
}

/** Rule 4: Missing EU GPSR Responsible Person / local-language safety info cues (Medium). */
export function ruleMissingEuRequirements(
  briefText: string,
  assets: PlatformAsset[],
  marketId: string,
): ComplianceRuleHit[] {
  if ((marketId || '').toLowerCase() !== 'eu') return [];
  const combined = [
    briefText,
    ...assets.flatMap(a => [
      ...a.sections.map(s => s.text),
      ...(a.visual ? [a.visual.headline, ...a.visual.benefits, a.visual.cta] : []),
    ]),
  ]
    .join('\n')
    .trim();
  if (!combined) return [];

  const hasEuRep =
    /\b(?:eu\s+responsible\s+person|responsible\s+person|ec\s*rep|eu\s+authori[sz]ed\s+representative|gpsr|impressum)\b|欧盟责任人|欧代|欧盟授权代表/i.test(
      combined,
    );
  const hasLocalSafety =
    /\b(?:local[- ]language\s+safety|safety\s+(?:instructions|info(?:rmation)?|manual)|sicherheitshinweise|consignes\s+de\s+s[eé]curit[eé]|instrucciones\s+de\s+seguridad|istruzioni\s+di\s+sicurezza)\b|当地语言安全说明|安全说明|多语言说明书/i.test(
      combined,
    );

  if (hasEuRep && hasLocalSafety) return [];

  const missingPartsEn: string[] = [];
  const missingPartsZh: string[] = [];
  if (!hasEuRep) {
    missingPartsEn.push('EU Responsible Person / GPSR contact');
    missingPartsZh.push('欧盟责任人 / 欧代联系方式（GPSR）');
  }
  if (!hasLocalSafety) {
    missingPartsEn.push('local-language safety information statement');
    missingPartsZh.push('销售国当地语言安全说明提示');
  }

  return [
    {
      rule_id: 'EU_GPSR_MISSING_DISCLOSURES',
      rulesetVersion: COMPLIANCE_RULESET_VERSION,
      severity: 'Medium',
      category: 'missing-eu-requirements',
      evidence_span: missingPartsEn.join(' + '),
      location: 'EU Store / Brief Pre-flight',
      explanation: `EU pre-flight check did not detect ${missingPartsEn.join(' or ')} in the brief or generated assets.`,
      explanationZh: `欧盟站点预检未检测到：${missingPartsZh.join('、')}（需人工确认包材与站点 Footer/PDP 已配置）。`,
      suggestion: 'Confirm EU Responsible Person details and destination-country safety instructions appear on packaging, manuals, and PDP footer before launch.',
      suggestionZh: '上线前请人工核对产品包装、说明书及独立站合规页脚已标明欧盟责任人信息与销售国当地语言安全说明。',
    },
  ];
}

interface ParsedPrice {
  currency: 'EUR' | 'GBP' | 'USD';
  value: number;
  raw: string;
}

const PRICE_RE =
  /(€|£|US\$|\$)\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(€|EUR\b|GBP\b|USD\b)/gi;

function normalizePriceNumber(rawNum: string): number | null {
  const cleaned = rawNum.trim().replace(/[.,]+$/, '');
  if (!cleaned) return null;
  // Single separator followed by exactly 3 digits -> thousands separator (€1.999 or €1,999 -> 1999)
  if (/^\d{1,3}([.,]\d{3})+$/.test(cleaned)) {
    const val = Number(cleaned.replace(/[.,]/g, ''));
    return Number.isFinite(val) ? val : null;
  }
  // Decimal comma (€19,90 or €1.299,50 -> 19.9 / 1299.5)
  if (/^\d{1,3}(?:\.\d{3})*,\d{1,2}$/.test(cleaned)) {
    const val = Number(cleaned.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(val) ? val : null;
  }
  // Decimal dot (€1,299.50 or $19.99 -> 1299.5 / 19.99)
  if (/^\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?$/.test(cleaned)) {
    const val = Number(cleaned.replace(/,/g, ''));
    return Number.isFinite(val) ? val : null;
  }
  const plain = Number(cleaned.replace(/,/g, '.'));
  return Number.isFinite(plain) ? plain : null;
}

function extractPrices(text: string): ParsedPrice[] {
  const out: ParsedPrice[] = [];
  const re = new RegExp(PRICE_RE.source, PRICE_RE.flags);
  for (const match of text.matchAll(re)) {
    const sym = (match[1] ?? match[4] ?? '').toUpperCase();
    const numStr = match[2] ?? match[3] ?? '';
    const currency: ParsedPrice['currency'] =
      sym === '€' || sym === 'EUR' ? 'EUR' : sym === '£' || sym === 'GBP' ? 'GBP' : 'USD';
    const value = normalizePriceNumber(numStr);
    if (value !== null && value > 0) {
      out.push({ currency, value, raw: match[0].trim() });
    }
  }
  return out;
}

/** Rule 5: Generated asset pricing must match brief pricing for the same currency (High). */
export function rulePriceConsistency(briefText: string, assets: PlatformAsset[]): ComplianceRuleHit[] {
  const briefPrices = extractPrices(briefText);
  if (!briefPrices.length || !assets.length) return [];

  const briefByCurrency = new Map<ParsedPrice['currency'], ParsedPrice[]>();
  for (const p of briefPrices) {
    const arr = briefByCurrency.get(p.currency) ?? [];
    arr.push(p);
    briefByCurrency.set(p.currency, arr);
  }

  const hits: ComplianceRuleHit[] = [];
  for (const asset of assets) {
    const blocks: Array<{ label: string; text: string }> = [
      ...asset.sections,
      ...(asset.visual
        ? [{ label: 'Poster Visual', text: [asset.visual.headline, ...asset.visual.benefits, asset.visual.cta].join('\n') }]
        : []),
    ];
    for (const sec of blocks) {
      for (const ap of extractPrices(sec.text)) {
        const expected = briefByCurrency.get(ap.currency);
        if (!expected?.length) continue;
        const matched = expected.some(bp => Math.abs(bp.value - ap.value) < 0.01);
        if (!matched) {
          const allowedStr = Array.from(new Set(expected.map(b => b.raw))).join(' / ');
          hits.push({
            rule_id: 'PRICE_CONSISTENCY_MISMATCH',
            rulesetVersion: COMPLIANCE_RULESET_VERSION,
            severity: 'High',
            category: 'price-consistency',
            evidence_span: ap.raw,
            location: `${asset.channel} · ${sec.label}`,
            explanation: `Asset quotes ${ap.raw}, which differs from product brief price(s) (${allowedStr}).`,
            explanationZh: `生成文案中的报价「${ap.raw}」与左侧简报定价（${allowedStr}）不一致，需人工核对。`,
            suggestion: `Align ${asset.channel} "${sec.label}" pricing with verified brief pricing (${allowedStr}).`,
            suggestionZh: `请将 ${asset.channel}「${sec.label}」的价格更正为简报核定价格（${allowedStr}）。`,
          });
        }
      }
    }
  }
  return hits;
}

export function runDeterministicComplianceRules(params: {
  marketId: string;
  copyLanguage?: Locale | string;
  briefText: string;
  assets?: PlatformAsset[];
}): ComplianceRuleHit[] {
  const { marketId, copyLanguage = 'en', briefText, assets = [] } = params;
  const rawHits: ComplianceRuleHit[] = [];

  if (briefText.trim()) {
    rawHits.push(
      ...ruleAbsoluteClaims(briefText, 'Product Brief'),
      ...ruleDisclaimerRegionMismatch(briefText, marketId, 'Product Brief'),
      ...ruleCurrencyAndNumberFormat(briefText, marketId, copyLanguage, 'Product Brief'),
    );
  }

  for (const asset of assets) {
    const blocks: Array<{ label: string; text: string }> = [
      ...asset.sections,
      ...(asset.visual
        ? [{ label: 'Poster Visual', text: [asset.visual.headline, ...asset.visual.benefits, asset.visual.cta].join('\n') }]
        : []),
    ];
    for (const sec of blocks) {
      const loc = `${asset.channel} · ${sec.label}`;
      rawHits.push(
        ...ruleAbsoluteClaims(sec.text, loc),
        ...ruleDisclaimerRegionMismatch(sec.text, marketId, loc),
        ...ruleCurrencyAndNumberFormat(sec.text, marketId, copyLanguage, loc),
      );
    }
  }

  rawHits.push(...ruleMissingEuRequirements(briefText, assets, marketId));
  rawHits.push(...rulePriceConsistency(briefText, assets));

  const seen = new Set<string>();
  const deduped: ComplianceRuleHit[] = [];
  for (const hit of rawHits) {
    const key = `${hit.rule_id}::${hit.location}::${hit.evidence_span.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(hit);
  }

  return deduped.sort((a, b) => SEVERITY_WEIGHT[a.severity] - SEVERITY_WEIGHT[b.severity]);
}
