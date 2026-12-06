import { test } from 'node:test';
import assert from 'node:assert/strict';
import { languageCodes, languages, languageContract, isLanguage } from '../src/lib/languages.ts';
import { localize } from '../src/lib/i18n.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { signZhihuSource } from '../src/domain/zhihu-source-token.ts';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const added = ['de', 'fr', 'es', 'it', 'da', 'pt', 'ja', 'ko'] as const;

test('all requested languages have complete offline catalogs and independent copy-language contracts', () => {
  const catalog = JSON.parse(readFileSync(new URL('../src/locales/messages.json', import.meta.url), 'utf8')) as Record<string, string[]>;
  assert.equal(languageCodes.length, 10);
  for (const [key, values] of Object.entries(catalog)) {
    assert.equal(values.length, 8, key);
    assert.ok(values.every(value => value.trim()), key);
  }
  for (const locale of added) {
    assert.ok(isLanguage(locale));
    assert.ok(languages[locale].native);
    assert.notEqual(localize(locale, 'Campaign editor'), 'Campaign editor');
    const contract = languageContract('de', locale);
    assert.ok(contract.includes(`marketing copy in ${languages[locale].name}`));
    assert.ok(contract.includes('editorial text'));
    assert.ok(contract.includes('German'));
    assert.ok(contract.includes('numbers or evidence'));
  }
  assert.equal(isLanguage('xx'), false);
});

test('dynamic UI messages interpolate into the selected language without altering source content', () => {
  assert.equal(localize('ja', 'Optimizing: TikTok · Version 2'), '改善中：TikTok・バージョン2');
  assert.equal(localize('de', 'Apply selected (3)'), 'Auswahl anwenden (3)');
  assert.equal(localize('ko', 'Selling point 01'), '판매 포인트 01');
  assert.equal(localize('fr', '1 high-priority issues to review'), '1 problèmes prioritaires à examiner');
  assert.equal(localize('zh', 'Campaign', '营销方案'), '营销方案');
  assert.equal(localize('en', 'Campaign', '营销方案'), 'Campaign');
  assert.equal(localize('ja', 'Merchant-authored product name'), 'Merchant-authored product name');
});

test('all built-in static interface and export labels have translations in every new language', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
  const catalog = {
    ...JSON.parse(readFileSync(path.join(root, 'locales/messages.json'), 'utf8')),
    ...JSON.parse(readFileSync(path.join(root, 'locales/interface-updates.json'), 'utf8')),
  } as Record<string, string[]>;
  const missing = new Set<string>();
  function visitDirectory(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) visitDirectory(file);
      else if (/\.tsx?$/.test(file)) {
        const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
        function visit(node: ts.Node) {
          if (ts.isCallExpression(node) && node.expression.getText(source) === 't' && node.arguments.length) {
            const key = node.arguments[0];
            if ((ts.isStringLiteral(key) || ts.isNoSubstitutionTemplateLiteral(key)) && !catalog[key.text]) missing.add(key.text);
          }
          ts.forEachChild(node, visit);
        }
        visit(source);
      }
    }
  }
  visitDirectory(root);
  assert.deepEqual([...missing], []);
});

// Load the real server route with its normal dependencies, transpiling only local TypeScript.
// This avoids starting a network server and keeps provider calls fully mocked.
function loadRoute() {
  const nativeRequire = createRequire(import.meta.url);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cache = new Map<string, { exports: Record<string, unknown> }>();
  function load(file: string): Record<string, unknown> {
    if (cache.has(file)) return cache.get(file)!.exports;
    const moduleRecord = { exports: {} as Record<string, unknown> }; cache.set(file, moduleRecord);
    const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    const localRequire = (name: string): unknown => name.startsWith('@/')
      ? load(path.join(root, 'src', name.slice(2)) + '.ts')
      : name.startsWith('.') ? load(path.resolve(path.dirname(file), name) + '.ts') : nativeRequire(name);
    new Function('require', 'module', 'exports', code)(localRequire, moduleRecord, moduleRecord.exports);
    return moduleRecord.exports;
  }
  return load(path.join(root, 'src/app/api/campaign/route.ts')).POST as (request: Request) => Promise<Response>;
}

