import type {
  CommunitySignalCategory,
  CommunitySignalTier,
  ZhihuLivedContext,
} from './types';

const ZHIHU_PAIN_RE =
  /踩坑|避坑|缺点|劝退|吐槽|后悔|翻车|故障|虚标|发烫|发热|断连|退货|难用|吃灰|噪音|漏水|差评|售后|损坏|失灵|卡顿|掉电|痛点|顾虑|麻烦/;
const ZHIHU_LIVED_RE =
  /实测|亲测|自用|用了.{0,6}(?:个月|年|周|天)|通勤|出差|露营|登机|候机|安检|过冬|冬季|湿草|陡坡|日常使用|体验下来|体会|搬砖|租房/;
const ZHIHU_COMPETITOR_RE = /对比|评测|横评|替代|竞品|选哪个|优缺点|\bvs\b/i;
const ZHIHU_COMPLIANCE_RE =
  /认证|法规|合规|封号|下架|扣货|申诉|欧代|2023\/1230|\bgpsr\b|\bce\b|\bul\b|\bfcc\b|\bfda\b|\bvat\b|清关|禁忌|红线|广告法|检测报告|申报|税号|禁售/i;
const ZHIHU_PR_NOISE_RE =
  /年复合增长|\bcagr\b|市场规模|黄金赛道|赛道爆发|联手.{0,12}零售商|战略合作|融资|上市|\bipo\b|财报|行业报告|白皮书|市占率|重新定义了它|排行榜|实力推荐|榜单|前瞻研究|出货量同比/i;

export function classifyZhihuSignal(input: {
  title: string;
  fullText: string;
  contentType?: string;
  livedContext?: ZhihuLivedContext;
}): {
  signalTier: CommunitySignalTier;
  signalCategories: CommunitySignalCategory[];
  isPrNoise: boolean;
} {
  const corpus = `${input.title} ${input.fullText}`;
  const categories: CommunitySignalCategory[] = [];

  if (ZHIHU_PAIN_RE.test(corpus)) categories.push('pain');
  if (input.livedContext || ZHIHU_LIVED_RE.test(corpus) || (input.contentType === 'Answer' && /我买|我用|自己用|体验|建议/.test(corpus))) {
    categories.push('lived_scene');
  }
  if (ZHIHU_COMPETITOR_RE.test(corpus)) categories.push('competitor');
  if (ZHIHU_COMPLIANCE_RE.test(corpus)) categories.push('compliance');

  const isPrNoise = ZHIHU_PR_NOISE_RE.test(corpus);
  const hasStrongUserSignal =
    categories.includes('pain') || categories.includes('lived_scene') || categories.includes('compliance');

  const signalTier: CommunitySignalTier =
    categories.length > 0 && !(isPrNoise && !hasStrongUserSignal) ? 'actionable' : 'background';

  return { signalTier, signalCategories: categories, isPrNoise };
}

export function extractBriefFacts(description: string): string[] {
  const text = description.trim();
  if (!text) return [];
  const matches = text.match(
    /(?:[$€£¥]?\d+(?:[.,]\d+)?\s*(?:mAh|Wh|W|V|A|Hz|GHz|dB|g|kg|oz|lb|mm|cm|in|ft|m|%|h|hrs|hours|min|bar|mbar|°F|°C|nm|IPX?\d+)?\b|Tri-Fusion|LiDAR|RTK|NetRTK|AWD|GaN|PD\s*3\.[01]|USB-C)/gi,
  );
  if (!matches) return [];
  const unique: string[] = [];
  for (const m of matches) {
    const clean = m.trim();
    if (clean.length < 2) continue;
    if (!unique.some(u => u.toLowerCase() === clean.toLowerCase())) {
      unique.push(clean);
    }
    if (unique.length >= 5) break;
  }
  return unique;
}
