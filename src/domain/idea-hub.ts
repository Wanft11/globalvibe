import type {
  CommunitySourceEvidence,
  IdeaHubPack,
  MarketingIdeaCard,
  ProductInsightCard,
  ZhihuInsightPack,
} from './types';

function resolveSeasonalWindow(nowDate: Date, marketId: string): { labelEn: string; labelZh: string } {
  const month = nowDate.getUTCMonth() + 1;
  if (month === 11) {
    return {
      labelEn: 'Black Friday & Gift Buying',
      labelZh: '黑五与年终礼赠季',
    };
  }
  if (month === 12) {
    return marketId === 'eu' || marketId === 'uk' || marketId === 'us'
      ? {
          labelEn: 'Holiday Gifting & Winter Storage',
          labelZh: '圣诞新年礼赠 / 冬季收纳期',
        }
      : {
          labelEn: 'Year-End Travel & Gifting',
          labelZh: '年末出行与礼赠场景',
        };
  }
  if (month >= 3 && month <= 5) {
    return { labelEn: 'Spring Outdoor & Reset', labelZh: '春季户外与焕新季' };
  }
  if (month >= 6 && month <= 8) {
    return { labelEn: 'Summer Travel Peak', labelZh: '暑期出行高峰' };
  }
  return { labelEn: 'Back-to-Routine / Everyday Upgrade', labelZh: '日常换季升级节点' };
}

function extractVerifiedFacts(description = ''): string[] {
  const matches = description.match(
    /(?:[$€£¥]?\d+(?:[.,]\d+)?\s*(?:mAh|Wh|W|V|A|Hz|GHz|dB|g|kg|oz|lb|mm|cm|in|ft|m|%|h|hrs|hours|min|bar|mbar|°F|°C|nm|IPX?\d+)?\b|Tri-Fusion|LiDAR|RTK|NetRTK|AWD|GaN|PD\s*3\.[01]|USB-C)/gi,
  );
  if (!matches) return [];
  const out: string[] = [];
  for (const m of matches) {
    const clean = m.trim();
    if (clean.length >= 2 && !out.some(x => x.toLowerCase() === clean.toLowerCase())) {
      out.push(clean);
    }
    if (out.length >= 4) break;
  }
  return out;
}

function toCommunityEvidence(zhihuInsights?: ZhihuInsightPack): CommunitySourceEvidence[] {
  const isLive = zhihuInsights?.source === 'live';
  const items = zhihuInsights?.items ?? [];

  return (isLive ? items : items.slice(0, 1)).map(item => ({
    id: item.id,
    platform: 'zhihu',
    title: item.title,
    author: item.author || (isLive ? '知乎出海答主' : 'Built-in guide'),
    url: item.url,
    snippet: isLive ? item.livedContext?.snippet || item.excerpt : item.excerpt,
    isLive,
    ...(isLive ? {
      signalTier: item.signalTier ?? 'actionable',
      hasLivedContext: Boolean(item.livedContext),
      ...(item.proofToken ? { proofToken: item.proofToken } : {}),
    } : {}),
  }));
}

interface FrictionRule {
  pattern: RegExp;
  painTitle: string;
  painTitleZh: string;
  pmOpportunity: string;
  pmOpportunityZh: string;
  priority: 'P0' | 'P1';
}

