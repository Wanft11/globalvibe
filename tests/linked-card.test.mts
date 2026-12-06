import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const moduleRecord = { exports: {} as { LinkedCard?: ComponentType<Record<string, unknown>> } };
const code = ts.transpileModule(readFileSync(new URL('../src/components/linked-card.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function('require', 'module', 'exports', code)(require, moduleRecord, moduleRecord.exports);
const LinkedCard = moduleRecord.exports.LinkedCard!;

test('the primary source is a native accessible link, separate from secondary actions', () => {
  const html = renderToStaticMarkup(createElement(LinkedCard, {
    href: 'https://www.zhihu.com/question/123', linkLabel: 'Buyer experience', className: 'zhihu-card',
  }, [createElement('button', { key: 'button', type: 'button' }, 'Shortlist'),
      createElement('a', { key: 'other', href: 'https://www.reddit.com/r/example' }, 'Other source')]));
  assert.match(html, /class="zhihu-card linked-card"/);
  assert.match(html, /class="card-surface-link" href="https:\/\/www.zhihu.com\/question\/123" target="_blank" rel="noopener noreferrer" aria-label="Buyer experience"/);
  assert.match(html, /<\/a><button type="button">Shortlist<\/button><a href="https:\/\/www.reddit.com/);
  assert.doesNotMatch(html, /<article[^>]+(?:role="link"|tabindex|onclick)/);
});

test('cards without a source are not presented as links', () => {
  const html = renderToStaticMarkup(createElement(LinkedCard, { linkLabel: 'No source' }, 'Unverified hypothesis'));
  assert.doesNotMatch(html, /card-surface-link|linked-card|href=/);
  assert.match(html, /Unverified hypothesis/);
});

test('list cards preserve list semantics, checkboxes and expandable evidence', () => {
  const html = renderToStaticMarkup(createElement(LinkedCard, {
    as: 'li', id: 'source-card', href: 'https://www.zhihu.com/question/123', linkLabel: 'Source',
  }, [createElement('label', { key: 'check' }, createElement('input', { type: 'checkbox' }), 'Reviewed'),
      createElement('details', { key: 'details' }, createElement('summary', null, 'Evidence'), 'Details')]));
  assert.match(html, /^<li id="source-card"/);
  assert.match(html, /<\/a><label><input type="checkbox"\/>Reviewed<\/label><details><summary>Evidence<\/summary>Details<\/details>/);
});
