import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import messages from '../src/locales/messages.json' with { type: 'json' };
import updates from '../src/locales/interface-updates.json' with { type: 'json' };
import { localize } from '../src/lib/i18n.ts';
const catalog: Record<string, string[]> = { ...messages, ...updates };
const locales = ['de', 'fr', 'es', 'it', 'da', 'pt', 'ja', 'ko'] as const;
const placeholders = (text: string) => [...text.matchAll(/\{\d+\}/g)].map(m => m[0]).sort();
test('all interface messages have eight complete translations and matching placeholders', () => {
  for (const [key, values] of Object.entries(catalog)) {
    assert.equal(values.length, locales.length, key);
    values.forEach((value, column) => {
      assert.ok(value.trim(), key + ': ' + locales[column]);
      assert.deepEqual(placeholders(value), placeholders(key), key + ': ' + locales[column]);
    });
  }
});
test('literal and interpolated UI messages have translations across home and Studio', () => {
  const missing: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { walk(path); continue; }
      if (!path.endsWith('.tsx')) continue;
      const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && node.expression.getText(source) === 't') {
          const arg = node.arguments[0];
          const key = arg && ts.isStringLiteral(arg) ? arg.text : arg && ts.isTemplateExpression(arg)
            ? arg.head.text + arg.templateSpans.map((span, i) => '{' + i + '}' + span.literal.text).join('') : undefined;
          if (key && !catalog[key]) missing.push(path + ': ' + key);
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
  };
  walk(fileURLToPath(new URL('../src/components', import.meta.url)));
  assert.deepEqual(missing, []);
});
test('new home, globe and Studio messages resolve for every interface language', () => {
  for (const locale of locales) {
    assert.notEqual(localize(locale, 'More than translation.'), 'More than translation.');
    assert.notEqual(localize(locale, 'Drag the globe to explore'), 'Drag the globe to explore');
    assert.notEqual(localize(locale, 'No editable sections available for this channel.'), 'No editable sections available for this channel.');
    assert.ok(!localize(locale, 'Remove {0}', undefined, ['SOURCE']).includes('{0}'));
    assert.ok(localize(locale, 'Remove SOURCE').includes('SOURCE'));
  }
  assert.equal(localize('zh', 'More than translation.', '不止翻译。'), '不止翻译。');
  assert.equal(localize('en', 'More than translation.', '不止翻译。'), 'More than translation.');
  assert.equal(localize('ja', 'User-authored product name'), 'User-authored product name');
});