const FRICTION_RULES: FrictionRule[] = [
  {
    pattern: /重绘地图|地图重置|地图丢失|\b(?:remap(?:ping)?|(?:lost|reset) (?:map|zones?))\b/i,
    painTitle: 'Map or zone loss',
    painTitleZh: '地图或分区丢失',
    pmOpportunity:
      'Reproduce the map loss and test restoring the saved map and zones.',
    pmOpportunityZh:
      '复现地图丢失的问题，并验证已保存的地图和分区能否恢复。',
    priority: 'P0',
  },
  {
    pattern: /线材折损|接口松动|线材断裂|(?:自带线|内置线).{0,16}(?:坏|断|松|磨|折)|\b(?:cables?|cords?|ports?)\b.{0,28}\b(?:loose|broke|break|fray|wear)\b/i,
    painTitle: 'Skepticism around built-in cable durability & single-point failure',
    painTitleZh: '海外买家担心自带线材易折损导致整机报废',
    pmOpportunity:
      'Publish bend-cycle test counts or design a replaceable braided USB-C tether instead of permanently potted cables.',
    pmOpportunityZh:
      '公开接口/自带线弯折测试次数，或采用可更换编织短线槽位，消除“一根线坏掉整台充电宝报废”顾虑。',
    priority: 'P0',
  },
  {
    pattern: /(?:磁吸|磁环).{0,20}(?:掉|滑|松|对不准|不稳)|\b(?:magnetic|magsafe)\b.{0,32}\b(?:slips?|slipping|misaligned|loose)\b/i,
    painTitle: 'Magnetic attachment slippage & alignment efficiency concerns',
    painTitleZh: '磁吸贴合稳固度与充电效率对齐顾虑',
    pmOpportunity:
      'Include thin magnetic ring alignment guide + state exact N-force retention & thermal pad clearance on spec cards.',
    pmOpportunityZh:
      '包装附带磁吸定位环，并在详情页明确标出磁吸拉力规格与温控间距。',
    priority: 'P1',
  },
  {
    pattern: /登机|航司|安检|托运|上飞机|\b(?:airline|tsa|carry-?on)\b/i,
    painTitle: 'Questions about carrying the product on flights',
    painTitleZh: '随身登机条件待确认',
    pmOpportunity:
      'Check the product label and current requirements of the carrier and regulator.',
    pmOpportunityZh:
      '核对商品标签、对应航司和监管机构的现行要求。',
    priority: 'P0',
  },
  {
    pattern: /掉速|掉电|过热|发烫|衰减|鼓包|充不了几次|续航(?:短|差|变短|不足)|\b(?:overheat\w*|battery drain|short battery life|charging slowdown|swollen battery)\b/i,
    painTitle: 'Reported charging, runtime or heat concerns',
    painTitleZh: '使用中反馈的充电、续航或发热问题',
    pmOpportunity:
      'Reproduce the reported issue. Record the device, test conditions and measurements before updating the specs.',
    pmOpportunityZh:
      '先复现原文报告的问题，记录设备、实测条件与结果，再决定是否更新商品规格说明。',
    priority: 'P1',
  },
  {
    pattern: /专用凝胶|凝胶耗材|凝胶.{0,10}(?:贵|粘|不兼容)|\b(?:proprietary|required) gel\b/i,
    painTitle: 'Questions about required gel',
    painTitleZh: '专用凝胶的使用条件待确认',
    pmOpportunity:
      'Verify compatible consumables and document when a dedicated gel is needed.',
    pmOpportunityZh:
      '验证兼容耗材，并明确什么情况下需要专用凝胶。',
    priority: 'P0',
  },
  {
    pattern: /(?:咖啡机|粉碗|滤篮).{0,26}(?:难洗|清洗麻烦|难清洗)|\b(?:espresso|brew) (?:basket|filter)\b.{0,30}\b(?:clean(?:ing)?|rinse)\b/i,
    painTitle: 'Coffee equipment cleaning friction',
    painTitleZh: '咖啡设备清洗不便',
    pmOpportunity:
      'Reproduce the reported cleaning difficulty and document how to clean the affected part.',
    pmOpportunityZh:
      '复现原文提到的清洗困难，并记录如何清洗对应部件。',
    priority: 'P1',
  },
  {
    pattern: /认证|\bce\b|2023\/1230|\bul\b|\bfcc\b|\bgpsr\b|法规|合规|扣货/i,
    painTitle: 'Regional compliance questions to verify',
    painTitleZh: '需要核对适用地区的合规线索',
    pmOpportunity:
      'Use the product category and target market to verify applicable requirements with the official authority or platform.',
    pmOpportunityZh:
      '按商品类别和目标市场，向官方机构或平台核对原文提到的适用要求。',
    priority: 'P0',
  },
];

