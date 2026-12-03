import type { CopilotEdit, PlatformAsset } from '../domain/types';
import { editAssetSection } from './campaign-editing';

export function previewCopyEdits(asset: PlatformAsset, edits: CopilotEdit[]): PlatformAsset {
  return edits.reduce((draft, edit) => {
    const index = draft.sections.findIndex(section => section.label === edit.label);
    return index < 0 ? draft : editAssetSection(draft, index, edit.newText);
  }, asset);
}

export function copyDirections(asset: PlatformAsset) {
  const lengthy = asset.sections.some(section => section.text.length > 280);
  return [
    { id: 'casual', en: 'More conversational', zh: '更自然口语化', whyEn: `Make the ${asset.channel} opening sound like a person speaking.`, whyZh: `让 ${asset.channel} 开头更像真实交流。`, instruction: 'Make the opening more conversational and natural. Preserve product facts, measurements and claims.' },
    { id: 'premium', en: 'More premium', zh: '更克制、有质感', whyEn: 'Reduce hype; use calm, confident language.', whyZh: '减少夸张促销，以克制表达提升质感。', instruction: 'Use a restrained premium tone. Remove hype without inventing benefits, prices or certifications.' },
    lengthy
      ? { id: 'concise', en: 'Shorter and clearer', zh: '更简洁清晰', whyEn: 'This draft has long sections; make it easier to scan.', whyZh: '当前存在较长段落，优先提炼核心信息。', instruction: 'Shorten long passages for scanning while preserving all essential product facts. Explain what you removed.' }
      : { id: 'specific', en: 'More concrete', zh: '更具体可信', whyEn: 'Connect existing product details to an everyday use case.', whyZh: '将已有商品信息与日常使用场景连接。', instruction: 'Make the copy more concrete using only details already provided. Do not add specifications or promises.' },
  ];
}
