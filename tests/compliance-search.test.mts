import { test } from 'node:test';
import assert from 'node:assert/strict';
import { complianceSearchOutcome } from '../src/lib/compliance-search.ts';
import { generateComplianceChecklist } from '../src/domain/compliance-checklist.ts';

test('a live search with no extractable requirements reports no match', () => {
  const requirements = generateComplianceChecklist('Power bank', 'European Union', [{
    title: 'General discussion', content: 'Owners compare colours and daily routines.',
    url: 'https://www.zhihu.com/question/123456789/answer/987654321',
  }]);
  assert.equal(requirements.length, 0);
  assert.equal(complianceSearchOutcome({ source: 'live' }, requirements.length), 'empty');
});

test('provider failures and fallback guides cannot be reported as successful search results', () => {
  assert.equal(complianceSearchOutcome(undefined, 0), 'unavailable');
  assert.equal(complianceSearchOutcome({ source: 'fallback', degradedReason: 'quota' }, 3), 'unavailable');
  assert.equal(complianceSearchOutcome({ source: 'fallback', degradedReason: 'empty' }, 0), 'empty');
});

test('verified live results with extracted requirements report a checklist update', () => {
  assert.equal(complianceSearchOutcome({ source: 'live' }, 2), 'found');
});
