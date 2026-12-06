'use client';

import { LinkedCard } from './linked-card';

import {
  AlertCircle,
  Check,
  LoaderCircle,
  MessageSquareText,
  RotateCcw,
  SendHorizontal,
  ShieldAlert,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  AiMode,
  Channel,
  CopilotEdit,
  CopilotMessage,
  Locale,
  PlatformAsset,
  VisualTheme,
} from '@/domain/types';
import { copyDirections, previewCopyEdits } from '@/lib/copy-review';
import { PlatformPreview } from './platform-preview';
import { translate } from './common';
import { Button } from './ui/button';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

export function CopyCopilot({
  locale,
  copyLanguage,
  open,
  onOpenChange,
  channel,
  version,
  asset,
  aiMode,
  getrunConfigured,
  messages,
  loading,
  currentSnapshotKey,
  canUndo,
  undoLabel,
  onSend,
  onRetry,
  onManualDraft,
  onApply,
  onUndo,
  onDiscard,
  scope,
  onClearScope,
  visualTheme,
  image,
}: {
  locale: Locale;
  copyLanguage?: Locale;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  channel: Channel;
  version: 1 | 2;
  asset?: PlatformAsset;
  aiMode: AiMode;
  getrunConfigured: boolean;
  messages: CopilotMessage[];
  loading: boolean;
  currentSnapshotKey: string;
  canUndo: boolean;
  undoLabel?: string;
  onSend: (instruction: string) => void;
  onRetry: (message: CopilotMessage) => void;
  onManualDraft: (message: CopilotMessage) => void;
  onApply: (messageId: string, edits: CopilotEdit[]) => void;
  onUndo: () => void;
  onDiscard: (id: string) => void;
  scope?: { label: string; text?: string };
  onClearScope: () => void;
  visualTheme: VisualTheme;
  image?: string;
}) {
  const t = translate(locale);
  const [draft, setDraft] = useState('');
  const fabRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  const isLive = aiMode === 'live' && getrunConfigured;
  const [directionsOpen, setDirectionsOpen] = useState(false);
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const directions = asset ? copyDirections(asset) : [];

  useEffect(() => {
    if (!open) {
      if (wasOpen.current) {
        wasOpen.current = false;
        fabRef.current?.focus();
      }
      return;
    }
    wasOpen.current = true;
    inputRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onOpenChange(false);
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
          el => el.offsetParent !== null,
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || !panelRef.current.contains(document.activeElement))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !panelRef.current.contains(document.activeElement))) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKeyDown);

    const mql = window.matchMedia('(max-width: 900px)');
    const prevOverflow = document.body.style.overflow;
    const syncScrollLock = () => {
      document.body.style.overflow = mql.matches ? 'hidden' : prevOverflow;
    };
    syncScrollLock();
    mql.addEventListener('change', syncScrollLock);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      mql.removeEventListener('change', syncScrollLock);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [open, messages, loading]);

  function submitDraft() {
    const trimmed = draft.trim();
    if (!trimmed || loading || !asset) return;
    setDraft('');
    onSend(trimmed);
  }

  function formatErrorText(code: string) {
    if (code === 'quota') return t('Rate limit reached. Please retry shortly.', '触发频率限制，请稍后重试。');
    if (code === 'duplicate') return t('Duplicate request ignored. Please retry.', '请勿重复提交，可稍后重试。');
    if (code === 'timeout') return t('Request timed out. Please retry.', '请求超时，请点击重试。');
    return t('Could not generate copy suggestion. Please retry.', '文案优化请求未完成，请重试。');
  }

  return (
    <>
      {!open && (
        <button
          ref={fabRef}
          type="button"
          className="copilot-fab"
          onClick={() => onOpenChange(true)}
          aria-label={t('Open Copy Copilot', '打开文案优化助手')}
        >
          <MessageSquareText size={18} />
          <span>{t('Copy Copilot', '文案助手')}</span>
        </button>
      )}

      {open && (
        <>
          <div className="copilot-backdrop" aria-hidden="true" onClick={() => onOpenChange(false)} />
          <section
            ref={panelRef}
            className="copilot-panel"
            role="dialog"
            aria-modal="true"
            aria-label={t('Copy Copilot', '当前渠道文案优化助手')}
          >
            <header className="copilot-header">
              <div className="copilot-title-wrap">
                <div className="copilot-title-row">
                  <Sparkles size={15} />
                  <h3>{t('Copy Copilot', '文案优化助手')}</h3>
                  <span className={`copilot-mode-pill ${isLive ? 'live' : 'sim'}`}>
                    {isLive ? t('Live AI', '实时 AI') : t('Sim', '模拟')}
                  </span>
                </div>
                <p className="copilot-context">
                  {asset
                    ? t(`Optimizing: ${channel} · Version ${version}`, `正在优化：${channel} · 版本 ${version}`)
                    : t('Generate campaign copy or load a demo first', '请先加载演示案例或开始本地化')}
                </p>
              </div>
              <button
                type="button"
                className="copilot-close"
                onClick={() => onOpenChange(false)}
                aria-label={t('Close Copy Copilot', '关闭文案优化助手')}
              >
                <X size={16} />
              </button>
            </header>

            {scope && <div className="copilot-scope"><strong>{t('Editing field', '定向修改字段')}: {scope.label}</strong>{scope.text && <p>“{scope.text}”</p>}<button type="button" className="skip-link" onClick={onClearScope}>{t('Use entire channel', '改为整个渠道')}</button></div>}
            <div className="copilot-body" ref={scrollRef} aria-live="polite">
              {!asset ? (
                <div className="copilot-empty">
                  <MessageSquareText size={22} />
                  <strong>{t('Ready when your channel copy is ready', '生成渠道文案后即可对话微调')}</strong>
                  <p>
                    {t(
                      'Load a demo or run localization first, then refine tone, length, or angle with one-click diff apply.',
                      '先加载演示案例或运行本地化，即可针对当前选中渠道进行多轮口语化、去营销感、参数强化等定向改写，支持字段级 Diff 一键采纳与撤销。',
                    )}
                  </p>
                </div>
              ) : (
                <>
                  <div className="copilot-directions"><Button onClick={() => setDirectionsOpen(value => !value)} aria-expanded={directionsOpen} disabled={loading}>{t('Suggest optimization directions', '看看有哪些优化方向')}</Button>{directionsOpen && <div className="direction-options">{directions.map(direction => <button type="button" key={direction.id} disabled={loading} onClick={() => setDraft(direction.instruction)}><strong>{t(direction.en, direction.zh)}</strong><span>{t(direction.whyEn, direction.whyZh)}</span></button>)}</div>}</div>
                  {messages.length === 0 && (
                    <div className="copilot-welcome">
                      <p>
                        {t(
                          `Tell me how to refine your ${channel} copy. Suggestions stay grounded in your verified brief & compliance guardrails.`,
                          `告诉我你想怎么调整当前 ${channel} 文案。我会结合商品事实、高危合规红线与知乎引证给出字段级修改建议，绝不编造未核验认证。`,
                        )}
                      </p>

                    </div>
                  )}

                  {messages.map(msg => {
                    const isStale = Boolean(msg.snapshotKey && msg.snapshotKey !== currentSnapshotKey);
                    const msgChannel = msg.targetChannel ?? channel;
                    const chosen = selections[msg.id] ?? msg.edits?.map(edit => edit.label) ?? [];
                    const selectedEdits = msg.edits?.filter(edit => chosen.includes(edit.label)) ?? [];

                    return (
                      <LinkedCard href={msg.communityDraft?.url} linkLabel={msg.communityDraft?.title ?? t('Open source', '打开原文')} key={msg.id} className={`copilot-msg ${msg.role}`}>
                        {msg.communityDraft && (
                          <p className="copilot-msg-text">
                            <strong>{msg.communityDraft.title}</strong>{' '}
                            {msg.communityDraft.url && <a href={msg.communityDraft.url} target="_blank" rel="noreferrer">{t('Open source', '打开原文')}</a>}
                          </p>
                        )}
                        {msg.errorCode ? (
                          <div className="copilot-error-card" role="alert">
                            <span>
                              <AlertCircle size={13} />
                              {formatErrorText(msg.errorCode)}
                            </span>
                            {msg.retryInstruction && (
                              <button
                                type="button"
                                className="zhihu-retry-btn"
                                disabled={loading || isStale}
                                onClick={() => onRetry(msg)}
                              >
                                <RotateCcw size={11} />
                                {t('Retry', '重试')}
                              </button>
                            )}
                            {msg.communityDraft && (
                              <Button variant="outline" disabled={loading || isStale} onClick={() => onManualDraft(msg)}>
                                {msg.communityDraft.edit ? t('Preview manual draft', '查看手动草稿') : t('Edit the field manually', '打开字段手动编辑')}
                              </Button>
                            )}
                          </div>
                        ) : (
                          <>
                            {msg.role === 'assistant' && (msg.source || msg.targetChannel) && (
                              <div className="copilot-msg-meta">
                                {msg.targetChannel && (
                                  <span>
                                    {msg.targetChannel}
                                    {msg.targetVersion ? ` · V${msg.targetVersion}` : ''}
                                  </span>
                                )}
                                {msg.source && (
                                  <span className={`copilot-mode-pill ${msg.source === 'live' ? 'live' : 'sim'}`}>
                                    {msg.source === 'live' ? t('Live AI', '实时 AI') : t('Sim', '模拟')}
                                  </span>
                                )}
                              </div>
                            )}
                            <p className="copilot-msg-text">{msg.content}</p>
                            {msg.blockedReason && (
                              <div className="copilot-guardrail" role="status">
                                <ShieldAlert size={13} />
                                <span>{msg.blockedReason}</span>
                              </div>
                            )}
                            {msg.discarded && <p className="copilot-stale-note">{t('Proposal discarded. Your draft was unchanged.', '已放弃该提案，草稿未变。')}</p>}
                            {!msg.discarded && msg.edits && msg.edits.length > 0 && (
                              <div className="copilot-edits">
                                {msg.edits.map(edit => (
                                  <div key={edit.label} className="copilot-diff-card">
                                    <div className="copilot-diff-head">
                                      <label className="proposal-choice"><input type="checkbox" checked={chosen.includes(edit.label)} disabled={msg.applied || isStale} onChange={e => setSelections(prev => ({ ...prev, [msg.id]: e.target.checked ? [...chosen, edit.label] : chosen.filter(label => label !== edit.label) }))} />{edit.label}</label>
                                      <span>{edit.reason}</span>
                                    </div>
                                    {edit.oldText && (
                                      <div className="copilot-diff-row old">
                                        <span className="copilot-diff-tag">{t('Before', '修改前')}</span>
                                        <del className="copilot-diff-old" lang="en">{edit.oldText}</del>
                                      </div>
                                    )}
                                    <div className="copilot-diff-row new">
                                      <span className="copilot-diff-tag">{t('After', '修改后')}</span>
                                      <ins className="copilot-diff-new" lang="en">{edit.newText}</ins>
                                    </div>
                                  </div>
                                ))}
                                {asset && !isStale && !msg.applied && <details className="proposal-preview"><summary>{t('Preview selected changes', '预览勾选后的发布效果')}</summary><PlatformPreview copyLanguage={copyLanguage} asset={previewCopyEdits(asset, selectedEdits)} image={image} imageLabel={t('Campaign product image', '营销商品图')} locale={locale} theme={visualTheme} /></details>}
                                <div className="copilot-apply-row">
                                  {msg.applied ? (
                                    <span className="copilot-applied-badge">
                                      <Check size={12} />
                                      {t(`Applied to ${msgChannel}`, `已应用到 ${msgChannel}`)}
                                    </span>
                                  ) : isStale ? (
                                    <span className="copilot-stale-note">
                                      {t('Copy or channel changed — regenerate to apply', '文案或渠道已变化，请重新生成后再应用')}
                                    </span>
                                  ) : (
                                    <><Button disabled={!selectedEdits.length || loading} onClick={() => onApply(msg.id, selectedEdits)}>
                                      <Check size={13} />
                                      {t(`Apply selected (${selectedEdits.length})`, `应用勾选修改（${selectedEdits.length}）`)}
                                    </Button><Button variant="ghost" onClick={() => setDraft(t('Keep this direction, but change ', '保留这个方向，但请调整 '))}>{t('Revise instruction', '继续调整要求')}</Button><Button variant="ghost" onClick={() => onDiscard(msg.id)}>{t('Discard', '放弃提案')}</Button></>
                                  )}
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </LinkedCard>
                    );
                  })}

                  {loading && (
                    <div className="copilot-loading" role="status">
                      <LoaderCircle size={14} className="spin" />
                      <span>{t(`Refining ${channel} copy…`, `正在定向打磨 ${channel} 文案…`)}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {canUndo && (
              <div className="copilot-undo-bar">
                <span>{t(`Updated ${undoLabel ?? channel}`, `已更新 ${undoLabel ?? channel}`)}</span>
                <button type="button" className="copilot-undo-btn" onClick={onUndo}>
                  <Undo2 size={12} />
                  {t('Undo', '撤销上次修改')}
                </button>
              </div>
            )}

            <form
              className="copilot-composer"
              onSubmit={e => {
                e.preventDefault();
                submitDraft();
              }}
            >
              <textarea
                ref={inputRef}
                rows={2}
                value={draft}
                maxLength={500}
                disabled={!asset || loading}
                aria-label={t(`Instruction to refine ${channel} copy`, `输入 ${channel} 文案修改指令`)}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                    e.preventDefault();
                    submitDraft();
                  }
                }}
                placeholder={
                  asset
                    ? t(`Ask to refine ${channel} copy… (Enter to send)`, `输入修改指令，如“把 ${channel} 开头改得更口语化”…`)
                    : t('Generate campaign copy first…', '请先生成推广物料…')
                }
              />
              <Button
                type="submit"
                className="copilot-send-btn"
                disabled={!asset || loading || !draft.trim()}
                aria-label={t('Send instruction', '发送修改指令')}
              >
                {loading ? <LoaderCircle size={15} className="spin" /> : <SendHorizontal size={15} />}
              </Button>
            </form>
          </section>
        </>
      )}
    </>
  );
}
