'use client';

import { useState } from 'react';
import { Download, ExternalLink, Lightbulb, Sparkles, Wrench } from 'lucide-react';
import { buildIdeaHubPack } from '@/domain/idea-hub';
import type { Locale, MarketingIdeaCard, ProductProfile, ZhihuInsightPack } from '@/domain/types';
import { downloadProductInsightMarkdown } from '@/lib/export-product-insights';
import { translate } from './common';
import { LinkedCard } from './linked-card';
import { Button } from './ui/button';

export function IdeaHub({
  locale, marketId, marketLabel, profile, description, zhihuInsights,
  copilotLoading, onApplyMarketingIdea,
}: {
  locale: Locale;
  marketId: string;
  marketLabel: string;
  profile: ProductProfile;
  description: string;
  zhihuInsights?: ZhihuInsightPack;
  copilotLoading: boolean;
  onApplyMarketingIdea: (idea: MarketingIdeaCard) => void;
}) {
  const t = translate(locale);
  const [pmExportState, setPmExportState] = useState(false);
  const [activeMarketingIdeaId, setActiveMarketingIdeaId] = useState<string>();
  const productName = locale === 'zh' ? profile.nameZh ?? profile.name : profile.name;
  const ideaPresentation = (idea: MarketingIdeaCard) => idea.id === 'idea-seasonal-moment' ? {
    tag: t('Seasonal relevance', '季节场景'),
    title: t('Connect the product to a timely routine', '结合当季生活场景策划内容'),
    hook: t('Skip the elaborate unboxing. Show one realistic use of {0} in 15 seconds.', '省去繁复开箱，用 15 秒展示 {0} 的一个真实使用场景。', [productName]),
    why: t('Use the current season as context, then verify demand in the target market.', '结合当前季节，并核实目标市场的实际需求。'),
  } : idea.id === 'idea-transparent-proof' ? {
    tag: t('Honest tradeoffs', '坦诚取舍'),
    title: t('Explain strengths and limits together', '同时讲清产品优势与适用边界'),
    hook: t('Where does {0} work well, and what should buyers check before choosing it?', '{0} 适合哪些场景？购买之前有哪些需要核实的细节？', [productName]),
    why: t('Clear limitations and verifiable specifications help buyers make an informed choice.', '明确适用边界与可核验参数，帮助买家作出知情选择。'),
  } : painFlipPresentation(idea);

  function painFlipPresentation(idea: MarketingIdeaCard) {
    if (locale === 'en' || (locale === 'zh' && idea.hookPreviewZh)) {
      return locale === 'zh'
        ? { tag: idea.angleTagZh, title: idea.titleZh, hook: idea.hookPreviewZh, why: idea.whyItWorksZh }
        : { tag: idea.angleTag, title: idea.title, hook: idea.hookPreview, why: idea.whyItWorks };
    }
    const source = idea.evidenceSources.find(item => item.isLive);
    const tag = t('Open with a buyer concern', '从买家痛点切入');
    if (!source) {
      return {
        tag,
        title: t('Explore an everyday pain point to verify', '找一个日常痛点，先做核验'),
        hook: t('Show where {0} fits into a real routine.', '展示 {0} 在实际生活中的用法。', [productName]),
        why: t('Test the scenario before presenting it as a buyer concern.', '先实测这个场景，再判断它能否代表买家顾虑。'),
      };
    }
    return {
      tag,
      title: source.hasLivedContext
        ? t('Open with a firsthand Zhihu account', '用知乎答主的亲历做开场')
        : t('Open with a concern reported on Zhihu', '用知乎答主反馈的问题做开场'),
      hook: t('What should buyers check about the issue raised in “{0}”?', '买家应该如何核验《{0}》里提到的问题？', [source.title]),
      why: t('Use the reported experience to frame a test in the target market.', '以答主的体验为线索，在目标市场验证同样的使用场景。'),
    };
  }

  const ideaHub = buildIdeaHubPack({
    productName, description, marketId, marketName: marketLabel,
    zhihuInsights,
  });

  function handleExportPmBrief() {
    downloadProductInsightMarkdown({ productName, marketName: marketLabel, ideaHub });
    setPmExportState(true);
  }

  return (
    <section className="idea-hub-module" aria-labelledby="idea-hub-heading">
      <header className="workspace-section-heading">
        <h2 id="idea-hub-heading">{t('Idea Hub · Zhihu Lived-Experience Radar', 'Idea Hub · 知乎在地痛点雷达')}</h2>
        <span className="neutral-pill">{t('{0} live sources', '{0} 条实时原帖', [String(ideaHub.liveSourceCount)])}</span>
      </header>
      <div className="support-content">
        <div className="dual-output-hub">
          <section className="hub-output-block">
            <header className="module-title">
              <div>
                <Lightbulb size={16} />
                <h3>{t('Creative angles', '反硬广创意选题')}</h3>
              </div>
            </header>
            <div className="hub-card-list">
              {ideaHub.marketingIdeas.map(idea => {
                const active = activeMarketingIdeaId === idea.id;
                const presentation = ideaPresentation(idea);
                return (
                  <LinkedCard href={idea.evidenceSources[0]?.url} linkLabel={idea.evidenceSources[0]?.title ?? presentation.title} key={idea.id} className={`hub-idea-card ${active ? 'is-selected' : ''}`}>
                    <div className="hub-card-top">
                      <span className="hub-tag">{presentation.tag}</span>
                      <small>{idea.recommendedChannel}</small>
                    </div>
                    <strong>{presentation.title}</strong>
                    <p className="hub-hook">“{presentation.hook}”</p>
                    <p className="hub-why">{presentation.why}</p>
                    {idea.evidenceSources.length > 0 && (
                      <div className="hub-sources">
                        {idea.evidenceSources.map(src => (
                          <a key={src.id} href={src.url} target="_blank" rel="noopener noreferrer" className="zhihu-open-link">
                            <span>{t('Zhihu', '知乎')}: {src.title.slice(0, 36)}</span>
                            <ExternalLink size={11} aria-hidden="true" />
                          </a>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      className="feedback-fix-btn"
                      disabled={copilotLoading}
                      onClick={() => {
                        setActiveMarketingIdeaId(idea.id);
                        onApplyMarketingIdea({ ...idea, title: presentation.title, titleZh: presentation.title });
                      }}
                    >
                      <Sparkles size={12} />
                      <span>{t('Use in copy assistant', '带入文案助手')}</span>
                    </button>
                  </LinkedCard>
                );
              })}
            </div>
          </section>

          <section className="hub-output-block">
            <header className="module-title">
              <div>
                <Wrench size={16} />
                <h3>{t('Product insights', '产品研发痛点')}</h3>
              </div>
              <Button variant="outline" onClick={handleExportPmBrief}>
                <Download size={13} />
                <span>{pmExportState ? t('PM Brief exported', '已导出研发简报 (.md)') : t('Export PM Brief (.md)', '导出研发反哺单 (.md)')}</span>
              </Button>
            </header>
            <div className="hub-card-list">
              {ideaHub.productInsights.map(card => (
                <LinkedCard href={card.evidenceSources[0]?.url} linkLabel={card.evidenceSources[0]?.title ?? card.painTitle} key={card.id} className="hub-pm-card">
                  <div className="hub-card-top">
                    <strong>{card.evidenceSources.some(source => source.isLive) ? (card.painTitle.startsWith('Buyer friction observed around ') && locale !== 'en' && locale !== 'zh'
                      ? t('Buyer concern reported on Zhihu', '知乎答主反馈的买家痛点')
                      : t(card.painTitle, card.painTitleZh)) : t('Check buyer discussions first', '先核对买家讨论')}</strong>
                  </div>
                  <div className="hub-friction">{card.evidenceSources.some(source => source.isLive) ? <details className="hub-original"><summary>{t('Original source', '原文')}</summary>{card.evidenceSources.find(source => source.isLive)?.snippet}</details> : t('No verified buyer pain point is available yet.', '暂未取得经核验的买家痛点。')}</div>
                  <p className="hub-opportunity">
                    <b>{t('PM / R&D action:', '研发/产品建议：')}</b>{' '}
                    {t(card.pmOpportunity, card.pmOpportunityZh)}
                  </p>
                  {card.evidenceSources.map(src => (
                    <a key={src.id} href={src.url} target="_blank" rel="noopener noreferrer" className="zhihu-open-link">
                      <span>{src.isLive ? t('Zhihu', '知乎') : t('Search link', '直达检索')}: {src.title}</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  ))}
                </LinkedCard>
              ))}
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
