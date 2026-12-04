import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

/**
 * The multi-locale modules are unit-tested in locale-plan/brand-glossary.
 * These checks guard the wiring itself: a refactor that leaves the panel
 * unmounted or routes generation back through the single-locale call would
 * silently drop every language except the primary one.
 */

const studioPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../src/components/studio.tsx',
);
const studio = readFileSync(studioPath, 'utf8');

function sourceFile() {
  return ts.createSourceFile(studioPath, studio, ts.ScriptTarget.Latest, true);
}

function calledIdentifiers(): Set<string> {
  const source = sourceFile();
  const names = new Set<string>();
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      names.add(node.expression.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return names;
}

function renderedComponents(): Set<string> {
  const source = sourceFile();
  const names = new Set<string>();
  function visit(node: ts.Node) {
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      const tag = node.tagName.getText(source);
      if (/^[A-Z]/.test(tag)) names.add(tag);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return names;
}

test('generation routes through the locale fan-out, not the single-locale call', () => {
  const calls = calledIdentifiers();
  assert.ok(calls.has('fanoutLocales'), 'studio must call fanoutLocales');
  assert.ok(
    !calls.has('runGetRunChannels'),
    'runGetRunChannels must only be reached via fanoutLocales so every locale is generated',
  );
});

test('the locale panel is actually mounted in the brief', () => {
  assert.ok(renderedComponents().has('LocalePanel'), 'LocalePanel must be rendered');
});

test('per-locale status is computed for the panel', () => {
  assert.ok(calledIdentifiers().has('localeStatus'), 'studio must feed localeStatus into the panel');
});

test('the primary target locale stays in sync with the campaign language', () => {
  // Both directions must exist: panel -> campaignLanguage, selector -> targetLocales.
  assert.match(studio, /onTargetLocales[\s\S]{0,400}campaignLanguage\.set/);
  assert.match(studio, /onCopyLanguage[\s\S]{0,400}setTargetLocales/);
});

test('a failed locale does not clear already generated copy', () => {
  // The fallback must be gated on the primary locale only.
  assert.match(studio, /primaryAssets\?\.length/);
  assert.match(studio, /setLocaleFailed\(fanout\.failed\)/);
});

test('glossary violations from the fan-out reach the panel', () => {
  assert.match(studio, /setLocaleViolations\(fanout\.violations\)/);
  assert.match(studio, /violations=\{localeViolations\}/);
});
