import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  COMPLIANCE_RULESET_VERSION,
  ruleAbsoluteClaims,
  ruleCurrencyAndNumberFormat,
  ruleDisclaimerRegionMismatch,
  ruleMissingEuRequirements,
  rulePriceConsistency,
  runDeterministicComplianceRules,
} from '../src/domain/compliance-rules.ts';
import { generateComplianceChecklist, type ComplianceChecklistItem } from '../src/domain/compliance-checklist.ts';

function loadChecklistExporter() {
  const nativeRequire = createRequire(import.meta.url);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cache = new Map<string, { exports: Record<string, unknown> }>();
  function load(file: string): Record<string, unknown> {
    if (cache.has(file)) return cache.get(file)!.exports;
    const moduleRecord = { exports: {} as Record<string, unknown> };
    cache.set(file, moduleRecord);
    const code = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const localRequire = (name: string): unknown =>
      name.startsWith('@/')
        ? load(path.join(root, 'src', name.slice(2)) + '.ts')
        : name.startsWith('.')
          ? load(path.resolve(path.dirname(file), name) + '.ts')
          : nativeRequire(name);
    new Function('require', 'module', 'exports', code)(localRequire, moduleRecord, moduleRecord.exports);
    return moduleRecord.exports;
  }
  return load(path.join(root, 'src/lib/export-compliance-checklist.ts')) as {
    exportChecklistToMarkdown: (items: ComplianceChecklistItem[], options?: { productCategory?: string; targetMarket?: string; completedIds?: string[] }) => string;
    exportChecklistToCSV: (items: ComplianceChecklistItem[], completedIds?: string[]) => string;
  };
}

test('ruleDisclaimerRegionMismatch catches Mammotion EU UK-resident leak and avoids false positive when corrected', () => {
  const euLeak = 'Klarna financing available: 18+, UK residents only. Monthly installments apply.';
  const hits = ruleDisclaimerRegionMismatch(euLeak, 'eu', 'Product Brief');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].rule_id, 'DISCLAIMER_REGION_MISMATCH');
  assert.equal(hits[0].severity, 'High');
  assert.equal(hits[0].rulesetVersion, COMPLIANCE_RULESET_VERSION);
  assert.ok(/18\+,\s*UK residents only/i.test(hits[0].evidence_span));

  const correctedEu = 'Klarna financing available: 18+, EU residents only. Subject to local country approval.';
  assert.deepEqual(ruleDisclaimerRegionMismatch(correctedEu, 'eu', 'Product Brief'), []);

  // Mixed £ + € symbol leak
  const mixed = 'Free shipping over €99, or £79 equivalent in GBP.';
  const mixedHits = ruleDisclaimerRegionMismatch(mixed, 'eu', 'Website · Subheadline');
  assert.ok(mixedHits.some(h => h.rule_id === 'DISCLAIMER_REGION_MISMATCH'));
});

test('ruleAbsoluteClaims flags unattributed superlatives while sparing Frost & Sullivan dated citation and ordinals', () => {
  const unattributed = "World's No.1 wireless robotic lawn mower with 100% maintenance-free yards.";
  const hits = ruleAbsoluteClaims(unattributed, 'Product Brief');
  assert.equal(hits.length, 2);
  assert.ok(hits.every(h => h.rule_id === 'CLAIM_UNSUBSTANTIATED_ABSOLUTE' && h.severity === 'High'));

  const cited = "World's No.1 wireless robotic lawn mower brand (based on Frost & Sullivan global sales report, Jul 2024–Jun 2025).";
  assert.deepEqual(ruleAbsoluteClaims(cited, 'Website · Subheadline'), []);

  const neutral = 'On your first charge, choose the best slope mode for the first step in your garden.';
  assert.deepEqual(ruleAbsoluteClaims(neutral, 'Website · Product Benefits'), []);
});

test('ruleCurrencyAndNumberFormat and rulePriceConsistency detect foreign currency, locale drift, and brief mismatches', () => {
  const brief = 'Mammotion LUBA 3 AWD EU Store €1.999 MSRP, €99 free shipping.';
  const assetsMismatch = [
    {
      channel: 'Website' as const,
      sections: [
        { label: 'Hero Headline', text: 'LUBA 3 AWD Wire-Free Precision' },
        { label: 'Subheadline', text: 'Now starting at €1.499 with fast EU delivery.' },
        { label: 'CTA', text: 'Buy in £ or $ today' },
      ],
    },
  ];
  const priceHits = rulePriceConsistency(brief, assetsMismatch);
  assert.equal(priceHits.length, 1);
  assert.equal(priceHits[0].rule_id, 'PRICE_CONSISTENCY_MISMATCH');
  assert.equal(priceHits[0].evidence_span, '€1.499');

  const currencyHits = ruleCurrencyAndNumberFormat('$1,999 EU offer', 'eu', 'en', 'Website · CTA');
  assert.equal(currencyHits.length, 1);
  assert.equal(currencyHits[0].rule_id, 'CURRENCY_LOCALE_FORMAT');

  // Consistent €1,999 <-> €1.999 matches same numeric 1999 without PRICE_CONSISTENCY_MISMATCH
  const matchingAssets = [
    {
      channel: 'Website' as const,
      sections: [{ label: 'Subheadline', text: 'Starting at €1,999 with free shipping over €99.' }],
    },
  ];
  assert.deepEqual(rulePriceConsistency(brief, matchingAssets), []);
});

