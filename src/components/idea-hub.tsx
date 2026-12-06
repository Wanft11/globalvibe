'use client';

import { LinkedCard } from './linked-card';

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Download, ExternalLink, Lightbulb, LoaderCircle, MessageSquareText, RotateCcw, Search, Sparkles, Wrench } from 'lucide-react';
import { searchRedditRadar } from '@/domain/campaign-client';
import { buildIdeaHubPack } from '@/domain/idea-hub';
import type { Locale, MarketingIdeaCard, ProductProfile, RedditDegradedReason, RedditPainPost, RedditRadarPack, ZhihuInsightPack } from '@/domain/types';
import { downloadProductInsightMarkdown } from '@/lib/export-product-insights';
import { Empty, Skeleton, translate } from './common';
import { Button } from './ui/button';

export function IdeaHub({
  locale, marketId, marketLabel, profile, description, zhihuInsights, selectedZhihuIds,
  copilotLoading, onToggleRedditSource, onApplyMarketingIdea,
}: {
  locale: Locale;
  marketId: string;
  marketLabel: string;
  profile: ProductProfile;
  description: string;
  zhihuInsights?: ZhihuInsightPack;
  selectedZhihuIds: string[];
  copilotLoading: boolean;
  onToggleRedditSource: (post: RedditPainPost) => void;
  onApplyMarketingIdea: (idea: MarketingIdeaCard, post?: RedditPainPost) => void;
}) {
  const t = translate(locale);
  const [pmExportState, setPmExportState] = useState(false);
  const [activeMarketingIdeaId, setActiveMarketingIdeaId] = useState<string>();
  const [redditRadar, setRedditRadar] = useState<RedditRadarPack>();
  const [redditLoading, setRedditLoading] = useState(false);
  const [redditError, setRedditError] = useState(false);
  const request = useRef<AbortController | undefined>(undefined);
  const lastQuery = useRef<{ subreddit?: string; query?: string }>({});
  useEffect(() => () => request.current?.abort(), []);

  const productName = locale === 'zh' ? profile.nameZh ?? profile.name : profile.name;
  const ideaPresentation = (id: string) => id === 'idea-seasonal-moment' ? {
    tag: t('Seasonal relevance', '季节场景'),
    title: t('Connect the product to a timely routine', '结合当季生活场景策划内容'),
    hook: t('Skip the elaborate unboxing. Show one realistic use of {0} in 15 seconds.', '省去繁复开箱，用 15 秒展示 {0} 的一个真实使用场景。', [productName]),
    why: t('Use the current season as context, then verify demand in the target market.', '结合当前季节，并核实目标市场的实际需求。'),
  } : id === 'idea-transparent-proof' ? {
    tag: t('Honest tradeoffs', '坦诚取舍'),
    title: t('Explain strengths and limits together', '同时讲清产品优势与适用边界'),
    hook: t('Where does {0} work well, and what should buyers check before choosing it?', '{0} 适合哪些场景？购买之前有哪些需要核实的细节？', [productName]),
    why: t('Clear limitations and verifiable specifications help buyers make an informed choice.', '明确适用边界与可核验参数，帮助买家作出知情选择。'),
  } : {
    tag: t('Everyday friction', '日常痛点'),
    title: t('Show the problem before the specifications', '先展示生活痛点，再介绍产品参数'),
    hook: t('Show how {0} solves one everyday problem.', '看看 {0} 如何解决一个具体的日常难题。', [productName]),
    why: t('A concrete use case makes the value easier to understand. Check the linked discussions before using this angle.', '以具体使用场景解释产品价值，采用这一角度前请核对下方讨论。'),
  };
  const ideaHub = buildIdeaHubPack({
    productName, productNameZh: profile.nameZh, description, marketId, marketName: marketLabel,
    zhihuInsights, redditRadar,
  });

  async function search(target: { subreddit?: string; query?: string }) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    lastQuery.current = target;
    setRedditLoading(true);
    setRedditError(false);
    try {
      const pack = await searchRedditRadar({
        ...target, marketId, productName: profile.name.slice(0, 160),
        productNameZh: profile.nameZh?.slice(0, 160), description: description.slice(0, 2500),
      }, controller.signal);
      if (controller.signal.aborted) return;
      if (pack) setRedditRadar(pack);
      else setRedditError(true);
    } catch {
      if (!controller.signal.aborted) setRedditError(true);
    } finally {
      if (!controller.signal.aborted) setRedditLoading(false);
    }
  }

  function formatRedditDegradedBadge(reason?: RedditDegradedReason) {
    if (reason === 'quota') return t('Rate limited · Direct search links', '频率受限 · 直达社区检索');
    if (reason === 'empty') return t('No recent match · Direct search links', '近期无精确命中 · 直达社区检索');
    return t('Mirror offline · Direct search links', '镜像波动 · 直达社区检索');
  }

  function handleExportPmBrief() {
    downloadProductInsightMarkdown({ productName, marketName: marketLabel, ideaHub });
    setPmExportState(true);
  }

  return (
    <section className="idea-hub-module" aria-labelledby="idea-hub-heading">
      <header className="workspace-section-heading">
        <h2 id="idea-hub-heading">{t('Idea Hub', '灵感中心')}</h2>
        <span className="neutral-pill">{t('{0} live sources', '{0} 条实时原帖', [String(ideaHub.liveSourceCount)])}</span>
      </header>
      <div className="support-content">
        {!redditRadar && !redditLoading && !redditError && (
          <Button onClick={() => void search(lastQuery.current)}>{t('Search Reddit discussions', '搜索 Reddit 讨论')}</Button>
        )}
        <div className="radar-feed-panel">
          <header className="module-title">
            <div>
              <MessageSquareText size={16} />
              <h3>{t('Reddit buyer discussions', 'Reddit 买家讨论')}</h3>
            </div>
            {redditRadar && (
              <span className={`zhihu-badge ${redditRadar.source === 'live' ? 'live' : 'fallback'}`}>
                {redditLoading && <LoaderCircle size={11} className="spin" />}
                {redditRadar.source === 'live'
                  ? t('Live', '实时')
                  : formatRedditDegradedBadge(redditRadar.degradedReason)}
              </span>
            )}
          </header>

          {redditError && (
            <div className="zhihu-error-banner" role="alert">
              <span>
                <AlertCircle size={13} />
                {t('Reddit search request did not complete.', 'Reddit 实时检索请求未完成，可重试。')}
              </span>
              <button type="button" className="zhihu-retry-btn" disabled={redditLoading} onClick={() => void search(lastQuery.current)}>
                <RotateCcw size={11} />
                {t('Retry', '重试')}
              </button>
            </div>
          )}

          {redditLoading && !redditRadar ? (
            <Skeleton label={t('Scanning Reddit discussions…', '正在检索 Reddit 买家讨论…')} />
          ) : redditRadar ? (
            <>
              <div className="zhihu-queries" role="group" aria-label={t('Reddit topic filters', 'Reddit 话题切换')}>
                {redditRadar.suggestedQueries.map(item => (
                  <button
                    key={`${item.subreddit}-${item.query}`}
                    type="button"
                    className="zhihu-query-chip"
                    aria-pressed={item.subreddit === redditRadar.subreddit && item.query === redditRadar.activeQuery}
                    disabled={redditLoading}
                    onClick={() => void search({ subreddit: item.subreddit, query: item.query })}
                  >
                    <Search size={11} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
              {redditRadar.retriedForPain && (
                <p className="signal-retry-note">
                  {t('Auto-retried with buyer pain/review keywords', '已自动换用测评/踩坑词二次检索')}
                </p>
              )}
              {redditRadar.source === 'live' &&
                redditRadar.items.length > 0 &&
                redditRadar.items.every(it => it.signalTier === 'background') && (
                  <div className="signal-retry-banner">
                    <span>
                      {t('Only shipping/general chatter matched—excluded from copy.', '当前仅命中物流或泛讨论，已拦截不进文案。')}
                    </span>
                    <button type="button" className="zhihu-retry-btn" disabled={redditLoading} onClick={() => void search({ subreddit: redditRadar.subreddit, query: 'issue OR regret OR problem' })}>
                      <RotateCcw size={11} />
                      {t('Re-search with complaint keywords', '换痛点词重搜')}
                    </button>
                  </div>
                )}
              <div className="zhihu-list">
                {redditRadar.items.map(post => {
                  const isFallback = redditRadar.source === 'fallback';
                  const isSelected = !isFallback && selectedZhihuIds.includes(post.id);
                  const isBackground = !isFallback && post.signalTier === 'background';
                  return (
                    <LinkedCard href={post.url} linkLabel={post.title} key={post.id} className={`zhihu-card ${isSelected ? 'is-selected' : ''}`}>
                      <div className="zhihu-card-top">
                        <a href={post.url} target="_blank" rel="noopener noreferrer" className="zhihu-card-title">
                          <span>{post.title}</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                        {!isFallback && !isBackground && post.proofToken && (
                          <button
                            type="button"
                            className={`zhihu-select-btn ${isSelected ? 'selected' : ''}`}
                            aria-pressed={isSelected}
                            onClick={() => onToggleRedditSource(post)}
                          >
                            {isSelected && <Check size={11} />}
                            <span>{isSelected ? t('Cited', '已选入依据') : t('Use post', '选作依据')}</span>
                          </button>
                        )}
                      </div>
                      {!isFallback && (
                        <div className="reddit-signal-row">
                          <span className={`signal-gate-pill ${isBackground ? 'is-background' : 'is-actionable'}`}>
                            {isBackground
                              ? t('Background only · excluded from copy', '仅行业背景 · 未注入文案')
                              : t('Actionable for copy', '可赋能文案')}
                          </span>
                          {post.painSignals.map(sig => (
                            <span key={sig} className="reddit-signal-chip">{sig}</span>
                          ))}
                        </div>
                      )}
                      <details className="hub-original"><summary>{t('Original source', '原文')}</summary><p className="zhihu-card-excerpt">{post.excerpt}</p>
                      {!isFallback && post.topComments && post.topComments.length > 0 && (
                        <div className="reddit-comment-box">
                          <span className="reddit-comment-label">{t('Top buyer comments', '高赞评论')}</span>
                          {post.topComments.slice(0, 2).map((comment, idx) => (
                            <p key={`${post.id}-c-${idx}`} className="reddit-comment-line">
                              <strong>u/{comment.author}</strong>
                              {comment.score > 0 ? ` (▲${comment.score})` : ''}: “{comment.body}”
                            </p>
                          ))}
                        </div>
                      )}
                      </details>
                      <footer className="zhihu-card-meta">
                        <span className="zhihu-type">r/{post.subreddit}</span>
                        {!isFallback && post.author && <span className="zhihu-author">u/{post.author}</span>}
                        {!isFallback && post.createdAt && (
                          <span className="zhihu-author">
                            <time dateTime={post.createdAt}>{post.createdAt.slice(0, 10)}</time>
                          </span>
                        )}
                        {!isFallback && (
                          <span className="zhihu-stat">▲ {post.score} · {post.numComments} {t('comments', '评论')}</span>
                        )}
                        <a href={post.url} target="_blank" rel="noopener noreferrer" className="zhihu-open-link">
                          {isFallback ? t('Search on Reddit ↗', '去 Reddit 查看 ↗') : t('Thread ↗', '原帖 ↗')}
                        </a>
                      </footer>
                    </LinkedCard>
                  );
                })}
              </div>
            </>
          ) : !redditError ? (
            <Empty icon={MessageSquareText} title={t('Reddit buyer radar standby', '等待扫描 Reddit 海外痛点')}>
              {t(
                'Search Reddit for recent discussions about this product.',
                '检索 Reddit 上近期的相关商品讨论。',
              )}
            </Empty>
          ) : null}
        </div>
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
                const presentation = ideaPresentation(idea.id);
                return (
                  <LinkedCard href={idea.evidenceSources[0]?.url} linkLabel={idea.evidenceSources[0]?.title ?? presentation.title} key={idea.id} className={`hub-idea-card ${active ? 'is-selected' : ''}`}>
                    <div className="hub-card-top">
                      <span className="hub-tag">{presentation.tag}</span>
                      <small>{idea.recommendedChannel}</small>
                    </div>
                    <strong>{presentation.title}</strong>
                    <p className="hub-hook" lang={locale}>“{presentation.hook}”</p>
                    <p className="hub-why">{presentation.why}</p>
                    {idea.evidenceSources.length > 0 && (
                      <div className="hub-sources">
                        {idea.evidenceSources.map(src => (
                          <a key={src.id} href={src.url} target="_blank" rel="noopener noreferrer" className="zhihu-open-link">
                            <span>{src.platform === 'reddit' ? 'Reddit' : t('Zhihu', '知乎')}: {src.title.slice(0, 36)}</span>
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
                        const source = idea.evidenceSources.find(item => item.platform === 'reddit' && item.isLive && item.proofToken);
                        onApplyMarketingIdea({ ...idea, title: presentation.title, titleZh: presentation.title, hookPreview: presentation.hook, whyItWorks: presentation.why, whyItWorksZh: presentation.why }, redditRadar?.items.find(post => post.id === source?.id));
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
                    <span className={`risk-level ${card.priority === 'P0' ? 'high' : 'medium'}`}>{card.priority}</span>
                    <strong>{card.evidenceSources.some(source => source.isLive) ? t(card.painTitle, card.painTitleZh) : t('Check buyer discussions first', '先核对买家讨论')}</strong>
                  </div>
                  <div className="hub-friction">{card.evidenceSources.some(source => source.isLive) ? <details><summary>{t('Original source', '原文')}</summary>{card.userFriction}</details> : t('No verified buyer pain point is available yet.', '暂未取得经核验的买家痛点。')}</div>
                  <p className="hub-opportunity">
                    <b>{t('PM / R&D action:', '研发/产品建议：')}</b>{' '}
                    {card.evidenceSources.some(source => source.isLive) ? t(card.pmOpportunity, card.pmOpportunityZh) : t('Verify the linked sources before sharing a product recommendation.', '分享产品建议之前，请先核实链接中的来源。')}
                  </p>
                  {card.evidenceSources.map(src => (
                    <a key={src.id} href={src.url} target="_blank" rel="noopener noreferrer" className="zhihu-open-link">
                      <span>{src.isLive ? src.platform.toUpperCase() : t('Search link', '直达检索')}: {src.title}</span>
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
