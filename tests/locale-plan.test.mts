import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAbortError, localeConcurrency, runLocalePool } from '../src/lib/locale-plan.ts';
import { localeStatuses, missingFrom } from '../src/lib/locale-status.ts';

test('every locale is attempted and values are keyed by locale', async () => {
  const seen: string[] = [];
  const result = await runLocalePool<string>({
    locales: ['en', 'de', 'fr'],
    run: async locale => {
      seen.push(locale);
      return `copy-${locale}`;
    },
  });
  assert.deepEqual(seen.sort(), ['de', 'en', 'fr']);
  assert.deepEqual(result.values, { en: 'copy-en', de: 'copy-de', fr: 'copy-fr' });
  assert.deepEqual(result.failed, []);
  assert.deepEqual(result.skipped, []);
});

test('concurrency never exceeds the limit', async () => {
  let active = 0;
  let peak = 0;
  await runLocalePool<number>({
    locales: ['en', 'de', 'fr', 'es', 'it'],
    concurrency: 2,
    run: async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 5));
      active -= 1;
      return 1;
    },
  });
  assert.equal(peak, 2);
  assert.equal(localeConcurrency, 2);
});

test('null results and thrown errors are recorded without rejecting the pool', async () => {
  const settled: Array<[string, string | null]> = [];
  const result = await runLocalePool<string>({
    locales: ['en', 'de', 'fr'],
    run: async locale => {
      if (locale === 'de') return null;
      if (locale === 'fr') throw new Error('upstream 502');
      return 'ok';
    },
    onSettled: (locale, value) => settled.push([locale, value]),
  });
  assert.deepEqual(result.values, { en: 'ok' });
  assert.deepEqual(result.failed.sort(), ['de', 'fr']);
  assert.equal(settled.length, 3);
});

test('an abort error stops scheduling but keeps settled results', async () => {
  const result = await runLocalePool<string>({
    locales: ['en', 'de', 'fr', 'es'],
    concurrency: 1,
    run: async locale => {
      if (locale === 'de') throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      return `copy-${locale}`;
    },
  });
  assert.equal(result.aborted, true);
  assert.deepEqual(result.values, { en: 'copy-en' });
  assert.deepEqual(result.failed, []);
  assert.deepEqual(result.skipped, ['fr', 'es']);
});

test('an external abort signal halts before the next locale starts', async () => {
  let stopped = false;
  const result = await runLocalePool<string>({
    locales: ['en', 'de', 'fr'],
    concurrency: 1,
    isAborted: () => stopped,
    run: async locale => {
      stopped = true;
      return `copy-${locale}`;
    },
  });
  assert.deepEqual(result.values, { en: 'copy-en' });
  assert.deepEqual(result.skipped, ['de', 'fr']);
});

test('an empty locale list is a no-op rather than an error', async () => {
  const result = await runLocalePool<string>({ locales: [], run: async () => 'x' });
  assert.deepEqual(result.values, {});
  assert.deepEqual(result.failed, []);
});

test('isAbortError recognises DOMException and message-only aborts', () => {
  assert.equal(isAbortError(new DOMException('cancelled', 'AbortError')), true);
  assert.equal(isAbortError(Object.assign(new Error('x'), { name: 'AbortError' })), true);
  assert.equal(isAbortError(new Error('aborted')), true);
  assert.equal(isAbortError(new Error('upstream')), false);
  assert.equal(isAbortError(null), false);
  assert.equal(isAbortError('aborted'), false);
});

test('missingFrom preserves the requested order', () => {
  assert.deepEqual(missingFrom(['de', 'en', 'fr'], { en: [] }), ['de', 'fr']);
  assert.deepEqual(missingFrom(['en'], { en: [] }), []);
});

test('localeStatuses distinguishes ready, stale, failed and pending', () => {
  const statuses = localeStatuses(['en', 'de', 'fr', 'es'], { en: [], de: [] }, { failed: ['fr'], stale: ['de'] });
  assert.deepEqual(statuses, [
    { locale: 'en', status: 'ready' },
    { locale: 'de', status: 'stale' },
    { locale: 'fr', status: 'failed' },
    { locale: 'es', status: 'pending' },
  ]);
});
