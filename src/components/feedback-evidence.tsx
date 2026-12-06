'use client';

import { useState } from 'react';
import type { Locale, ZhihuSourceRef } from '@/domain/types';
import { translate } from './common';
import { useReviewStorage } from './review-storage';

export function FeedbackEvidence({ locale, sources, reviewKey }: {
  locale: Locale;
  sources: ZhihuSourceRef[];
  reviewKey?: string;
}) {
  const t = translate(locale);
  const [stored, save] = useReviewStorage(`globalvibe-feedback-review:${reviewKey ?? ''}`);
  const [error, setError] = useState(false);
  const hasZhihu = sources.some(source => evidencePlatform(source.url) === 'zhihu');
  const hasReddit = sources.some(source => evidencePlatform(source.url) === 'reddit');
  return (
    <div className="feedback-evidence">
      <div className="locale-chips">
        {hasZhihu && <span className="source-pill">{t('Practitioner experience · Zhihu', '从业者经验 · 知乎')}</span>}
        {hasReddit && <span className="source-pill">{t('Overseas public discussion · Reddit', '海外公开讨论 · Reddit')}</span>}
        <span className="source-pill">
          {stored ? t('Human verification recorded', '已记录真人验证') : t('Pending human verification', '待真人验证')}
        </span>
      </div>
      {reviewKey && (
        <details>
          <summary>{t('Human verification notes', '真人验证记录')}</summary>
          <form key={stored} onSubmit={event => {
            event.preventDefault();
            const note = String(new FormData(event.currentTarget).get('note') ?? '').trim();
            if (note) setError(!save(note));
          }}>
            <label>{t('Add the method and result', '填写验证方法与结果')}
              <textarea name="note" rows={2} required maxLength={600} defaultValue={stored} />
            </label>
            <div className="evidence-note-actions"><button type="submit">{t('Save', '保存')}</button>
            {stored && <button type="button" onClick={() => setError(!save(''))}>{t('Remove', '移除')}</button>}</div>
          </form>
          {error && <p role="alert">{t('Unable to save locally', '无法保存到此浏览器')}</p>}
        </details>
      )}
    </div>
  );
}

function evidencePlatform(raw: string) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.pathname.startsWith('/search')) return;
    if (url.hostname === 'zhihu.com' || url.hostname.endsWith('.zhihu.com')) return 'zhihu';
    if ((url.hostname === 'reddit.com' || url.hostname === 'www.reddit.com') &&
      /^\/r\/[^/]+\/comments\//.test(url.pathname)) return 'reddit';
  } catch { /* Legacy or missing source URL. */ }
}
