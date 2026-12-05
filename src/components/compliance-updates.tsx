'use client';

import { useEffect, useRef, useState } from 'react';
import type { Locale } from '@/domain/types';
import { translate } from './common';
import { useReviewStorage } from './review-storage';
import { Button } from './ui/button';

type Update = { title: string; date: string; url: string; kind: string };
type UpdateFeed = { status: 'ok' | 'partial' | 'unavailable'; updates: Update[] };

export function ComplianceUpdates({ market, locale }: { market: string; locale: Locale }) {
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
      const response = await fetch(`/api/compliance-updates?market=${market}`, { signal: controller.signal });
      const data: UpdateFeed = await response.json();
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
    // The component is keyed by market.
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
    <div className="support-content">
      {supported ? <>
        {market === 'me' && <p>UAE Federal Tax Authority · UAE</p>}
        <p>{t('Monitored sources refresh hourly while this panel is open. Review the original notice for applicability.', '面板打开时每小时刷新所监测的数据源。请查阅公告原文核对适用范围。')}</p>
        <Button onClick={() => void check()} disabled={loading}>{loading ? t('Checking', '正在检查') : t('Check now', '立即检查')}</Button>
        {feed?.status === 'partial' && <p role="status">{t('Some regulatory sources are unavailable', '部分法规来源暂不可用')}</p>}
        {feed?.status === 'unavailable' && <p role="status">{t('Regulatory sources are unavailable', '法规来源暂不可用')}</p>}
        {feed?.status === 'ok' && !feed.updates.length && <p>{t('No notices returned by the monitored sources', '所监测的来源暂未返回公告')}</p>}
        {feed?.updates.length ? <ul>{feed.updates.map(item => <li key={id(item)}>
          <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>{' '}
          <small>{item.date.slice(0, 10)} · {item.kind}{!seenIds.has(id(item)) ? ` · ${t('Unread', '未核对')}` : ''}</small>
        </li>)}</ul> : null}
        {unread > 0 && <Button variant="ghost" onClick={() => {
          const ids = new Set([...(feed?.updates.map(id) ?? []), ...seenIds]);
          setStorageError(!markSeen([...ids].slice(0, 100).join('\n')));
        }}>{t('Mark reviewed', '标记已核对')}</Button>}
        {storageError && <p role="alert">{t('Unable to save locally', '无法保存到此浏览器')}</p>}
      </> : <p>{t('Automatic monitoring is unavailable for this market', '这个市场暂未接入自动监测')}</p>}
    </div>
  </details>;
}
