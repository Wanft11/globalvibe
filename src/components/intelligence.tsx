import { ComplianceSearch } from './compliance-search';
import type { ComplianceSearchOutcome } from '@/lib/compliance-search';
import { LinkedCard } from './linked-card';
import { ComplianceUpdates } from './compliance-updates';
import { resolveCategoryProfile } from '@/lib/zhihu-query-matrix';
import { draftFeedbackStatus } from '@/lib/campaign-editing';
import { useState } from 'react';
import { useReviewStorage } from './review-storage';
import { FeedbackEvidence } from './feedback-evidence';
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  ChevronDown,
  ClipboardCheck,
  Download,
  ExternalLink,
  FlaskConical,
  LoaderCircle,
  MapPin,
  MessageSquareText,
  Radar,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UsersRound,
  X,
} from 'lucide-react';
import {
  summarizeChecklistRisk,
  checklistStage,
  complianceStages,
  type ComplianceChecklistItem,
  type ComplianceRiskLevel,
} from '@/domain/compliance-checklist';
import {
  COMPLIANCE_RULESET_DISCLAIMER_EN,
  COMPLIANCE_RULESET_DISCLAIMER_ZH,
  COMPLIANCE_RULESET_VERSION,
} from '@/domain/compliance-rules';
import {
  downloadChecklistCsv,
  downloadChecklistMarkdown,
} from '@/lib/export-compliance-checklist';
import type {
  AiMode,
  Channel,
  ComplianceRuleHit,
  ConsumerFeedback,
  Locale,
  PersonaArchetype,
  WorkflowState,
  ZhihuDegradedReason,
  ZhihuErrorCode,
  ZhihuInsightPack,
  ZhihuReference,
  ZhihuSourceRef,
} from '@/domain/types';
import { Empty, formatDimension, formatSectionLabel, PaneHeading, Skeleton, translate } from './common';
import { Button } from './ui/button';