test('the real generation route accepts every new locale, including Japanese and Korean scripts', async () => {
  const POST = loadRoute();
  const originalFetch = globalThis.fetch;
  const saved = { GETRUN_API_KEY: process.env.GETRUN_API_KEY, GETRUN_MODEL: process.env.GETRUN_MODEL, GETRUN_BASE_URL: process.env.GETRUN_BASE_URL };
  Object.assign(process.env, { GETRUN_API_KEY: 'fixture-key', GETRUN_MODEL: 'gpt-fixture', GETRUN_BASE_URL: 'https://provider.example/v1' });
  let language = 'French';
  let currentText = 'Un compagnon pour votre quotidien.';
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(String(options?.body));
    const system = body.messages[0].content as string;
    assert.ok(system.includes(`marketing copy in ${language}`));
    assert.ok(system.includes(`natural campaign assets in ${language}`));
    assert.doesNotMatch(system, /English campaign assets|MUST NOT contain Chinese characters/);
    if (language !== 'English') assert.doesNotMatch(system, /array of English strings/);
    assert.ok(system.includes('editorial text'));
    return Response.json({ choices: [{ message: { content: JSON.stringify({ assets: { Website: [currentText, currentText, currentText, currentText] }, culturalNotes: { Website: ['Review source facts.', 'Review channel tone.'] }, culturalNotesZh: { Website: ['请核查原始信息。', '请检查渠道表达。'] } }) } }] });
  };
  try {
    for (const locale of languageCodes) {
      language = languages[locale].name;
      currentText = locale === 'ja' ? '毎日の暮らしに寄り添います。' : locale === 'ko' ? '일상에 함께하는 제품입니다.' : `Copy fixture for ${language}.`;
      const request = new Request('http://localhost/api/campaign', { method: 'POST', headers: { host: 'localhost', origin: 'http://localhost', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: JSON.stringify({ stage: 'channels', locale, copyLanguage: locale, market: 'United States', audience: 'General Consumers', channels: ['Website'], productName: 'Product', description: 'An everyday product.', points: [{ original: 'Everyday product', localized: 'Everyday product' }] }) });
      const response = await POST(request);
      assert.equal(response.status, 200, await response.clone().text());
      const data = await response.json();
      assert.equal(data.result.assets[0].sections[0].text, currentText);
    }
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});


test('live draft generation forwards featured comments only from verified Zhihu sources', async t => {
  const POST = loadRoute();
  const fixture = {
    GETRUN_API_KEY: 'fixture-key', GETRUN_MODEL: 'gpt-fixture', GETRUN_BASE_URL: 'https://provider.example/v1',
    ZHIHU_SOURCE_HMAC_SECRET: 'zhihu-signing-fixture',
  };
  const previous = Object.fromEntries(Object.keys(fixture).map(key => [key, process.env[key]]));
  Object.assign(process.env, fixture);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const source = {
    id: '1', author: 'Fixture', title: 'Portable power',
    url: 'https://www.zhihu.com/question/123/answer/123', excerpt: 'Travel charging example',
    featuredComments: ['The output label is hard to read.'],
  };
  const proofToken = signZhihuSource(source);
  const call = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(String(options?.body));
    const input = JSON.parse(body.messages[1].content);
    assert.deepEqual(input.communityContext, [{
      title: source.title, excerpt: source.excerpt, featuredComments: source.featuredComments,
    }]);
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      assets: { Website: ['Travel power', 'Pack light', 'USB-C support', 'Explore'] },
      culturalNotes: { Website: ['Review specs.', 'Verify source facts.'] },
      culturalNotesZh: { Website: ['核对规格。', '验证事实。'] },
    }) } }] });
  });
  const response = await POST(new Request('http://localhost/api/campaign', {
    method: 'POST', headers: { host: 'localhost', origin: 'http://localhost', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
    body: JSON.stringify({
      stage: 'channels', locale: 'en', copyLanguage: 'en', market: 'United States', audience: 'Travelers',
      channels: ['Website'], productName: 'Power bank', description: 'USB-C power bank',
      points: [{ original: 'USB-C', localized: 'USB-C' }],
      zhihuSources: [{ ...source, proofToken }, { ...source, featuredComments: ['Unverified statement'], proofToken }],
    }),
  }));
  assert.equal(call.mock.callCount(), 1);
  assert.equal(response.status, 200);
});
