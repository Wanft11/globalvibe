import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkGlossary,
  defaultGlossary,
  glossaryLimits,
  normalizeGlossary,
  pendingLocales,
  resolveTargetLocales,
  robotMowerGlossary,
} from '../src/lib/brand-glossary.ts';

test('resolveTargetLocales keeps order, de-duplicates and falls back', () => {
  assert.deepEqual(resolveTargetLocales(['de', 'en', 'de', 'fr']), ['de', 'en', 'fr']);
  assert.deepEqual(resolveTargetLocales(['en', 'de'], 'en'), ['en', 'de']);
  assert.deepEqual(resolveTargetLocales(undefined), ['en']);
  assert.deepEqual(resolveTargetLocales([]), ['en']);
  assert.deepEqual(resolveTargetLocales(['de'], 'fr'), ['de']);
});

test('resolveTargetLocales drops unknown locales and caps the fan-out', () => {
  assert.deepEqual(resolveTargetLocales(['de', 'xx', 'klingon', 'fr']), ['de', 'fr']);
  const many = ['de', 'en', 'fr', 'es', 'it', 'ja', 'ko'];
  assert.equal(resolveTargetLocales(many).length, glossaryLimits.maxLocales);
  assert.equal(resolveTargetLocales(many)[0], 'de');
});

test('single locale input is accepted the same way as an array', () => {
  assert.deepEqual(resolveTargetLocales('ja'), ['ja']);
});

test('normalizeGlossary drops malformed entries instead of throwing', () => {
  const clean = normalizeGlossary({
    protectedTerms: ['LUBA', ' LUBA ', '', 42, null, 'iNavi'],
    bannedTerms: 'not-an-array',
    enforceProtectedTerms: 'yes',
    preferredTranslations: { de: { 'Wire-free': 'kabellos' }, xx: { a: 'b' }, fr: 'nope' },
  });
  assert.deepEqual(clean.protectedTerms, ['LUBA', 'iNavi']);
  assert.deepEqual(clean.bannedTerms, []);
  assert.equal(clean.enforceProtectedTerms, false);
  assert.deepEqual(clean.preferredTranslations.de, { 'Wire-free': 'kabellos' });
  assert.equal(clean.preferredTranslations.fr, undefined);
});

test('normalizeGlossary tolerates non-object input', () => {
  assert.deepEqual(normalizeGlossary(null), defaultGlossary);
  assert.deepEqual(normalizeGlossary('x'), defaultGlossary);
  assert.deepEqual(normalizeGlossary([]), defaultGlossary);
});

test('glossary terms are capped and over-long terms rejected', () => {
  const long = 'x'.repeat(glossaryLimits.maxTermLength + 1);
  const clean = normalizeGlossary({ protectedTerms: [long, 'OK'] });
  assert.deepEqual(clean.protectedTerms, ['OK']);

  const many = Array.from({ length: glossaryLimits.maxTerms + 20 }, (_, i) => `term${i}`);
  assert.equal(normalizeGlossary({ protectedTerms: many }).protectedTerms.length, glossaryLimits.maxTerms);
});

test('banned claims are reported with the offending field', () => {
  const violations = checkGlossary(
    [{ field: 'Website/Hero Headline', text: 'The best in the world mower' }],
    robotMowerGlossary,
    { locale: 'en' },
  );
  assert.equal(violations.length, 1);
  assert.equal(violations[0].kind, 'banned-term');
  assert.equal(violations[0].field, 'Website/Hero Headline');
});

test('banned term matching respects word boundaries', () => {
  const clean = checkGlossary(
    [{ field: 'Website/Body', text: 'A cheapest-ever claim would be wrong, but this is a cost review' }],
    { ...defaultGlossary, bannedTerms: ['cheap'] },
    { locale: 'en' },
  );
  assert.deepEqual(clean, []);
});

test('protected terms are enforced only for non-source locales', () => {
  const texts = [{ field: 'Website/Hero Headline', text: 'Kabelloser Rasenmäher mit App' }];
  const english = checkGlossary(texts, robotMowerGlossary, { locale: 'en' });
  assert.deepEqual(english, [], 'English source copy may legitimately omit brand terms');

  const german = checkGlossary(texts, robotMowerGlossary, { locale: 'de' });
  assert.equal(german.every(item => item.kind === 'missing-protected-term'), true);
});

test('protected terms are not flagged when the source never used them', () => {
  const violations = checkGlossary(
    [{ field: 'Website/Subheadline', text: 'Mäht 1000 m² in einer Sitzung' }],
    robotMowerGlossary,
    { locale: 'de' },
  );
  assert.deepEqual(violations, []);
});

test('a preserved protected term produces no violation', () => {
  const violations = checkGlossary(
    [{ field: 'Website/Hero Headline', text: 'LUBA 3 AWD mäht steile Hänge' }],
    { ...robotMowerGlossary, protectedTerms: ['LUBA 3 AWD'] },
    { locale: 'de' },
  );
  assert.deepEqual(violations, []);
});

test('protected term matching does not fire inside longer words', () => {
  const violations = checkGlossary(
    [{ field: 'Website/Body', text: 'Ein kraftvoller Allradantrieb für Hänge' }],
    { ...robotMowerGlossary, protectedTerms: ['AWD'] },
    { locale: 'de' },
  );
  assert.deepEqual(violations, []);
});

test('enforcement can be switched off per campaign', () => {
  const violations = checkGlossary(
    [{ field: 'Website/Hero Headline', text: 'Kabelloser Rasenmäher' }],
    { ...robotMowerGlossary, enforceProtectedTerms: false },
    { locale: 'de' },
  );
  assert.deepEqual(violations, []);
});

test('pendingLocales reports only locales without copy', () => {
  assert.deepEqual(pendingLocales(['en', 'de', 'fr'], { en: [], de: [] }), ['fr']);
  assert.deepEqual(pendingLocales(['en', 'de'], { en: ['x'], de: ['y'] }), []);
});

test('empty text fields never trigger banned claims', () => {
  const violations = checkGlossary([{ field: 'Website/CTA', text: '   ' }], robotMowerGlossary, { locale: 'en' });
  assert.deepEqual(violations, []);
});

test('the duplicated locale list stays identical to languages.ts', async () => {
  const { languageCodes } = await import('../src/lib/languages.ts');
  const { glossaryLocales } = await import('../src/lib/brand-glossary.ts');
  assert.deepEqual([...glossaryLocales], [...languageCodes]);
});

test('term checks cover every OMNICHANNEL asset field, not just sections', async () => {
  const { checkGlossary: check } = await import('../src/lib/brand-glossary.ts');
  const texts = [
    { field: 'Instagram/Caption', text: 'Kabellos mähen' },
    { field: 'Instagram/headline', text: 'Bester Mähroboter der Welt' },
    { field: 'Instagram/cta', text: 'Jetzt kaufen' },
  ];
  const found = check(texts, { ...normalizeGlossary({}), bannedTerms: ['Bester Mähroboter der Welt'] }, { locale: 'de' });
  assert.equal(found.length, 1);
  assert.equal(found[0].field, 'Instagram/headline');
});

test('the robot-mower sample glossary is internally consistent', () => {
  const clean = normalizeGlossary(robotMowerGlossary);
  assert.deepEqual(clean, robotMowerGlossary, 'sample must already be normalized');
  for (const locale of Object.keys(robotMowerGlossary.preferredTranslations)) {
    assert.ok(resolveTargetLocales([locale]).length === 1);
  }
});
