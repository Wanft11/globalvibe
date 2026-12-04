/**
 * Locale status vocabulary shared by the panel, the fan-out and the tests.
 * Import-free so `node --test` can load it as bare ESM.
 */

export type LocaleStatus = 'ready' | 'pending' | 'failed' | 'stale';

/** English label used both as UI copy and as the i18n catalog key. */
export const localeStatusLabel: Record<LocaleStatus, string> = {
  ready: 'Ready',
  pending: 'Pending',
  failed: 'Needs retry',
  stale: 'Needs refresh',
};

export const localeStatusOrder: LocaleStatus[] = ['ready', 'pending', 'failed', 'stale'];

/** Locales requested but absent from the settled map, primary order preserved. */
export function missingFrom(locales: string[], values: Record<string, unknown>): string[] {
  return locales.filter(locale => !(locale in values));
}

/**
 * Per-locale editing state. `stale` means copy exists but predates the last
 * brief edit, so the workspace can offer a targeted refresh instead of wiping
 * every locale when one parameter changes.
 */
export function localeStatuses(
  locales: string[],
  values: Record<string, unknown>,
  options: { failed?: string[]; stale?: string[] } = {},
): Array<{ locale: string; status: LocaleStatus }> {
  const failed = new Set(options.failed ?? []);
  const stale = new Set(options.stale ?? []);
  return locales.map(locale => {
    if (locale in values) return { locale, status: stale.has(locale) ? 'stale' : 'ready' };
    return { locale, status: failed.has(locale) ? 'failed' : 'pending' };
  });
}
