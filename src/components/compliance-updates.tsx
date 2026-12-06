'use client';

import { LinkedCard } from './linked-card';

import { useEffect, useRef, useState } from 'react';
import type { Locale } from '@/domain/types';
import { translate } from './common';
import { useReviewStorage } from './review-storage';
import { Button } from './ui/button';

type Update = { title: string; date: string; url: string; kind: string; topic?: [string, string] };
type UpdateFeed = { status: 'ok' | 'partial' | 'unavailable' | 'unsupported-category'; updates: Update[] };

export function ComplianceUpdates({ market, category, locale }: { market: string; category: string; locale: Locale }) {
  const t = translate(locale);
  const supported = ['us', 'uk', 'eu', 'me'].includes(market);
  const [open, setOpen] = useState(false);
  const [feed, setFeed] = useState<UpdateFeed>();
  const [loading, setLoading] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [seen, markSeen] = useReviewStorage(`globalvibe-regulatory-notices:${market}`);
  const request = useRef<AbortController | undefined>(undefined);

  async function check() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const params = new URLSearchParams({ market, category });
      const response = await fetch(`/api/compliance-updates?${params}`, { signal: controller.signal });
      const data: UpdateFeed = await response.json();
      if (data.updates.some(item => !item.topic)) throw new Error('Unscoped regulatory notices');
      if (!controller.signal.aborted) {
        setFeed(previous => data.status === 'unavailable' && previous
          ? { ...previous, status: 'unavailable' } : data);
      }
    } catch {
      if (!controller.signal.aborted) {
        setFeed(previous => ({ status: 'unavailable', updates: previous?.updates ?? [] }));
      }
    } finally {
      if (request.current === controller) {
        request.current = undefined;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    if (!supported || !open) return;
    // Refresh while monitoring is open. A closed browser has no background task.
    const interval = window.setInterval(() => { if (!document.hidden) void check(); }, 3_600_000);
    return () => {
      clearInterval(interval);
      request.current?.abort();
      request.current = undefined;
    };
    // The component is keyed by market and category.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, open]);

  const id = (item: Update) => `${item.url}|${item.date}`;
  const seenIds = new Set(seen.split('\n'));
  const unread = feed?.updates.filter(item => !seenIds.has(id(item))).length ?? 0;

  return <details className="support-disclosure intelligence-module" onToggle={event => {
    const current = event.currentTarget.open;
    setOpen(current);
    if (!current) setLoading(false);
    if (current && supported) void check();
  }}>
    <summary><strong>{t('Regulatory updates', '规则时效提醒')}</strong>{unread > 0 && <span>{t('Unread', '未核对')} {unread}</span>}</summary>
    <div className="support-content regulatory-content">
      {supported ? <>
        {market === 'me' && <p>UAE Federal Tax Authority · UAE</p>}
        <p>{t('Official notices from the last 90 days that match this product category. Refreshed hourly while open.', '只显示近 90 天内与当前商品类别匹配的官方公告。展开时每小时刷新。')}</p>
        <Button onClick={() => void check()} disabled={loading}>{loading ? t('Checking', '正在检查') : t('Check now', '立即检查')}</Button>
        {feed?.status === 'partial' && <p role="status">{t('Some regulatory sources are unavailable', '部分法规来源暂不可用')}</p>}
        {feed?.status === 'unavailable' && <p role="status">{t('Regulatory sources are unavailable', '法规来源暂不可用')}</p>}
        {feed?.status === 'unsupported-category' && <p>{t('Product-specific monitoring is not available for this category yet.', '当前商品类别暂未接入定向监测。')}</p>}
        {feed?.status === 'ok' && !feed.updates.length && <p>{t('No matching notices in the monitored sources.', '已监测的来源中，暂无与此商品类别匹配的公告。')}</p>}
        {feed?.updates.length ? <ul className="regulatory-notice-list">{feed.updates.map(item => <LinkedCard as="li" href={item.url} linkLabel={item.title} className="zhihu-card" key={id(item)}>
          <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>{' '}
          <small>{item.date.slice(0, 10)} · {
            item.kind === 'Proposed Rule' ? t('Proposed rule', '拟议规则')
              : item.kind === 'Rule' ? t('Final rule', '正式规则') : item.kind
          }{!seenIds.has(id(item)) ? ` · ${t('Unread', '未核对')}` : ''}</small>
          {item.topic && <p><strong>{t('Why it is shown', '为什么显示这条')}</strong> · {t(...item.topic)}</p>}
          {category === 'power-bank' && <p>{t(
            'First check whether it covers your battery type and shipping method.',
            '先确认公告是否涉及你的电池类型和运输方式。',
          )}</p>}
        </LinkedCard>)}</ul> : null}
        {unread > 0 && <Button variant="ghost" onClick={() => {
          const ids = new Set([...(feed?.updates.map(id) ?? []), ...seenIds]);
          setStorageError(!markSeen([...ids].slice(0, 100).join('\n')));
        }}>{t('Mark reviewed', '标记已核对')}</Button>}
        {storageError && <p role="alert">{t('Unable to save locally', '无法保存到此浏览器')}</p>}
      </> : <p>{t('Automatic monitoring is unavailable for this market', '这个市场暂未接入自动监测')}</p>}
    </div>
  </details>;
}
