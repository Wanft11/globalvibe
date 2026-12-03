import type { CulturalRisk } from '@/domain/types';

const MIDDLE_EAST_MARKET_RE = /middle\s*east|中东|saudi|uae|dubai|qatar|kuwait|oman|bahrain|mena|arab|gulf|沙特|阿联酋|迪拜|卡塔尔/i;
const PORCINE_MATERIAL_RE = /(?:野)?猪[鬃毛皮]|(?:\b(?:wild\s+)?boar|\bpig|\bporcine)[-\s]+(?:bristles?|hair|leather)\b/gi;
const EXCLUDED_MATERIAL_RE = /(?:不含|未使用|不使用|非|没有|无|\b(?:no|non|without))[-\s]*$/i;
const ALCOHOL_IMAGERY_RE = /香槟|微醺|鸡尾酒|酒杯|\b(?:champagne|cocktails?|tipsy|wine)\b/i;

export function isMiddleEastMarket(market: string): boolean {
  return MIDDLE_EAST_MARKET_RE.test(market);
}

export function flagMiddleEastMaterial(risks: CulturalRisk[], description: string, market: string): CulturalRisk[] {
  if (!isMiddleEastMarket(market)) return risks;
  const material = [...description.matchAll(PORCINE_MATERIAL_RE)].find(
    match => !EXCLUDED_MATERIAL_RE.test(description.slice(Math.max(0, match.index - 24), match.index)),
  )?.[0];
  if (!material) return risks;
  const imagery = description.match(ALCOHOL_IMAGERY_RE)?.[0];
  return risks.map(risk => risk.dimension === 'Cultural Sensitivity' ? {
    ...risk,
    level: 'High',
    original: [material, imagery].filter(Boolean).join(' / '),
    explanation: imagery
      ? 'Porcine materials and alcohol imagery may be sensitive to buyers. Verify suitability for the specific destination.'
      : 'Porcine materials may be sensitive to buyers in this market. Verify suitability for the specific destination.',
    explanationZh: imagery
      ? '猪源材质与酒类意象可能影响买家接受度，需按具体目的地核实。'
      : '猪源材质可能影响目标买家的接受度，需按具体目的地核实。',
    recommendation: 'Disclose the actual material and verify destination requirements. Consider a separately verified non-porcine variant.',
    recommendationZh: '如实标注材质，核对目的地要求。可评估另有实证的非猪源版本。',
  } : risk);
}