export function Intelligence({
  locale,
  flow,
  activeChannel,
  currentSnapshotKey,
  draftReady,
  aiMode,
  getrunConfigured,
  refining,
  copilotLoading,
  zhihuInsights,
  selectedZhihuIds,
  selectedZhihuSources,
  zhihuLoading,
  zhidaLoading,
  zhihuError,
  zhidaError,
  ruleHits,
  complianceChecklist,
  productCategoryLabel,
  reviewScope,
  marketId,
  marketLabel,
  onSelectZhihuQuery,
  onToggleZhihuSource,
  onRemoveZhihuSource,
  onRetryZhihuSearch,
  onRunComplianceQuery,
  onAskZhida,
  onFixWithCopilot,
  onTest,
  onRefine,
}: {
  locale: Locale;
  flow: WorkflowState;
  activeChannel: Channel;
  currentSnapshotKey: string;
  draftReady: boolean;
  aiMode: AiMode;
  getrunConfigured: boolean;
  refining: boolean;
  copilotLoading: boolean;
  zhihuInsights?: ZhihuInsightPack;
  selectedZhihuIds: string[];
  selectedZhihuSources: ZhihuSourceRef[];
  zhihuLoading: boolean;
  zhidaLoading: boolean;
  zhihuError?: ZhihuErrorCode;
  zhidaError?: ZhihuErrorCode;
  ruleHits: ComplianceRuleHit[];
  complianceChecklist: ComplianceChecklistItem[];
  productCategoryLabel: string;
  reviewScope: string;
  marketId: string;
  marketLabel: string;
  onSelectZhihuQuery: (query: string) => void;
  onToggleZhihuSource: (item: ZhihuReference) => void;
  onRemoveZhihuSource: (id: string) => void;
  onRetryZhihuSearch: () => void;
  onRunComplianceQuery: () => Promise<ComplianceSearchOutcome>;
  onAskZhida: () => void;
  onFixWithCopilot: (item: ConsumerFeedback) => void;
  onTest: () => void;
  onRefine: () => void;
}) {
  const t = translate(locale);
  const risks = 'result' in flow ? flow.result.risks : [];
  const result = 'result' in flow ? flow.result : undefined;
  const productCategory = resolveCategoryProfile([result?.profile.nameZh, productCategoryLabel].filter(Boolean).join(' ')).id;
  const noticeCategory = productCategory === 'generic'
    ? resolveCategoryProfile(result?.sourceDescription ?? '').id
    : productCategory;
  const feedback = 'feedback' in flow ? flow.feedback : [];
  const testing = flow.status === 'testing';
  const canTest = draftReady && (flow.status === 'generated' || flow.status === 'feedback-ready' || flow.status === 'refined');
  const feedbackStatus = draftFeedbackStatus(feedback, activeChannel, currentSnapshotKey);
  const canRefine = draftReady && flow.status === 'feedback-ready' && feedbackStatus === 'current';
  const levels = ['High', 'Medium', 'Low'] as const;
  const isLive = aiMode === 'live' && getrunConfigured;
  const testedChannel = feedback[0]?.testedChannel;
  const [storedChecks, saveChecks] = useReviewStorage(`globalvibe-checklist:${reviewScope}`);
  const [checkStorageError, setCheckStorageError] = useState(false);
  let completedIds: string[] = [];
  try {
    const parsed: unknown = JSON.parse(storedChecks);
    if (Array.isArray(parsed)) completedIds = parsed.filter((value): value is string => typeof value === 'string');
  } catch { /* Empty storage. */ }
  const reviewedCount = complianceChecklist.filter(item => completedIds.includes(item.id)).length;
  const stageLabels = {
    sampling: t('Sampling', '打样'),
    listing: t('Listing', '上架'),
    fulfillment: t('Fulfillment', '履约'),
    publishing: t('Publishing', '投放'),
  };
  const checklistSummary = summarizeChecklistRisk(complianceChecklist);
  const checklistLevels: ComplianceRiskLevel[] = [
    'High (Banned/Customs Seizure)',
    'Medium (Listing Removal)',
    'Low (Warning)',
  ];

  const checklistRiskLabels = [
    t('High risk', '高风险'),
    t('Medium risk', '中风险'),
    t('Low risk', '低风险'),
  ];
  const checklistRiskClasses = ['high', 'medium', 'low'];

  const formatArchetype = (archetype?: PersonaArchetype) => {
    if (archetype === 'convenience') return t('Convenience-first', '便利导向');
    if (archetype === 'skeptic') return t('Claim-skeptic', '怀疑审视');
    if (archetype === 'specialist') return t('Category-savvy', '品类内行');
    return undefined;
  };

  const formatDegradedBadge = (reason?: ZhihuDegradedReason) => {
    switch (reason) {
      case 'quota':
        return t('Quota or rate limited · Built-in guide', '额度或频率受限 · 内置示例建议');
      case 'credentials':
        return t('Invalid key · Built-in guide', '密钥无效 · 内置示例建议');
      case 'empty':
        return t('No exact match · Built-in guide', '无精确命中 · 内置示例建议');
      case 'unconfigured':
        return t('Not configured · Built-in guide', '未配密钥 · 内置示例建议');
      default:
        return t('API offline · Built-in guide', '接口异常 · 内置示例建议');
    }
  };

  const formatRequestError = (code: ZhihuErrorCode, scope: 'search' | 'zhida') => {
    if (code === 'quota') {
      return scope === 'search'
        ? t('Rate limit reached for Zhihu search. Please retry later.', '知乎检索触发频率限制，请稍后重试。')
        : t('Rate limit reached for Zhihu Zhida. Please retry later.', '知乎直答触发频率限制，请稍后重试。');
    }
    if (code === 'network') {
      return t('Network error while contacting server. Check connection and retry.', '网络连接中断，请检查网络后重试。');
    }
    return scope === 'search'
      ? t('Zhihu search request did not complete.', '知乎实战引证请求未完成，请重试。')
      : t('Zhihu Zhida request did not complete.', '知乎直答提炼请求未完成，请重试。');
  };

  return (
    <aside className="pane intelligence" aria-label={t('Cultural Intelligence', '跨文化洞察')}>
      <PaneHeading icon={Radar} title={t('Cultural Intelligence', '跨文化洞察')}>
        {t('Market fit, Zhihu seller cases, and audience response', '合规避坑雷达、知乎实战引证与海外客群内测')}
      </PaneHeading>
      <div className="pane-scroll intelligence-scroll">
        <details id="market-review" className="support-disclosure intelligence-module"><summary><strong>{t('Market & cultural review', '市场与文化审阅')}</strong><span>{risks.filter(r => r.level === 'High').length + ruleHits.filter(h => h.severity === 'High').length} {t('high priority', '项高优先级')} <ChevronDown size={16} /></span></summary><div className="support-content">
          <div className="rule-audit-panel">
            <header className="module-title">
              <div>
                <ShieldAlert size={16} />
                <h3>{t('Deterministic Pre-flight Rules', '确定性规则预检')}</h3>
              </div>
              <span className="rule-version-pill">{COMPLIANCE_RULESET_VERSION}</span>
            </header>
            {ruleHits.length ? (
              <div className="rule-hit-list">
                {ruleHits.map((hit, idx) => (
                  <article key={`${hit.rule_id}-${hit.location}-${idx}`} className="rule-hit-card">
                    <div className="rule-hit-head">
                      <span className={`risk-level ${hit.severity.toLowerCase()}`}>
                        {t(hit.severity, hit.severity === 'High' ? '高危' : hit.severity === 'Medium' ? '注意' : '提示')}
                      </span>
                      <code className="rule-id-badge">{hit.rule_id}</code>
                      <small>{hit.location}</small>
                    </div>
                    <p className="rule-evidence">
                      <span>{t('Matched span:', '命中片段：')}</span>
                      <code>{hit.evidence_span}</code>
                    </p>
                    <p className="rule-desc">{t(hit.explanation, hit.explanationZh)}</p>
                    <p className="rule-action">{t(hit.suggestion, hit.suggestionZh)}</p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="module-note">
                {t(
                  'No deterministic claim, region-disclaimer, currency, or pricing anomalies detected in the current brief or assets.',
                  '当前简报及已生成物料未触发确定性声明、免责串台、币种或价格偏差规则。',
                )}
              </p>
            )}
            <p className="module-note">
              {t(COMPLIANCE_RULESET_DISCLAIMER_EN, COMPLIANCE_RULESET_DISCLAIMER_ZH)}
            </p>
          </div>


          <header className="module-title">
            <div>
              <ShieldCheck size={16} />
              <h3>{t('Cross-cultural Diagnostics', '跨文化风险诊断')}</h3>
            </div>
          </header>
          {flow.status === 'analyzing' ? (
            <Skeleton label={t('Scanning cultural taboos & compliance claims…', '正在扫描文化禁忌、广告法合规与单位规范…')} />
          ) : risks.length ? (
            <>
              <div className="risk-overview">
                {levels.map((level, index) => (
                  <div key={level}>
                    <span className={`risk-level ${level.toLowerCase()}`}>{t(level, ['高危', '注意', '提示'][index])}</span>
                    <b>{risks.filter(r => r.level === level).length}</b>
                  </div>
                ))}
              </div>
              <div className="risk-list">
                {risks.map(risk => (
                  <details className="risk" key={risk.id}>
                    <summary>
                      <span className={`risk-level ${risk.level.toLowerCase()}`}>
                        {t(risk.level, risk.level === 'High' ? '高危' : risk.level === 'Medium' ? '注意' : '提示')}
                      </span>
                      <strong>{formatDimension(locale, risk.dimension)}</strong>
                      <ChevronDown size={15} />
                    </summary>
                    <div className="risk-body">
                      <dl>
                        <dt>{t('Source element', '命中的原文 / 视觉元素')}</dt>
                        <dd>{risk.original}</dd>
                        <dt>{t('Cross-cultural issue', '跨文化问题解析')}</dt>
                        <dd>{t(risk.explanation, risk.explanationZh ?? risk.explanation)}</dd>
                        <dt>{t('Recommended adaptation', '本地化修改建议')}</dt>
                        <dd>{t(risk.recommendation, risk.recommendationZh ?? risk.recommendation)}</dd>
                      </dl>
                    </div>
                  </details>
                ))}
              </div>
              <p className="module-note">
                {t('AI cross-cultural editorial audit. Legal review remains separate.', 'AI 跨文化传播与合规预审建议，正式投放前请结合当地法规复核。')}
              </p>
            </>
          ) : (
            <Empty icon={ShieldCheck} title={t('No diagnostics yet', '暂无跨文化诊断')}>
              {t(
                'Run localization to review claims, cultural taboos, visual fit, and units.',
                '开始本地化后，自动检测宣传合规、肤色/宗教禁忌、视觉审美与度量衡差异。',
              )}
            </Empty>
          )}
        </div></details>

        <details className="support-disclosure intelligence-module checklist-module">
          <summary>
            <strong>{t('Compliance & certification checklist', '出海合规准入清单')}</strong>
            <span>{t('{0} requirements extracted', '已提取 {0} 项准入核对', [String(complianceChecklist.length)])} <ChevronDown size={16} /></span>
          </summary>
          <div className="support-content">
            {checkStorageError && <p role="alert">{t('Unable to save locally', '无法保存到此浏览器')}</p>}
            {complianceChecklist.length > 0 ? (
              <>
                <header className="checklist-toolbar">
                  <p role="status">{t('Reviewed', '已核查')} {reviewedCount}/{complianceChecklist.length}</p>
                  <div className="checklist-export-actions">
                    <Button
                      onClick={() =>
                        downloadChecklistMarkdown(complianceChecklist, {
                          title: `${productCategoryLabel} · ${marketLabel}`,
                          productCategory: productCategoryLabel,
                          targetMarket: marketLabel,
                          completedIds,
                        })
                      }
                    >
                      <Download size={13} />
                      {t('Checklist (.md)', '导出清单 (.md)')}
                    </Button>
                    <Button
                      onClick={() =>
                        downloadChecklistCsv(complianceChecklist, {
                          productCategory: productCategoryLabel,
                          targetMarket: marketLabel,
                          completedIds,
                        })
                      }
                    >
                      <Download size={13} />
                      {t('Checklist (.csv)', '导出表格 (.csv)')}
                    </Button>
                  </div>
                </header>
                <div className="risk-overview">
                  {checklistLevels.map((lvl, idx) => (
                    <div key={lvl}>
                      <span className={`risk-level ${checklistRiskClasses[idx]}`}>
                        {checklistRiskLabels[idx]}
                      </span>
                      <b>{checklistSummary[lvl]}</b>
                    </div>
                  ))}
                </div>
                {complianceStages.map(stage => {
                  const items = complianceChecklist.filter(item => checklistStage(item.requirementName) === stage);
                  if (!items.length) return null;
                  return <section key={stage}>
                    <h4>{stageLabels[stage]} · {items.filter(item => completedIds.includes(item.id)).length}/{items.length}</h4>
                    <div className="checklist-list">
                  {items.map(item => {
                    const riskIndex = checklistLevels.indexOf(item.riskLevel);
                    return (
                      <LinkedCard href={item.zhihuSourceUrl} linkLabel={item.zhihuSourceTitle} key={item.id} className="checklist-item">
                        <div className="checklist-item-head">
                          <strong>{item.requirementName}</strong>
                          <span className="module-meta">{item.category}</span>
                        </div>
                        <label className="checklist-review">
                          <input type="checkbox" checked={completedIds.includes(item.id)}
                            aria-label={`${t('Reviewed', '已核查')} · ${item.requirementName}`}
                            onChange={event => {
                              const next = event.target.checked
                                ? [...completedIds, item.id] : completedIds.filter(id => id !== item.id);
                              setCheckStorageError(!saveChecks(JSON.stringify(next)));
                            }} />
                          {t('Reviewed', '已核查')}
                        </label>
                        <dl className="checklist-evidence">
                          <div>
                            <dt>{t('Source', '来源')}</dt>
                            <dd>
                              <span className="checklist-source-status">{t('Community lead · Unverified', '社区线索 · 待核验')}</span>
                              <a href={item.zhihuSourceUrl} target="_blank" rel="noopener noreferrer" className="zhihu-open-link checklist-source">
                                <span>{item.zhihuSourceTitle}</span>
                                <ExternalLink size={11} aria-hidden="true" />
                              </a>
                              {item.trigger && <p>{t('Trigger', '触发线索')} · {item.trigger}</p>}
                            </dd>
                          </div>
                          <div>
                            <dt>{t('Risk assessment', '风险判断')}</dt>
                            <dd><span className={`risk-level ${checklistRiskClasses[riskIndex]}`}>{checklistRiskLabels[riskIndex]}</span></dd>
                          </div>
                          <div>
                            <dt>{t('Action', '核查动作')}</dt>
                            <dd>{item.actionItem}</dd>
                          </div>
                        </dl>
                      </LinkedCard>
                    );
                  })}
                    </div>
                  </section>;
                })}
                <p className="module-note">
                  {t(
                    'Community-sourced checklist for operational planning. Verify requirements with an accredited lab or regulator.',
                    '以上清单严格从已命中知乎实战原帖中提取，仅供运营排期参考；发货前请向认证实验室或监管机构核实。',
                  )}
                </p>
              </>
            ) : (
              <Empty icon={ClipboardCheck} title={t('No Zhihu-backed compliance hits yet', '暂无知乎原帖命中的准入条款')}>
                {t(
                  'Requirements are extracted strictly from live Zhihu compliance discussions (no fabricated rules).',
                  '准入清单严格依赖真实知乎合规讨论帖触发（绝不凭空编造认证）。可点击下方按钮检索合规经验帖。',
                )}

              </Empty>
            )}
            <ComplianceSearch key={reviewScope} locale={locale} busy={zhihuLoading} onSearch={onRunComplianceQuery} />
          </div>
        </details>

        <ComplianceUpdates key={`${marketId}:${noticeCategory}`} market={marketId} category={noticeCategory} locale={locale} />

        <details className="support-disclosure intelligence-module zhihu-module"><summary><strong>{t('Zhihu seller references', '知乎出海实战引证')}</strong><span>{t('Sources & takeaways', '参考来源与避坑建议')} <ChevronDown size={16} /></span></summary><div className="support-content">
          <header className="module-title">
            <div>
              <BookOpenCheck size={16} />
              <h3>{t('Zhihu Seller Cases', '知乎出海实战引证')}</h3>
            </div>
            {zhihuInsights && (
              <span className={`zhihu-badge ${zhihuInsights.source === 'live' ? 'live' : 'fallback'}`}>
                {zhihuLoading && <LoaderCircle size={11} className="spin" />}
                {zhihuInsights.source === 'live'
                  ? t('Zhihu OpenAPI · Live', '知乎开放平台 · 实时')
                  : formatDegradedBadge(zhihuInsights.degradedReason)}
              </span>
            )}
          </header>

          {zhihuError && (
            <div className="zhihu-error-banner" role="alert">
              <span>
                <AlertCircle size={13} />
                {formatRequestError(zhihuError, 'search')}
              </span>
              <button type="button" className="zhihu-retry-btn" disabled={zhihuLoading} onClick={onRetryZhihuSearch}>
                <RotateCcw size={11} />
                {t('Retry', '重试')}
              </button>
            </div>
          )}

          {flow.status === 'analyzing' || (zhihuLoading && !zhihuInsights) ? (
            <Skeleton label={t('Searching Zhihu Open Platform for seller posts…', '正在通过知乎开放平台检索出海一线实战贴…')} />
          ) : zhihuInsights ? (
            <>
              <div className="zhihu-queries" role="group" aria-label={t('Zhihu search topics', '知乎检索主题')}>
                {zhihuInsights.suggestedQueries.filter(query => !/\bReddit\b/i.test(query)).map(q => (
                  <button
                    key={q}
                    type="button"
                    className="zhihu-query-chip"
                    aria-pressed={q === zhihuInsights.activeQuery}
                    disabled={zhihuLoading}
                    onClick={() => onSelectZhihuQuery(q)}
                  >
                    <Search size={11} />
                    <span>{q}</span>
                  </button>
                ))}
              </div>

              {zhihuInsights.matchScope === 'target'
                && <p>{t('Target market mentioned in the source', '来源提及目标市场')} · {marketLabel}</p>}
              {zhihuInsights.matchScope === 'product-only'
                && <p>{t('Product match · market unconfirmed', '商品匹配 · 市场未确认')}</p>}
              <div className="zhihu-list">
                {zhihuInsights.items.map(item => {
                  const isFallback = zhihuInsights.source === 'fallback';
                  const isSelected = !isFallback && selectedZhihuIds.includes(item.id);
                  return (
                    <LinkedCard href={item.url} linkLabel={item.title} key={item.id} className={`zhihu-card ${isSelected ? 'is-selected' : ''}`}>
                      <div className="zhihu-card-top">
                        <a href={item.url} target="_blank" rel="noopener noreferrer" className="zhihu-card-title">
                          <span>{item.title}</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                        {!isFallback && (
                          <button
                            type="button"
                            className={`zhihu-select-btn ${isSelected ? 'selected' : ''}`}
                            aria-pressed={isSelected}
                            onClick={() => onToggleZhihuSource(item)}
                          >
                            {isSelected && <Check size={11} />}
                            <span>
                              {isSelected
                                ? t('Cited', '已选入依据')
                                : t('Use post', '选作依据')}
                            </span>
                          </button>
                        )}
                      </div>
                      {!isFallback && item.livedContext && (
                        <div className="zhihu-lived-box">
                          <span className="zhihu-lived-tag">
                            <MapPin size={11} aria-hidden="true" />
                            {locale === 'zh' ? item.livedContext.label : item.livedContext.labelEn}
                          </span>
                          <span className="zhihu-lived-snippet">「{item.livedContext.snippet}」</span>
                        </div>
                      )}
                      <p className="zhihu-card-excerpt">{item.excerpt}</p>
                      {item.featuredComments?.length ? (
                        <details>
                          <summary>{t('Zhihu featured comments', '知乎精选评论')}</summary>
                          <ul>{item.featuredComments.map(comment => <li key={comment}>{comment}</li>)}</ul>
                        </details>
                      ) : null}
                      <footer className="zhihu-card-meta">
                        <span className="zhihu-type">
                          {isFallback
                            ? t('Built-in guide', '内置示例')
                            : item.contentType === 'Answer'
                              ? t('Answer', '回答')
                              : t('Column', '专栏')}
                        </span>
                        {!isFallback && item.author && (
                          <span className="zhihu-author" title={item.authorBadge || item.author}>
                            {item.author}
                            {item.authorBadge ? ` · ${item.authorBadge}` : ''}
                          </span>
                        )}
                        {!isFallback && item.createdAt && (
                          <span className="zhihu-author">
                            <time dateTime={item.createdAt}>{item.createdAt.slice(0, 10)}</time>
                            {item.mayBeOutdated ? ` · ${t('May be outdated', '可能已过期')}` : ''}
                            {item.editedAt && item.editedAt.slice(0, 10) > item.createdAt.slice(0, 10)
                              ? ` · ${t('Updated', '更新')} ${item.editedAt.slice(0, 10)}` : ''}
                          </span>
                        )}
                        {!isFallback &&
                          (item.voteUpCount > 0 ? (
                            <span className="zhihu-stat">
                              ▲ {item.voteUpCount} {t('upvotes', '赞同')}
                            </span>
                          ) : item.authorityLevel === '3' || item.authorityLevel === '4' ? (
                            <span className="zhihu-stat">{t('Verified insight', '高专度内容')}</span>
                          ) : null)}
                        <a href={item.url} target="_blank" rel="noopener noreferrer" className="zhihu-open-link">
                          {isFallback ? t('Search on Zhihu ↗', '到知乎搜索 ↗') : t('Post ↗', '原帖 ↗')}
                        </a>
                      </footer>
                    </LinkedCard>
                  );
                })}
              </div>

              {(() => {
                const carriedSources = selectedZhihuSources.filter(
                  s => !zhihuInsights.items.some(it => it.id === s.id),
                );
                if (!carriedSources.length) return null;
                return (
                  <div className="zhihu-carried-box">
                    <small className="zhihu-carried-label">
                      {t('Selected from other query tabs:', '跨主题已选原帖（点击 × 可取消）：')}
                    </small>
                    <div className="zhihu-carried-list">
                      {carriedSources.map(src => (
                        <span key={src.id} className="zhihu-carried-chip">
                          <a href={src.url} target="_blank" rel="noopener noreferrer">
                            @{src.author}《{src.title}》
                          </a>
                          <button
                            type="button"
                            onClick={() => onRemoveZhihuSource(src.id)}
                            aria-label={t(`Remove ${src.title}`, `取消选择 ${src.title}`)}
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {zhidaError && (
                <div className="zhihu-error-banner" role="alert">
                  <span>
                    <AlertCircle size={13} />
                    {formatRequestError(zhidaError, 'zhida')}
                  </span>
                  <button type="button" className="zhihu-retry-btn" disabled={zhidaLoading} onClick={onAskZhida}>
                    <RotateCcw size={11} />
                    {t('Retry', '重试')}
                  </button>
                </div>
              )}

              {zhihuInsights.zhidaBrief ? (
                <div className="zhida-box">
                  <div className="zhida-head">
                    <span>
                      <Sparkles size={13} />
                      <strong>{t('Zhihu Zhida · Checks to verify', '知乎直答 · 待核验线索')}</strong>
                    </span>
                    <small>
                      {zhihuInsights.zhidaSource === 'live'
                        ? t('AI summary', 'AI 提炼')
                        : formatDegradedBadge(zhihuInsights.zhidaDegradedReason)}
                    </small>
                  </div>
                  <p className="field-hint">{t(
                    'Verify requirements with the relevant authority or platform before publishing. This summary has no independently verified official citations.',
                    '本摘要未附独立核验的官方来源。发布前请向相应监管机构或平台核对适用要求。',
                  )}</p>
                  <p className="zhida-text">{zhihuInsights.zhidaBrief}</p>
                  <button
                    type="button"
                    className="skip-link zhida-refresh"
                    disabled={zhidaLoading}
                    onClick={onAskZhida}
                  >
                    {zhidaLoading ? <LoaderCircle size={12} className="spin" /> : <RotateCcw size={12} />}
                    {zhidaLoading
                      ? t('Synthesizing via Zhihu Zhida…', '正在重新调用知乎直答…')
                      : zhihuInsights.zhidaLocale && zhihuInsights.zhidaLocale !== locale
                        ? t('Refresh summary in English', '切换为中文避坑总结')
                        : t('Re-synthesize via Zhihu Zhida', '重新提炼')}
                  </button>
                </div>
              ) : (
                <Button
                  variant="outline"
                  className="zhida-trigger"
                  disabled={zhidaLoading}
                  onClick={onAskZhida}
                >
                  {zhidaLoading ? <LoaderCircle size={14} className="spin" /> : <Sparkles size={14} />}
                  {zhidaLoading
                    ? t('Synthesizing via Zhihu Zhida…', '正在调用知乎直答提炼…')
                    : t('Summarize 3 Takeaways via Zhihu Zhida', '调用「知乎直答」提炼 3 条避坑对策')}
                </Button>
              )}
            </>
          ) : !zhihuError ? (
            <Empty icon={BookOpenCheck} title={t('Zhihu seller cases standby', '等待匹配知乎出海实战案例')}>
              {t(
                'Diagnose a brief to pull real Zhihu cross-border seller discussions & compliance takeaways.',
                '启动本地化或加载案例后，自动检索知乎跨境一线答主的真实踩坑贴与原帖引证。',
              )}
            </Empty>
          ) : null}
        </div></details>

        <section id="draft-testing" tabIndex={-1} className="intelligence-module focus-group">
          <header className="module-title">
            <div>
              <UsersRound size={16} />
              <h3>{t('Test this draft', '测试这份草稿')}</h3>
            </div>
          </header>
          <p className="simulation-disclosure">{t('Audience responses are simulated, not real consumer research.', '受众反馈为模拟结果，不代表真实消费者调研。')}</p>
          <p className="focus-label">
            <FlaskConical size={13} />
            {isLive
              ? t('AI audience simulation · {0}', 'AI 模拟海外客群 · 当前渠道：{0}', [activeChannel])
              : t(`Simulated local consumer personas · ${activeChannel}`, `目标市场典型消费者画像反馈 · 当前渠道：${activeChannel}`)}
          </p>

          {(feedback.length > 0 || selectedZhihuIds.length > 0) && (
            <div className="focus-context-row">
              {selectedZhihuIds.length > 0 && (
                <span className="neutral-pill">
                  {t(
                    `${selectedZhihuIds.length} Zhihu post(s) selected for next live test`,
                    `已选 ${selectedZhihuIds.length} 篇知乎原帖供下次实时测试`,
                  )}
                </span>
              )}
              {feedback.length > 0 && testedChannel && (
                <span className="neutral-pill">
                  {t(`Tested: ${testedChannel}`, `已测渠道：${testedChannel}`)}
                </span>
              )}
              {(feedbackStatus === 'other-channel' || feedbackStatus === 'stale') && (
                <span className="focus-stale-pill">
                  {feedbackStatus === 'other-channel'
                    ? t('This channel has not been tested', '当前渠道未测试')
                    : t('Retest this version before refining', '请复测当前稿件后再采纳反馈')}
                </span>
              )}
            </div>
          )}

          <div className="focus-actions">
            <Button disabled={!canTest || testing || refining} onClick={onTest}>
              {testing ? <LoaderCircle size={15} className="spin" /> : <FlaskConical size={15} />}{' '}
              {testing
                ? t('Simulating audience feedback…', '正在模拟海外客群反馈…')
                : feedback.length
                  ? t('Re-run Virtual Test', '重新运行客群测试')
                  : t('Run Virtual Test', '运行虚拟客群测试')}
            </Button>
            <Button disabled={!canRefine || refining} onClick={onRefine} variant={canRefine ? 'default' : 'outline'}>
              {refining ? (
                <LoaderCircle size={15} className="spin" />
              ) : flow.status === 'refined' ? (
                <Check size={15} />
              ) : (
                <Sparkles size={15} />
              )}{' '}
              {refining
                ? t('Refining into Version 2…', '正在结合槽点精修版本 2…')
                : flow.status === 'refined'
                  ? t('Version 2 created', '已生成精修版本 2')
                  : t('Refine with Feedback', '采纳反馈一键优化')}
            </Button>
          </div>

          {!feedback.length &&
            (testing ? (
              <Skeleton label={t('Generating simulated audience reactions…', '正在生成模拟客群的反馈…')} />
            ) : (
              <Empty icon={UsersRound} title={t('Preview simulated audience reactions', '查看模拟海外客群的反馈')}>
                {t(
                  'Generate campaign copy to test how overseas buyers react before spending ad budget.',
                  '生成推广物料后，模拟当地消费者刷到广告的第一反应、槽点与信任顾虑。',
                )}
              </Empty>
            ))}

          <div className="feedback-list" aria-live="polite">
            {feedback.map(item => {
              const archetypeLabel = formatArchetype(item.persona.archetype);
              const liveSourceLookup = new Map<string, ZhihuSourceRef>(
                zhihuInsights?.source === 'live'
                  ? zhihuInsights.items.map(it => [
                      it.id,
                      {
                        id: it.id,
                        title: it.title,
                        url: it.url,
                        author: it.author,
                        authorBadge: it.authorBadge,
                        excerpt: it.excerpt,
                        livedContext: it.livedContext,
                      },
                    ])
                  : [],
              );
              const citedSources: ZhihuSourceRef[] =
                item.matchedSources && item.matchedSources.length > 0
                  ? item.matchedSources
                  : (item.sourceIds ?? []).map(id => liveSourceLookup.get(id)).filter((s): s is ZhihuSourceRef => Boolean(s));
              const rationaleText =
                t(item.sourceRationale ?? '', item.sourceRationaleZh ?? item.sourceRationale ?? '');
              return (
                <LinkedCard href={citedSources[0]?.url} linkLabel={citedSources[0]?.title ?? item.persona.name} key={item.persona.id} className="feedback">
                  <header>
                    <span className="avatar" aria-hidden="true">
                      {item.persona.initials}
                    </span>
                    <div className="feedback-persona-meta">
                      <div className="feedback-persona-top">
                        <strong>{item.persona.name}</strong>
                        {archetypeLabel && <span className="persona-archetype">{archetypeLabel}</span>}
                      </div>
                      <p>{t(item.persona.profile, item.persona.profileZh ?? item.persona.profile)}</p>
                    </div>
                  </header>

                  <p className="simulation-disclosure">{t('Simulated audience feedback', '模拟客群反馈')}</p>
                  <FeedbackEvidence
                    key={JSON.stringify([currentSnapshotKey, item.persona.id, item.comment])}
                    locale={locale}
                    sources={item.groundingStatus === 'grounded' ? citedSources : []}
                    reviewKey={currentSnapshotKey && item.testedSnapshotKey === currentSnapshotKey
                      ? JSON.stringify([currentSnapshotKey, item.persona.id, item.comment]) : undefined}
                  />
                  {item.scores && (
                    <div className="feedback-scores" aria-label={t('Simulated rubric scores (1-5)', '模拟评审参考分（1-5分）')}>
                      <span>
                        {t('Clarity', '清晰度')} <b>{item.scores.clarity}/5</b>
                      </span>
                      <span>
                        {t('Relevance', '相关性')} <b>{item.scores.relevance}/5</b>
                      </span>
                      <span>
                        {t('Trust', '可信度')} <b>{item.scores.trust}/5</b>
                      </span>
                      <small>{t('Simulated rubric', '模拟参考分')}</small>
                    </div>
                  )}

                  <details className="feedback-detail"><summary>{t('Evidence and context', '依据与背景')}</summary>
                  {citedSources.length > 0 ? (
                    <div className="feedback-source-box grounded">
                      <div className="feedback-source-head">
                        <span className="source-pill grounded">
                          <BookOpenCheck size={11} aria-hidden="true" />
                          {t('Public source · AI inference', '公开来源 · AI 推演')}
                        </span>
                        <small>
                          {t(
                            'The product critique is inferred from public discussion',
                            '针对本品的点评由 AI 根据公开讨论推演',
                          )}
                        </small>
                      </div>
                      <div className="feedback-source-links">
                        {citedSources.map(src => (
                          <a
                            key={src.id}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="feedback-source-link"
                          >
                            <span>
                              @{src.author}
                              {src.authorBadge ? ` · ${src.authorBadge}` : ''}《{src.title}》
                            </span>
                            <ExternalLink size={11} aria-hidden="true" />
                          </a>
                        ))}
                      </div>
                      {rationaleText && <p className="feedback-source-note">{rationaleText}</p>}
                    </div>
                  ) : (
                    <div className="feedback-source-box hypothesis">
                      <span className="source-pill hypothesis">
                        {t('Unverified hypothesis', '待验证假设')}
                      </span>
                      <small>
                        {t(
                          'No matching Zhihu post in current selection — simulated market hypothesis.',
                          '本轮未匹配到直接对应的知乎亲历原帖，属 AI 市场语境推演。',
                        )}
                      </small>
                    </div>
                  )}

                  </details>
                  <blockquote lang={locale}>“{t(item.comment, item.commentZh ?? item.comment)}”</blockquote>

                  {item.issue && (
                    <details className="feedback-issue"><summary>{t('Suggested improvement', '改进建议')}</summary>
                      <div className="feedback-issue-head">
                        <span className={`risk-level ${item.issue.severity.toLowerCase()}`}>
                          {formatSectionLabel(locale, item.issue.sectionLabel)}
                        </span>
                        {item.issue.quoteVerified && item.issue.quote && (
                          <span className="feedback-quote-verified">{t('Verbatim quote', '原句举证')}</span>
                        )}
                      </div>
                      {item.issue.quoteVerified && item.issue.quote && (
                        <p className="feedback-issue-quote" lang="en">
                          “{item.issue.quote.replace(/^[“"']+|[”"']+$/g, '')}”
                        </p>
                      )}
                      <p className="feedback-issue-dir">
                        {t(item.issue.suggestedDirection, item.issue.suggestedDirectionZh ?? item.issue.suggestedDirection)}
                      </p>
                    </details>
                  )}

                  <dl>
                    <dt>{t('Purchase interest', '购买意向')}</dt>
                    <dd>{t(item.purchaseInterest, item.purchaseInterestZh ?? item.purchaseInterest)}</dd>
                    <dt>{t('Message clarity', '表达清晰度')}</dt>
                    <dd>{t(item.messageClarity, item.messageClarityZh ?? item.messageClarity)}</dd>
                    <dt>{t('Trust concerns', '核心顾虑/槽点')}</dt>
                    <dd>{t(item.trustConcerns, item.trustConcernsZh ?? item.trustConcerns)}</dd>
                  </dl>

                  <button
                    type="button"
                    className="feedback-fix-btn"
                    disabled={!draftReady || feedbackStatus !== 'current' || testing || refining || copilotLoading}
                    onClick={() => onFixWithCopilot(item)}
                  >
                    <MessageSquareText size={13} />
                    {t('Fix this critique with Copy Copilot', '让文案助手修复此槽点')}
                  </button>
                </LinkedCard>
              );
            })}
          </div>

          {testing && !!feedback.length && (
            <p className="test-progress" role="status">
              <LoaderCircle size={14} className="spin" />
              {feedback.length} / 3 {t('responses', '条反馈')}
            </p>
          )}
        </section>
      </div>
    </aside>
  );
}
