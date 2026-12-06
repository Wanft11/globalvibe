'use client';

import { LinkedCard } from './linked-card';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { fetchZhihuQuestionAnswers } from '@/domain/zhihu-client';
import {
  getZhihuAngles, localDiscussionQuery, publicDiscussionUrl, weeklyZhihuPlan, type ZhihuAngle,
} from '@/domain/zhihu-recommendations';
import { zhihuQuestionUrl } from '@/lib/zhihu-question-url';
import type { Channel, Locale, ZhihuInsightPack, ZhihuQuestionAnswers } from '@/domain/types';
import { translate } from './common';
import { useReviewStorage } from './review-storage';
import { Button } from './ui/button';

function sourceLink(url: string, label: string) {
  return <a href={url} target="_blank" rel="noopener noreferrer" className="zhihu-open-link">{label}</a>;
}

function LocalDiscussion({ locale, angle, product, market, scope }: {
  locale: Locale; angle: ZhihuAngle; product: string; market: string; scope: string;
}) {
  const t = translate(locale);
  const [saved, write] = useReviewStorage(`globalvibe-zhihu-local:${scope}:${angle.id}`);
  const [error, setError] = useState(false);
  let evidence: { url: string; excerpt: string } | undefined;
  try {
    const value = JSON.parse(saved);
    const url = typeof value?.url === 'string' && publicDiscussionUrl(value.url);
    if (url && typeof value.excerpt === 'string') evidence = { url, excerpt: value.excerpt.slice(0, 500) };
  } catch { /* Storage can be empty or out of date. */ }

  return (
    <details className="zhihu-local-discussion">
      <summary>{evidence
        ? t('Local source added by you', '已手动添加本地参考')
        : t('Check target-market discussion', '核对目标市场讨论')}</summary>
      <p>{sourceLink(localDiscussionQuery(product, market, angle.id), t('Search Reddit discussions', '搜索 Reddit 讨论'))}</p>
      {evidence && <p>{sourceLink(evidence.url, t('Open source', '打开原文'))} “{evidence.excerpt}”</p>}
      <form key={saved} onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const url = publicDiscussionUrl(String(values.get('url') ?? '').trim());
        const excerpt = String(values.get('excerpt') ?? '').trim();
        setError(!url || !excerpt || !write(JSON.stringify({ url, excerpt })));
      }}>
        <label>{t('Public discussion URL', '公开讨论链接')}
          <input name="url" type="url" maxLength={1000} defaultValue={evidence?.url} required />
        </label>
        <label>{t('Relevant excerpt', '相关原文摘录')}
          <textarea name="excerpt" rows={2} maxLength={500} defaultValue={evidence?.excerpt} required />
        </label>
        <div className="zhihu-recommendation-actions">
          <Button type="submit">{t('Save', '保存')}</Button>
          {evidence && <Button onClick={() => setError(!write(''))}>{t('Remove', '移除')}</Button>}
        </div>
        {error && <p role="alert">{t('Use a public discussion link and excerpt.', '请填写支持平台的公开讨论链接和原文摘录。')}</p>}
      </form>
    </details>
  );
}

