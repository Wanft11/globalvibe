'use client';

import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Search } from 'lucide-react';
import type { Locale } from '@/domain/types';
import type { ComplianceSearchOutcome } from '@/lib/compliance-search';
import { translate } from './common';
import { Button } from './ui/button';

export function ComplianceSearch({ locale, onSearch, busy }: {
  locale: Locale;
  onSearch: () => Promise<ComplianceSearchOutcome>;
  busy: boolean;
}) {
  const t = translate(locale);
  const [status, setStatus] = useState<'idle' | 'loading' | ComplianceSearchOutcome>('idle');
  const epoch = useRef(0);
  const pending = useRef(false);
  useEffect(() => () => { epoch.current++; }, []);

  async function search() {
    if (pending.current) return;
    pending.current = true;
    const current = ++epoch.current;
    setStatus('loading');
    try {
      const next = await onSearch();
      if (current === epoch.current) setStatus(next === 'cancelled' ? 'idle' : next);
    } catch {
      if (current === epoch.current) setStatus('unavailable');
    } finally {
      if (current === epoch.current) pending.current = false;
    }
  }

  const loading = busy || status === 'loading';
  const message = loading ? t('Searching compliance discussions…', '正在检索合规讨论…')
    : status === 'empty' ? t('No matching compliance requirements found. Try another search or review the source discussions.', '未找到匹配的合规要求。可重试检索，或查看原帖讨论。')
    : status === 'found' ? t('Checklist updated from matching discussions.', '已根据匹配讨论更新清单。')
    : status === 'unavailable' ? t('Zhihu search request did not complete.', '知乎检索暂未完成，请重试。')
    : status === 'needs-brief' ? t('Add a product brief to start your campaign.', '请先添加商品简报，再检索合规讨论。') : '';

  return <div className="compliance-search-action" aria-busy={loading}>
    <Button onClick={() => void search()} disabled={loading}>
      {loading ? <LoaderCircle size={14} className="spin" /> : <Search size={14} />}
      {t('Search Zhihu compliance threads', '检索知乎跨境合规帖')}
    </Button>
    <p role="status" aria-live="polite" aria-atomic="true">{message}</p>
  </div>;
}
