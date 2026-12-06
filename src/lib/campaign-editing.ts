import type { Channel, ConsumerFeedback, PlatformAsset } from '../domain/types';

export function draftFeedbackStatus(
  feedback: readonly Pick<ConsumerFeedback, 'testedChannel' | 'testedSnapshotKey'>[],
  channel: Channel,
  snapshotKey: string,
) {
  if (!feedback.length) return 'untested';
  if (feedback.some(item => item.testedChannel && item.testedChannel !== channel)) return 'other-channel';
  return snapshotKey && feedback.every(item => item.testedChannel === channel && item.testedSnapshotKey === snapshotKey)
    ? 'current' : 'stale';
}

/** Keep the website's exported poster and editable fields in the same draft. */
export function editAssetSection(asset: PlatformAsset, index: number, text: string): PlatformAsset {
  const sections = asset.sections.map((section, i) => i === index ? { ...section, text } : section);
  if (asset.channel !== 'Website' || !asset.visual) return { ...asset, sections };
  const value = (label: string, fallback: string) => sections.find(section => section.label === label)?.text ?? fallback;
  return {
    ...asset, sections,
    visual: {
      headline: value('Hero Headline', asset.visual.headline),
      benefits: value('Product Benefits', asset.visual.benefits.join('\n')).split(/\n|;|•/).map(line => line.trim().replace(/^[-*]\s*/, '')).filter(Boolean),
      cta: value('CTA', asset.visual.cta),
    },
  };
}

export function assetFingerprint(asset: PlatformAsset): string {
  return JSON.stringify({ sections: asset.sections, visual: asset.visual });
}