export function ZhihuRecommendations({ locale, pack, channels, product, market, scope, loading, disabled, onUse }: {
  locale: Locale; pack: ZhihuInsightPack; channels: Channel[]; product: string; market: string;
  scope: string; loading: boolean; disabled: boolean; onUse: (angle: ZhihuAngle) => void;
}) {
  const t = translate(locale);
  const [comparison, setComparison] = useState<Record<string, ZhihuQuestionAnswers | undefined>>({});
  const [pending, setPending] = useState<string>();
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);
  const items = pack.source === 'live' && !loading ? pack.items : [];
  const questions = [...new Map(items.flatMap(item => {
    const question = zhihuQuestionUrl(item.url);
    return question ? [[question, item.title] as const] : [];
  })).entries()];
  const angles = getZhihuAngles(items, Object.fromEntries(
    Object.entries(comparison).map(([key, result]) => [key, result?.answers]),
  ), channels, locale === 'zh');

  async function compare(question: string) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPending(question);
    try {
      const result = await fetchZhihuQuestionAnswers(question, controller.signal);
      if (!controller.signal.aborted) setComparison(previous => ({ ...previous, [question]: result }));
    } catch {
      if (!controller.signal.aborted) {
        setComparison(previous => ({ ...previous, [question]: { source: 'fallback', answers: [], degradedReason: 'upstream' } }));
      }
    } finally {
      if (!controller.signal.aborted) setPending(undefined);
    }
  }

  return (
    <details className="support-disclosure intelligence-module zhihu-module zhihu-recommendations" open>
      <summary><strong>{t('Zhihu content recommendations', '知乎内容推荐')}</strong><span>{angles.length} / 5 <ChevronDown size={16} /></span></summary>
      <div className="support-content zhihu-recommendation-content">
        {pack.matchScope === 'target' && <p>{t('Target market mentioned in the source', '来源提及目标市场')} · {market}</p>}
        {pack.matchScope === 'product-only' && <p>{t('Product match · market unconfirmed', '商品匹配 · 市场未确认')}</p>}
        {questions.map(([question, title]) => {
          const result = comparison[question];
          const answers = result?.source === 'live' ? result.answers : [];
          return (
            <div key={question} className="zhihu-question">
              <div className="zhihu-question-row">
                {sourceLink(question, title)}
                <Button onClick={() => void compare(question)} disabled={Boolean(pending) || answers.length > 0}>
                  {t('Compare answers', '对比同题回答')}
                </Button>
              </div>
              {pending === question && <p role="status">{t('Loading', '加载中')}</p>}
              {answers.length > 0 ? (
                <div className="zhihu-answer-results">
                  <p role="status">{answers.length} {t('Answer excerpts', '条回答摘要')}</p>
                  <ol>
                    {answers.map(answer => (
                      <li key={answer.url}>
                        <blockquote>{answer.excerpt}</blockquote>
                        {sourceLink(answer.url, t('Open source', '打开原文'))}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : result && pending !== question && (
                <p role="status">{t('No answer excerpts available', '暂无可用的同题回答摘要')}</p>
              )}
            </div>
          );
        })}
        {loading ? <p role="status">{t('Loading', '加载中')}</p> : angles.length > 0 && (<>
          <h3>{t('Weekly content plan', '每周内容计划')}</h3>
          <ol className="zhihu-weekly-plan">
            {weeklyZhihuPlan(angles).map(({ day, angle }) => (
              <LinkedCard as="li" href={angle.origin.url} linkLabel={angle.label} className="zhihu-card" key={day}>
                <strong>{day}. {angle.label} · {angle.channel}</strong>
                <p>{angle.copy}</p>
                <blockquote>“{angle.origin.excerpt}”</blockquote>
                <p>{sourceLink(angle.origin.url, angle.origin.kind === 'comment'
                  ? t('Featured comment', '精选评论') : t('Open source', '打开原文'))}</p>
                {angle.comparison.length > 1 && (
                  <p>{angle.hasDisagreement ? t('Different reported experiences', '答主反馈存在分歧')
                    : t('Repeated topic in answers', '多条回答提及这一主题')}</p>
                )}
                <p><strong>{t('Verify before publishing', '发布前核验')}</strong> · {angle.verify}</p>
                <div className="zhihu-recommendation-actions">
                  <Button disabled={disabled} onClick={() => onUse(angle)}>
                    {t('Use in copy assistant', '带入文案助手')}
                  </Button>
                </div>
                <LocalDiscussion key={angle.id} angle={angle} locale={locale} product={product} market={market} scope={scope} />
              </LinkedCard>
            ))}
          </ol>
        </>)}
      </div>
    </details>
  );
}
