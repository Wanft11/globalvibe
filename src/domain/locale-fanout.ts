import { runGetRunChannels } from './campaign-client';
import type { Locale, LocalizationConfig, PlatformAsset, ProductProfile, SellingPoint, ZhihuSourceRef } from './types';
import {
  checkGlossary,
  normalizeGlossary,
  resolveTargetLocales,
  type BrandGlossary,
  type TermViolation,
} from '../lib/brand-glossary';
import { localeConcurrency, runLocalePool } from '../lib/locale-plan';
import { localeStatuses, missingFrom, type LocaleStatus } from '../lib/locale-status';

/**
 * Multi-locale fan-out.
 *
 * The campaign route already accepts one `copyLanguage` per request, so a
 * multi-locale campaign is a bounded series of single-locale requests instead
 * of one oversized call: every request stays inside the existing 55s budget and
 * each locale can paint as soon as it lands.
 */

export type LocaleAssetMap = Partial<Record<Locale, PlatformAsset[]>>;
export type LocaleViolationMap = Partial<Record<Locale, TermViolation[]>>;

export interface LocaleFanoutParams {
  profile: ProductProfile;
  description: string;
  sellingPoints: SellingPoint[];
  config: LocalizationConfig;
  /** Primary locale first; normalized and capped by resolveTargetLocales. */
  targetLocales: unknown;
  glossary?: unknown;
  signal: AbortSignal;
  zhihuSources?: ZhihuSourceRef[];
  /** Called per settled locale so the workspace can paint progress. */
  onLocale?: (locale: Locale, assets: PlatformAsset[] | null) => void;
}

export interface LocaleFanoutResult {
  locales: Locale[];
  assets: LocaleAssetMap;
  violations: LocaleViolationMap;
  failed: Locale[];
  skipped: Locale[];
  aborted: boolean;
}

function assetTexts(assets: PlatformAsset[]): Array<{ field: string; text: string }> {
  const texts: Array<{ field: string; text: string }> = [];
  for (const asset of assets) {
    for (const section of asset.sections) {
      texts.push({ field: `${asset.channel}/${section.label}`, text: section.text });
    }
    if (asset.visual) {
      texts.push({ field: `${asset.channel}/headline`, text: asset.visual.headline });
      asset.visual.benefits.forEach((benefit, index) => {
        texts.push({ field: `${asset.channel}/benefit-${index + 1}`, text: benefit });
      });
      texts.push({ field: `${asset.channel}/cta`, text: asset.visual.cta });
    }
  }
  return texts;
}

/**
 * Run one localization pass per target locale.
 *
 * Failures are reported rather than thrown so the caller keeps whatever was
 * already on screen instead of clearing the whole campaign.
 */
export async function fanoutLocales(params: LocaleFanoutParams): Promise<LocaleFanoutResult> {
  const locales = resolveTargetLocales(params.targetLocales, params.config.copyLanguage ?? 'en');
  const glossary: BrandGlossary = normalizeGlossary(params.glossary);
  const violations: LocaleViolationMap = {};

  const pool = await runLocalePool<PlatformAsset[]>({
    locales,
    concurrency: localeConcurrency,
    isAborted: () => params.signal.aborted,
    run: async (locale, index) => {
      const assets = await runGetRunChannels(
        params.profile,
        params.description,
        params.sellingPoints,
        { ...params.config, copyLanguage: locales[index] },
        locales[index],
        params.signal,
        params.zhihuSources,
      );
      if (!assets?.length) return null;
      const found = checkGlossary(assetTexts(assets), glossary, { locale: locales[index] });
      if (found.length) violations[locales[index]] = found;
      return assets;
    },
    onSettled: (locale, assets) => params.onLocale?.(locale as Locale, assets),
  });

  return {
    locales,
    assets: pool.values as LocaleAssetMap,
    violations,
    failed: pool.failed as Locale[],
    skipped: pool.skipped as Locale[],
    aborted: pool.aborted,
  };
}

/** Locales requested but still without copy, in primary order. */
export function missingLocales(targetLocales: unknown, assets: LocaleAssetMap): Locale[] {
  return missingFrom(resolveTargetLocales(targetLocales, 'en'), assets) as Locale[];
}

/** Status per requested locale, ready / pending / failed / stale. */
export function localeStatus(
  targetLocales: unknown,
  assets: LocaleAssetMap,
  options: { failed?: Locale[]; stale?: Locale[] } = {},
): Array<{ locale: Locale; status: LocaleStatus }> {
  const locales = resolveTargetLocales(targetLocales, 'en');
  return localeStatuses(locales, assets, {
    failed: options.failed,
    stale: options.stale,
  }) as Array<{ locale: Locale; status: LocaleStatus }>;
}

/** Copy for one locale and channel, for the editor. */
export function selectLocaleAsset(
  assets: LocaleAssetMap,
  locale: Locale,
  channel: string,
): PlatformAsset | undefined {
  return assets[locale]?.find(asset => asset.channel === channel);
}
