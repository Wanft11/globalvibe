/**
 * Locale scheduling primitives.
 *
 * Import-free on purpose: `node --test` loads these files as bare ESM and
 * cannot resolve extensionless relative imports, so the queue, abort handling
 * and coverage bookkeeping live here while `domain/locale-fanout.ts` supplies
 * the network call.
 */

export const localeConcurrency = 2;

export interface LocalePoolOptions<T> {
  locales: string[];
  /** Runs one locale; resolving to null marks a soft failure. */
  run: (locale: string, index: number) => Promise<T | null>;
  /** Called as each locale settles, including failures. */
  onSettled?: (locale: string, value: T | null) => void;
  concurrency?: number;
  isAborted?: () => boolean;
}

export interface LocalePoolResult<T> {
  values: Record<string, T>;
  failed: string[];
  aborted: boolean;
  /** Locales never attempted because the pool stopped early. */
  skipped: string[];
}

export function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const name = (error as { name?: unknown }).name;
  const message = (error as { message?: unknown }).message;
  return name === 'AbortError' || message === 'aborted';
}

/**
 * Run a bounded number of locale jobs at once.
 *
 * Failures never reject the pool: a locale that errors or resolves to null is
 * recorded in `failed` so the caller keeps previously rendered copy on screen.
 * An abort stops scheduling new work but lets in-flight jobs settle.
 */
export async function runLocalePool<T>(options: LocalePoolOptions<T>): Promise<LocalePoolResult<T>> {
  const { locales, run, onSettled } = options;
  const limit = Math.max(1, Math.min(options.concurrency ?? localeConcurrency, Math.max(locales.length, 1)));
  const values: Record<string, T> = {};
  const failed: string[] = [];
  let aborted = false;
  let cursor = 0;

  const stopped = () => aborted || (options.isAborted?.() ?? false);

  async function worker(): Promise<void> {
    while (true) {
      if (stopped()) return;
      const index = cursor;
      cursor += 1;
      if (index >= locales.length) return;
      const locale = locales[index];
      try {
        const value = await run(locale, index);
        if (value === null) {
          failed.push(locale);
        } else {
          values[locale] = value;
        }
        onSettled?.(locale, value);
      } catch (error) {
        if (isAbortError(error)) {
          aborted = true;
          return;
        }
        failed.push(locale);
        onSettled?.(locale, null);
      }
    }
  }

  await Promise.all(Array.from({ length: limit }, worker));

  const skipped = locales.slice(cursor);
  return { values, failed, aborted, skipped };
}