function extractInsightsFromEvidence(
  sources: CommunitySourceEvidence[],
  productName: string,
  backgroundOnly = false,
): ProductInsightCard[] {
  const insights: ProductInsightCard[] = [];
  const usedRuleIndices = new Set<number>();
  const liveSources = sources.filter(s => s.isLive && s.signalTier !== 'background');

  for (const src of liveSources) {
    const idx = FRICTION_RULES.findIndex((rule, i) => !usedRuleIndices.has(i) && rule.pattern.test(src.snippet));
    if (idx >= 0) {
      usedRuleIndices.add(idx);
      const rule = FRICTION_RULES[idx];
      insights.push({
        id: `pm-insight-${insights.length + 1}`,
        painTitle: rule.painTitle,
        painTitleZh: rule.painTitleZh,
        userFriction: `Zhihu signal ("${src.title}"): ${src.snippet}`,
        userFrictionZh: `知乎一线经验（《${src.title}》）：${src.snippet}`,
        pmOpportunity: rule.pmOpportunity,
        pmOpportunityZh: rule.pmOpportunityZh,
        priority: rule.priority,
        evidenceSources: [src],
      });
    }
    if (insights.length >= 3) break;
  }

  // If live posts exist but didn't hit predefined patterns, derive grounded pain cards from those live posts only
  if (insights.length < 2) {
    for (const src of liveSources) {
      if (insights.some(it => it.evidenceSources.some(e => e.id === src.id))) continue;
      insights.push({
        id: `pm-insight-${insights.length + 1}`,
        painTitle: `Buyer friction observed around ${productName}: "${src.title.slice(0, 68)}"`,
        painTitleZh: `围绕 ${productName} 的真实一线痛点：《${src.title.slice(0, 42)}》`,
        userFriction: src.snippet,
        userFrictionZh: src.snippet,
        pmOpportunity:
          'Validate this live thread with product/hardware engineering and reflect the solution in next-gen spec cards and onboarding.',
        pmOpportunityZh:
          '将此真实帖子反馈给产品经理与研发团队核实，纳入下一代固件/硬件优化或开箱指引卡片。',
        priority: insights.length === 0 ? 'P0' : 'P1',
        evidenceSources: [src],
      });
      if (insights.length >= 2) break;
    }
  }

  if (insights.length === 0) {
    insights.push({
      id: 'pm-insight-fallback-1',
      painTitle: backgroundOnly
        ? `Only industry background posts matched ${productName} (0 buyer pain signals excluded from copy)`
        : `Live buyer threads unavailable — inspect ${productName} community discussions before logging PM specs`,
      painTitleZh: backgroundOnly
        ? `本轮仅命中行业背景新闻（0 条痛点信号，已隔离不注入文案）— 建议换痛点词重搜`
        : `暂未取得 ${productName} 的实时用户痛点原帖`,
      userFriction:
        backgroundOnly
          ? 'Returned threads look like industry market reports or shipping chatter with no concrete buyer objections.'
          : sources[0]?.snippet ||
            'Live community feeds are currently in fallback mode; no real user complaints have been fetched for this run.',
      userFrictionZh:
        backgroundOnly
          ? '已返回内容主要为市场规模新闻或物流动态，未包含可供改写或研发参考的买家痛点。'
          : sources[0]?.snippet ||
            '当前社区数据源处于兜底检索模式，尚未抓回可核验的真实消费者吐槽或故障原帖。',
      pmOpportunity: backgroundOnly
        ? 'Try a more specific search in Zhihu recommendations before exporting an R&D brief.'
        : 'Retry the search in Zhihu recommendations and verify the original posts before sharing an R&D brief.',
      pmOpportunityZh: backgroundOnly
        ? '请在知乎推荐中换用更具体的痛点词，再导出研发简报。'
        : '请在知乎推荐中重试检索，核对原帖后再提交研发简报。',
      priority: 'P1',
      evidenceSources: sources.slice(0, 2),
    });
  }

  return insights.slice(0, 3);
}

