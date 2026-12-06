import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editAssetSection, assetFingerprint, draftFeedbackStatus } from '../src/lib/campaign-editing.ts';
import { buildGenericAssets } from '../src/domain/mock-data.ts';

const website = {
  channel: 'Website' as const,
  sections: [
    { label: 'Hero Headline', text: 'Original headline' },
    { label: 'Subheadline', text: 'Original description' },
    { label: 'Product Benefits', text: 'Lightweight\nPortable' },
    { label: 'CTA', text: 'Explore' },
  ],
  visual: { headline: 'Original headline', benefits: ['Lightweight', 'Portable'], cta: 'Explore' },
};

test('website changes reach the poster/export data without mutating the original', () => {
  let edited = editAssetSection(website, 0, 'Revised headline');
  edited = editAssetSection(edited, 2, '• Benefit one\n- Benefit two');
  edited = editAssetSection(edited, 3, 'See the routine');
  assert.deepEqual(edited.visual, { headline: 'Revised headline', benefits: ['Benefit one', 'Benefit two'], cta: 'See the routine' });
  assert.equal(edited.sections[0].text, 'Revised headline');
  assert.equal(website.visual.headline, 'Original headline');
  assert.equal(website.sections[0].text, 'Original headline');
});

test('editing a social caption keeps the independently authored artwork intact', () => {
  const instagram = { ...website, channel: 'Instagram' as const, sections: [{ label: 'Caption', text: 'Old caption' }] };
  const edited = editAssetSection(instagram, 0, 'New caption');
  assert.equal(edited.sections[0].text, 'New caption');
  assert.deepEqual(edited.visual, instagram.visual);
});

test('audience/copilot snapshot changes for both text edits and artwork-only edits', () => {
  const baseline = assetFingerprint(website);
  assert.notEqual(assetFingerprint(editAssetSection(website, 1, 'New subheading')), baseline);
  assert.notEqual(assetFingerprint({ ...website, visual: { ...website.visual, headline: 'Artwork only' } }), baseline);
  assert.equal(assetFingerprint(structuredClone(website)), baseline);
});

test('only feedback for the current channel and exact draft is eligible', () => {
  const tested = [{ testedChannel: 'TikTok', testedSnapshotKey: 'v1-tiktok' }] as const;
  assert.equal(draftFeedbackStatus(tested, 'TikTok', 'v1-tiktok'), 'current');
  assert.equal(draftFeedbackStatus(tested, 'Website', 'v1-website'), 'other-channel');
  assert.equal(draftFeedbackStatus(tested, 'TikTok', 'v1-edited'), 'stale');
  assert.equal(draftFeedbackStatus([...tested, {}], 'TikTok', 'v1-tiktok'), 'stale');
  assert.equal(draftFeedbackStatus([], 'TikTok', 'v1-tiktok'), 'untested');
});

test('each simulated channel draft retains the brief facts, including negative facts', () => {
  const details = ['普通双口 USB-C 桌面充电器', '单口最高 65W', '盒内包含充电器和说明书', '不含充电线'];
  const points = details.map((detail, index) => ({
    id: String(index), original: detail, literal: detail, localized: detail, highlight: '', reason: '', reasonZh: '',
  }));
  const assets = buildGenericAssets({ name: 'USB-C charger', attributes: [], source: 'text' }, points);
  for (const asset of assets) {
    const copy = asset.sections.map(section => section.text).join('\n');
    for (const detail of details) assert.ok(copy.includes(detail), `${asset.channel}: ${detail}`);
  }
});
