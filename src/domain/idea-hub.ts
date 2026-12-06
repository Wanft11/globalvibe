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
    pattern: /重绘地图|地图重置|冬季收纳|\b(?:remap|remapping|zone|zones|map|rtk|winter|storage|antenna|cable\s*cap)\b/i,
    painTitle: 'Post-update zone loss & winter RTK storage anxiety',
    painTitleZh: '固件升级后多区域地图重置与冬季天线收纳焦虑',
    pmOpportunity:
      'Add one-tap cloud map backup/restore before firmware updates + ship weatherproof RTK cable caps & QR winter checklist in-box.',
    pmOpportunityZh:
      '在 App 更新前增加一键云端地图备份/恢复，并在包装内标配防尘防水 RTK 接头保护帽与冬季收纳扫码卡。',
    priority: 'P0',
  },
  {
    pattern: /自带线|内置线|线材折损|接口松动|\b(?:built-?in\s*cables?|cables?|cord|usb-c\s*ports?|charging\s*ports?|loose|break|fray|wear)\b/i,
    painTitle: 'Skepticism around built-in cable durability & single-point failure',
    painTitleZh: '海外买家担心自带线材易折损导致整机报废',
    pmOpportunity:
      'Publish bend-cycle test counts or design a replaceable braided USB-C tether instead of permanently potted cables.',
    pmOpportunityZh:
      '公开接口/自带线弯折测试次数，或采用可更换编织短线槽位，消除“一根线坏掉整台充电宝报废”顾虑。',
    priority: 'P0',
  },
  {
    pattern: /磁吸|磁环|\b(?:magnetic|magsafe|slip|slipping|align|alignment|electrode|grip)\b/i,
    painTitle: 'Magnetic attachment slippage & alignment efficiency concerns',
    painTitleZh: '磁吸贴合稳固度与充电效率对齐顾虑',
    pmOpportunity:
      'Include thin magnetic ring alignment guide + state exact N-force retention & thermal pad clearance on spec cards.',
    pmOpportunityZh:
      '包装附带磁吸定位环，并在详情页明确标出磁吸拉力规格与温控间距。',
    priority: 'P1',
  },
  {
    pattern: /随身登机|携带上飞机|\b(?:99\.9\s*wh|100\s*wh|\bmah\b|\bwh\b|airline|tsa|carry-?on)\b/i,
    painTitle: 'Carry-on limit confusion & sustained wattage thermal anxiety',
    painTitleZh: '登机容量临界值认知模糊与高功率温升焦虑',
    pmOpportunity:
      'Laser-etch "99.9Wh TSA / EASA Compliant" prominently on the chassis bottom and surface steady-state wattage vs peak boost clearly.',
    pmOpportunityZh:
      '在机身丝印显著标注 99.9Wh 符合航司随身规范，并区分“峰值功率”与“持续输出功率”打消虚标怀疑。',
    priority: 'P0',
  },
  {
    pattern: /续航|掉电|电池|固件|过热|\b(?:battery|recharge|drain|support|reply|firmware|overheat|thermal)\b/i,
    painTitle: 'Real-world battery drain transparency & faster support triage',
    painTitleZh: '复杂工况下的续航预期差与售后响应效率诉求',
    pmOpportunity:
      'Expose weather/terrain runtime curves in onboarding and add one-tap log diagnostics inside the support ticket flow.',
    pmOpportunityZh:
      '在首屏指引披露不同坡度/气温下的真实续航曲线，并在 App 报修入口内置一键日志诊断以缩短响应时间。',
    priority: 'P1',
  },
  {
    pattern: /美容仪|凝胶|\b(?:wand|red[\s-]?light|sensitiv\w*|gel|serum|filter|heavy|chore|dust)\b/i,
    painTitle: 'Expensive beauty tools abandoned due to proprietary gels & heavy grip',
    painTitleZh: '美容仪因绑定高价专用凝胶、机身笨重导致闲置吃灰',
    pmOpportunity:
      'Formulate conductive compatibility for ordinary hydrating serums + keep ergonomic travel weight under 140g with 5-minute auto-timer.',
    pmOpportunityZh:
      '兼容日常保湿精华导入以消除耗材捆绑感，并将机身轻量与 5 分钟自动定时设为默认核心卖点。',
    priority: 'P0',
  },
  {
    pattern: /便携咖啡|咖啡机|\b(?:portable|espresso|grinder|clean|cleanup|water|camp|campground|stove|propane)\b/i,
    painTitle: 'Outdoor coffee cleanup friction & off-grid water heating clarity',
    painTitleZh: '户外便携咖啡机清洗麻烦及离线加热水量/温度预期差',
    pmOpportunity:
      'Show one-rinse basket workflow without tools and separate "battery boil" vs "pre-heated kettle pull" shot counts clearly.',
    pmOpportunityZh:
      '在设计与说明书中突出单手冲洗粉碗体验，并分开标注“冷水自加热杯数”与“热水直接萃取杯数”。',
    priority: 'P1',
  },
  {
    pattern: /认证|\bce\b|2023\/1230|\bul\b|\bfcc\b|\bgpsr\b|法规|合规|扣货|清单|声明|\buk\b/i,
    painTitle: 'Cross-border compliance drift across regional SKUs (EU vs UK / US)',
    painTitleZh: '跨站点文案与包装合规错配（如欧盟页漏写 GPSR / 串入 UK 声明）',
    pmOpportunity:
      'Maintain region-locked packaging & digital disclosure templates (EU Authorised Rep + 18+ EU vs UK + CE 2023/1230 machinery/CRA checks).',
    pmOpportunityZh:
      '为欧盟/英国/北美建立独立锁区的包装与详情页模板（含欧代、CE 2023/1230 与区域声明隔离校验）。',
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
    const combined = `${src.title} ${src.snippet}`;
    const idx = FRICTION_RULES.findIndex((rule, i) => !usedRuleIndices.has(i) && rule.pattern.test(combined));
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
    ? FRICTION_RULES.find(rule => rule.pattern.test(`${zhihuPainLead.title} ${zhihuPainLead.snippet}`))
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