export function buildIdeaHubPack(opts: {
  productName: string;
  description?: string;
  marketId: string;
  marketName: string;
  zhihuInsights?: ZhihuInsightPack;
  nowDate?: Date;
}): IdeaHubPack {
  const seasonal = resolveSeasonalWindow(opts.nowDate ?? new Date(), opts.marketId);
  const briefFacts = extractVerifiedFacts(opts.description);
  const factNoteEn = briefFacts.length ? ` Pair directly with specs from the product brief (${briefFacts.slice(0, 3).join(', ')}).` : '';
  const factNoteZh = briefFacts.length ? ` 搭配商品简报参数（${briefFacts.slice(0, 3).join('、')}）直接回应质疑。` : '';
  const evidence = toCommunityEvidence(opts.zhihuInsights);
  const liveSources = evidence.filter(source => source.isLive);
  const actionable = liveSources.filter(source => source.signalTier !== 'background');
  const zhihuPainLead = actionable.find(source => source.hasLivedContext) ?? actionable[0];
  const leadZhihu = zhihuPainLead ?? evidence.find(source => !source.isLive);
  const seasonalLead = actionable.find(source => source !== zhihuPainLead) ?? zhihuPainLead;
  const matchedRule = zhihuPainLead
    ? FRICTION_RULES.find(rule => rule.pattern.test(zhihuPainLead.snippet))
    : undefined;

  const zhihuAngleEn = zhihuPainLead?.hasLivedContext ? 'firsthand experience from a Zhihu contributor' : 'a pain point reported by a Zhihu contributor';
  const zhihuAngleZh = zhihuPainLead?.hasLivedContext ? '知乎在地答主的亲历吐槽' : '知乎答主反馈的实际痛点';

  const marketingIdeas: MarketingIdeaCard[] = [
    {
      id: 'idea-pain-flip',
      angleTag: 'Anti-Hype Pain Flip',
      angleTagZh: '反硬广 · 痛点反转切入',
      title: zhihuPainLead
        ? `Open in 3 seconds with ${zhihuAngleEn} (“${zhihuPainLead.title}”)`
        : 'Explore a relatable everyday bottleneck as a hypothesis',
      titleZh: zhihuPainLead
        ? `直接用${zhihuAngleZh}（《${zhihuPainLead.title}》）做前 3 秒开场`
        : '从一个日常使用痛点切入，作为待核验的反硬广开场假设',
      hookPreview: zhihuPainLead
        ? `Start with ${zhihuAngleEn} in “${zhihuPainLead.title}”. What should buyers check about ${matchedRule?.painTitle.toLowerCase() ?? 'this issue'} before choosing?`
        : `Stop reading spec tables — watch how ${opts.productName} handles one annoying daily bottleneck.`,
      ...(zhihuPainLead ? {
        hookPreviewZh: `先讲${zhihuAngleZh}（《${zhihuPainLead.title}》）。买之前，怎么实测验证${matchedRule ? `「${matchedRule.painTitleZh}」` : '这个问题'}？`,
      } : {}),
      whyItWorks: zhihuPainLead
        ? `Show what ${zhihuPainLead.author} reported on Zhihu, then test whether the same issue comes up in your target market.${factNoteEn}`
        : `Editorial hypothesis (no actionable live pain signal selected): open on concrete everyday friction rather than "world's best" claims.${factNoteEn}`,
      whyItWorksZh: zhihuPainLead
        ? `从知乎答主「${zhihuPainLead.author}」记录的实际场景切入，再实测目标市场是否会遇到同样的问题。${factNoteZh}`
        : `编辑推演角度（暂未命中高信号买家痛点）：用具体生活痛点替代“全网第一”式硬广开头。${factNoteZh}`,
      recommendedChannel: 'TikTok',
      evidenceSources: leadZhihu ? [leadZhihu] : [],
    },
    {
      id: 'idea-seasonal-moment',
      angleTag: seasonal.labelEn,
      angleTagZh: `节点借势 · ${seasonal.labelZh}`,
      title: `Tie ${opts.productName} into ${seasonal.labelEn} conversations`,
      titleZh: `结合当前「${seasonal.labelZh}」讨论热点策划轻量趣味短片`,
      hookPreview: `This ${seasonal.labelEn.toLowerCase()} season, skip the flashy unboxing — show one realistic use case in 15 seconds.`,
      whyItWorks: `Aligns current ${opts.marketName} calendar demand with community threads instead of recycled generic seasonal templates.${factNoteEn}`,
      whyItWorksZh: `紧扣当前时间窗口与社区实时关注点，避免通用大模型“过期/千篇一律”的节日模版腔。${factNoteZh}`,
      recommendedChannel: 'Instagram',
      seasonalContext: seasonal.labelEn,
      evidenceSources: seasonalLead ? [seasonalLead] : [],
    },
    {
      id: 'idea-transparent-proof',
      angleTag: 'Transparent Tradeoffs',
      angleTagZh: '透明取舍 · 社区背书',
      title: 'Explain engineering tradeoffs using Zhihu contributors’ real-world tests',
      titleZh: '结合知乎答主的实测经验，主动亮明参数取舍与使用边界',
      hookPreview: `Honest breakdown for ${opts.marketName}: where ${opts.productName} shines, what its physical limit is, and how to verify specs yourself.`,
      whyItWorks: `Matches what skeptical community buyers reward—candid limitations, exact metrics, and regional clarity.${factNoteEn}`,
      whyItWorksZh: `把“不完美但诚实的参数边界”讲透，既能防社区反感封号，也能直接回应高客单买家质疑。${factNoteZh}`,
      recommendedChannel: 'Website',
      evidenceSources: leadZhihu ? [leadZhihu] : [],
    },
  ];

  const backgroundOnly = liveSources.length > 0 && actionable.length === 0;
  const productInsights = extractInsightsFromEvidence(
    actionable.length ? actionable : evidence.filter(source => !source.isLive),
    opts.productName,
    backgroundOnly,
  );

  return {
    marketingIdeas,
    productInsights,
    liveSourceCount: actionable.length || liveSources.length,
  };
}