test('ruleMissingEuRequirements flags absent GPSR / safety disclosures and clears when both are present', () => {
  const missingHits = ruleMissingEuRequirements('LUBA 3 AWD EU store €1.999', [], 'eu');
  assert.equal(missingHits.length, 1);
  assert.equal(missingHits[0].rule_id, 'EU_GPSR_MISSING_DISCLOSURES');

  const complete = 'Includes local-language safety instructions and EU Responsible Person contact in Impressum.';
  assert.deepEqual(ruleMissingEuRequirements(complete, [], 'eu'), []);

  const fullRun = runDeterministicComplianceRules({
    marketId: 'eu',
    copyLanguage: 'en',
    briefText: "Mammotion LUBA 3 AWD (€1.999). World's No.1 robotic mower. Klarna: 18+, UK residents only.",
    assets: [],
  });
  assert.ok(fullRun.some(h => h.rule_id === 'DISCLAIMER_REGION_MISMATCH'));
  assert.ok(fullRun.some(h => h.rule_id === 'CLAIM_UNSUBSTANTIATED_ABSOLUTE'));
  assert.ok(fullRun.some(h => h.rule_id === 'EU_GPSR_MISSING_DISCLOSURES'));

  // Poster visual copy must ALSO be audited by deterministic rules (never bypasses)
  const visualRun = runDeterministicComplianceRules({
    marketId: 'eu',
    copyLanguage: 'en',
    briefText: 'Mammotion LUBA 3 AWD EU Store €1.999, EU Responsible Person, local-language safety instructions.',
    assets: [
      {
        channel: 'Instagram',
        sections: [{ label: 'Caption', text: 'Wire-free slope mowing at €1.999.' }],
        visual: {
          headline: "World's best robotic mower",
          benefits: ['Only €1.499 today'],
          cta: 'Klarna 18+, UK residents only',
        },
      },
    ],
  });
  assert.ok(visualRun.some(h => h.rule_id === 'CLAIM_UNSUBSTANTIATED_ABSOLUTE' && h.location === 'Instagram · Poster Visual'));
  assert.ok(visualRun.some(h => h.rule_id === 'PRICE_CONSISTENCY_MISMATCH' && h.location === 'Instagram · Poster Visual'));
  assert.ok(visualRun.some(h => h.rule_id === 'DISCLAIMER_REGION_MISMATCH' && h.location === 'Instagram · Poster Visual'));
});

test('generateComplianceChecklist extracts EU CRA/GDPR/GPSR/CE rules from live Zhihu snippets and exports MD/CSV', () => {
  const items = generateComplianceChecklist(
    'Smart Robotic Lawn Mower Wireless RTK',
    'European Union',
    [
      {
        title: '割草机器人出海欧洲：GPSR、CRA 网络弹性法案与 GDPR 实战清单',
        url: 'https://www.zhihu.com/question/888888/answer/999999',
        content: '出口欧盟带无线蓝牙和摄像头的智能割草机必须落实 CE marking、GPSR 欧代 Responsible Person，注意 CRA 24小时漏洞通报和 GDPR 隐私合规。',
      },
    ],
  );
  assert.ok(items.some(i => i.requirementName.includes('CE Marking')));
  assert.ok(items.some(i => i.requirementName.includes('GPSR')));
  assert.ok(items.some(i => i.requirementName.includes('Cyber Resilience Act')));
  assert.ok(items.some(i => i.requirementName.includes('GDPR')));

  const { exportChecklistToCSV, exportChecklistToMarkdown } = loadChecklistExporter();
  const md = exportChecklistToMarkdown(items, { productCategory: 'Robotic Mower', targetMarket: 'EU', completedIds: [items[0].id] });
  assert.ok(md.includes('- [x] Reviewed'));
  assert.ok(md.includes('**Trigger:**'));
  assert.ok(md.includes('Cyber Resilience Act'));
  assert.ok(md.includes('https://www.zhihu.com/question/888888/answer/999999'));

  const csv = exportChecklistToCSV(items, [items[0].id]);
  assert.ok(csv.includes('"Reviewed"'));
  assert.ok(csv.includes('"Yes"'));
  assert.ok(csv.includes('ID,Market,Category') || csv.includes('"ID","Market","Category"'));
});
