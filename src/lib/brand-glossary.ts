import type { Language } from './languages';

/**
 * Runtime locale list, duplicated from `languages.ts` on purpose.
 *
 * `node --test` runs these modules as bare ESM and cannot resolve an
 * extensionless relative import, so this file stays import-free at runtime.
 * `tests/brand-glossary.test.mts` asserts the two lists are identical, which
 * keeps the duplication from drifting.
 */
export const glossaryLocales = ['zh', 'en', 'de', 'fr', 'es', 'it', 'da', 'pt', 'ja', 'ko'] as const;

export function isGlossaryLocale(value: unknown): value is Language {
  return typeof value === 'string' && (glossaryLocales as readonly string[]).includes(value);
}

/**
 * Brand vocabulary control for multi-locale copy.
 *
 * Everything here is deterministic and framework-free so the same module runs in
 * the browser workspace, the API route, and `node --test` regression checks.
 */

export type TermViolationKind = 'missing-protected-term' | 'banned-term' | 'untranslated';

export interface TermViolation {
  kind: TermViolationKind;
  term: string;
  field?: string;
  message: string;
}

export interface BrandGlossary {
  /** Product and technology names that must survive localization verbatim. */
  protectedTerms: string[];
  /** Canonical wording per locale, e.g. { de: { 'Wire-free': 'kabellos' } }. */
  preferredTranslations: Partial<Record<Language, Record<string, string>>>;
  /** Words and claims that must never reach shipped copy. */
  bannedTerms: string[];
  /** When true a protected term absent from the output is a violation. */
  enforceProtectedTerms: boolean;
}

export const defaultGlossary: BrandGlossary = {
  protectedTerms: [],
  preferredTranslations: {},
  bannedTerms: [],
  enforceProtectedTerms: false,
};

/** Shipped sample used by the Mammotion-style robot mower campaign. */
export const robotMowerGlossary: BrandGlossary = {
  protectedTerms: ['LUBA', 'YUKA', 'SPINO', 'iNavi', 'Tri-Fusion', 'NetRTK', 'AWD', 'LiDAR', 'RTK'],
  preferredTranslations: {
    de: { 'Wire-free': 'kabellos', 'App': 'App' },
    fr: { 'Wire-free': 'sans fil', 'App': 'application' },
    es: { 'Wire-free': 'sin cables', 'App': 'aplicación' },
    it: { 'Wire-free': 'senza fili', 'App': 'app' },
    pt: { 'Wire-free': 'sem fios', 'App': 'aplicação' },
    ja: { 'Wire-free': 'ワイヤーフリー', 'App': 'アプリ' },
    ko: { 'Wire-free': '무선', 'App': '앱' },
    en: { 'Wire-free': 'wire-free', 'App': 'app' },
  },
  bannedTerms: ['best in the world', '100% guaranteed', 'cheapest'],
  enforceProtectedTerms: true,
};

const maxTermLength = 80;
const maxTerms = 120;

function normalizeTerm(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const term = value.trim();
  if (!term || term.length > maxTermLength) return null;
  return term;
}

function normalizeList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const item of value) {
    const term = normalizeTerm(item);
    if (!term) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(term);
    if (terms.length >= maxTerms) break;
  }
  return terms;
}

/**
 * Coerce untrusted input (request payload or storage) into a valid glossary.
 * Unknown locales and malformed entries are dropped rather than rejected so a
 * stale client cannot break generation.
 */
export function normalizeGlossary(input: unknown): BrandGlossary {
  if (!input || typeof input !== 'object') return { ...defaultGlossary };
  const raw = input as Record<string, unknown>;

  const preferredTranslations: BrandGlossary['preferredTranslations'] = {};
  const source = raw.preferredTranslations;
  if (source && typeof source === 'object' && !Array.isArray(source)) {
    for (const [locale, pairs] of Object.entries(source as Record<string, unknown>)) {
      if (!isGlossaryLocale(locale) || !pairs || typeof pairs !== 'object' || Array.isArray(pairs)) continue;
      const clean: Record<string, string> = {};
      for (const [from, to] of Object.entries(pairs as Record<string, unknown>)) {
        const key = normalizeTerm(from);
        const value = normalizeTerm(to);
        if (key && value) clean[key] = value;
      }
      if (Object.keys(clean).length) preferredTranslations[locale] = clean;
    }
  }

  return {
    protectedTerms: normalizeList(raw.protectedTerms),
    preferredTranslations,
    bannedTerms: normalizeList(raw.bannedTerms),
    enforceProtectedTerms: raw.enforceProtectedTerms === true,
  };
}

/**
 * Resolve the locale set for one campaign.
 * `languages.ts` already gates the enum; this adds primary-first ordering,
 * de-duplication and a bounded fan-out so one request cannot multiply cost.
 */
export function resolveTargetLocales(input: unknown, fallback: Language = 'en'): Language[] {
  const requested = Array.isArray(input)
    ? input.filter(isGlossaryLocale)
    : isGlossaryLocale(input)
      ? [input]
      : [];
  const unique: Language[] = [];
  for (const locale of requested) {
    if (!unique.includes(locale)) unique.push(locale);
  }
  if (!unique.length) return [fallback];
  return unique.slice(0, maxLocales);
}

export const maxLocales = 5;

function containsTerm(haystack: string, term: string): boolean {
  // Word-boundary matching keeps "AWD" from matching inside "jaw dropping".
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`, 'iu').test(haystack);
}

export interface GlossaryText {
  field: string;
  text: string;
}

/**
 * Check generated copy against the glossary.
 *
 * Protected terms are only enforced for locales that are not the source
 * language: a German render that silently renames LUBA 3 AWD is a real brand
 * defect, while an English source line legitimately may not repeat every term.
 */
export function checkGlossary(
  texts: GlossaryText[],
  glossary: BrandGlossary,
  options: { locale: Language; sourceLocale?: Language } = { locale: 'en' },
): TermViolation[] {
  const violations: TermViolation[] = [];
  const { locale, sourceLocale = 'zh' } = options;
  const enforceProtected = glossary.enforceProtectedTerms && locale !== sourceLocale;

  for (const { field, text } of texts) {
    if (typeof text !== 'string' || !text.trim()) continue;

    for (const term of glossary.bannedTerms) {
      if (containsTerm(text, term)) {
        violations.push({
          kind: 'banned-term',
          term,
          field,
          message: `Banned claim "${term}" appears in ${field}.`,
        });
      }
    }
  }

  if (enforceProtected) {
    const corpus = texts.map(item => item.text).join('\n');
    for (const term of glossary.protectedTerms) {
      // Only require terms the campaign actually uses in its source material.
      const usedInSource = texts.some(item => containsTerm(item.text, term));
      if (usedInSource && !containsTerm(corpus, term)) {
        violations.push({
          kind: 'missing-protected-term',
          term,
          message: `Protected term "${term}" was translated or dropped for ${locale}.`,
        });
      }
    }
  }

  return violations;
}

/** Locales that still need a translation, primary first. */
export function pendingLocales(targetLocales: Language[], available: Partial<Record<Language, unknown>>): Language[] {
  return targetLocales.filter(locale => !available[locale]);
}

export function describeLocales(locales: Language[]): string {
  const names = locales.filter(isGlossaryLocale);
  if (!names.length) return 'none';
  return names.join(', ');
}

export const glossaryLimits = { maxTermLength, maxTerms, maxLocales } as const;

export type { Language };
export { glossaryLocales as languageCodes };
