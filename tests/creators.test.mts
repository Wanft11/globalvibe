import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalCreatorProfile, stageAfterDraft, newCreator, mergeCreators, parseCreatorCsv, outreachMailto, parseStoredCreators, fitEvidence, outreachTemplate } from '../src/domain/creators.ts';

const creator = () => newCreator({ name: 'Test creator', profileUrl: 'https://instagram.com/test_creator/?utm_source=test', email: 'collab@example.com', category: 'skincare', evidence: 'Skincare product demonstrations', market: 'United States' });

test('only supported profile URLs become creator records', () => {
  assert.equal(canonicalCreatorProfile('javascript:alert(1)'), null);
  assert.equal(canonicalCreatorProfile('https://instagram.com.evil.example/name/'), null);
  assert.equal(canonicalCreatorProfile('https://www.instagram.com/reel/'), null);
  assert.equal(canonicalCreatorProfile('https://www.tiktok.com/@name/video/123'), null);
  assert.equal(canonicalCreatorProfile('https://user:pass@www.instagram.com/name/'), null);
  assert.equal(creator().profileUrl, 'https://www.instagram.com/test_creator/');
  assert.equal(canonicalCreatorProfile('https://youtube.com/@creator')?.platform, 'YouTube');
});

test('CSV handles quoted commas, multiline evidence, rejects invalid rows and preserves contacts', () => {
  const csv = 'name,profile_url,business_email,content_evidence\n"Creator, A",https://www.instagram.com/test_creator/,collab@example.com,"Skincare, demos\nand routines"\nBad,https://evil.example/name,bad-email,no';
  const result = parseCreatorCsv(csv);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].name, 'Creator, A');
  assert.equal(result.records[0].evidence, 'Skincare, demos\nand routines');
  assert.equal(result.errors.length, 1);
  assert.throws(() => parseCreatorCsv('name,profile_url\n"Unclosed'));
});

test('duplicate imports do not overwrite campaign stages, drafts or notes', () => {
  const original = { ...creator(), stage: 'Replied' as const, body: 'Reviewed draft', notes: 'Actual reply received' };
  const merged = mergeCreators([original], [creator(), creator()]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].stage, 'Replied');
  assert.equal(merged[0].body, 'Reviewed draft');
});

test('email handoff encodes content and cannot contact fictional samples or invalid email', () => {
  const record = { ...creator(), subject: 'Hello\r\nBcc: other@example.com', body: 'Terms & questions?\nNothing sent.' };
  const uri = outreachMailto(record)!;
  assert.ok(uri.startsWith('mailto:'));
  assert.ok(uri.includes('%26'));
  assert.ok(!decodeURIComponent(uri.split('&body=')[0]).includes('\r\n'));
  assert.equal(outreachMailto({ ...record, source: 'sample' }), null);
  assert.equal(outreachMailto({ ...record, email: 'invalid' }), null);
  assert.equal(record.stage, 'Discovered');
});

test('saved collaboration data round-trips and does not imply audience verification', () => {
  const record = creator();
  const brief = { merchant: 'Merchant A', budget: '', objective: 'Awareness', deliverables: 'One demonstration' };
  const restored = parseStoredCreators(JSON.stringify({ brief, records: [record] }));
  assert.equal(restored?.records[0].id, record.id);
  assert.equal(parseStoredCreators('invalid'), null);
  assert.equal(fitEvidence(record, 'skincare', 'United States').unknownAudience, true);
  assert.deepEqual(fitEvidence(record, 'skincare', 'United States').matchedTerms, ['skincare']);
  const draft = outreachTemplate(record, brief, 'Facial wand', 'United States');
  assert.ok(draft.body.includes('rate card'));
  assert.ok(!draft.body.includes('USD'));
});

test('redrafting never regresses a contacted or agreed collaboration', () => {
  assert.equal(stageAfterDraft('Shortlisted'), 'Drafted');
  assert.equal(stageAfterDraft('Contacted'), 'Contacted');
  assert.equal(stageAfterDraft('Agreed'), 'Agreed');
  assert.equal(stageAfterDraft('Delivered'), 'Delivered');
});
