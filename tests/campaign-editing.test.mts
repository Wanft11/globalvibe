import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editAssetSection, assetFingerprint } from '../src/lib/campaign-editing.ts';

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
