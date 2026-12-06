'use client';

import { ArrowRight, ArrowUpRight, Moon, Sun, Upload } from 'lucide-react';
import { useRef } from 'react';
import Link from 'next/link';
import type { ColorMode, Locale } from '@/domain/types';
import { LocalchemyMark } from './localchemy-mark';
import { LanguageSelector } from './language-selector';
import { translate } from './common';

interface Props {
  locale: Locale;
  colorMode: ColorMode;
  onColorMode: () => void;
  onLanguage: (value: Locale) => void;
  onEnter: () => void;
  onUpload: (file: File) => void;
  onDemo: () => void;
}

export function Welcome(p: Props) {
  const t = translate(p.locale);
  const upload = useRef<HTMLInputElement>(null);
  return <div className="welcome">
    <header className="welcome-nav">
      <Link className="welcome-wordmark" href="/" aria-label="Localchemy"><LocalchemyMark className="welcome-nav-mark" /><span>Localchemy</span></Link>
      <div><span className="welcome-nav-note">{t('Made for a world of possibility', '让好产品，走向更远的世界')}</span>
        <button type="button" onClick={p.onColorMode} aria-pressed={p.colorMode === 'dark'} aria-label={p.colorMode === 'dark' ? t('Switch to light mode', '切换为浅色模式') : t('Switch to dark mode', '切换为深色模式')}>{p.colorMode === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button>
        <LanguageSelector locale={p.locale} onChange={p.onLanguage} />
        <button type="button" onClick={p.onEnter}>{t('Open studio', '进入工作台')} <ArrowUpRight size={14} /></button>
      </div>
    </header>
    <main id="welcome-main">
      <section className="welcome-hero" aria-labelledby="welcome-title">
        <LocalchemyMark className="welcome-brand-mark" />
        <h1 id="welcome-title" className="welcome-company-name">Localchemy</h1>
        <p className="welcome-slogan">Go global. Feel local.</p>
        <p className="welcome-description">{t('Your product. A new audience. The right words.', '你的产品。全新受众。恰如其分的表达。')}<br />{t('Turn local insight into marketing that connects across borders.', '以本地洞察，连接跨越边界的营销灵感。')}</p>
        <div className="welcome-actions">
          <button className="welcome-primary" type="button" onClick={() => upload.current?.click()}><Upload size={17} />{t('Upload your product', '上传你的产品')}</button>
          <button className="welcome-example" type="button" onClick={p.onDemo}>{t('Explore an example campaign', '探索示例营销方案')}<ArrowRight size={17} /></button>
        </div>
        <input ref={upload} type="file" className="sr-only" tabIndex={-1} accept="image/png,image/jpeg,image/webp" aria-label={t('Upload product image', '上传商品图片')} onChange={e => { const file = e.target.files?.[0]; if (file) p.onUpload(file); e.target.value = ''; }} />
        <p className="welcome-format">{t('PNG, JPG or WebP · Or start with a', 'PNG、JPG 或 WebP · 也可以先')} <button type="button" onClick={p.onEnter}>{t('written brief', '填写商品简报')}</button></p>
      </section>
      <section className="welcome-grid" aria-label={t('From product to campaign', '从产品到营销方案')}>
        {[
          ['01', t('One product. New possibilities.', '一件产品。无限可能。'), t('Start with your product image or a few selling points.', '从一张商品图，或几条核心卖点开始。')],
          ['02', t('Across borders. Beyond translation.', '跨越国界。不止翻译。'), t('Shape your message around the people you want to reach.', '理解目标市场，让表达贴近当地受众。')],
          ['03', t('Every channel. A local voice.', '每个渠道。地道表达。'), t('Create for TikTok, Instagram, websites and more.', '为 TikTok、Instagram、网站等渠道创作物料。')],
        ].map(([number, title, description]) => <article key={number}><span>{number}</span><h2>{title}</h2><p>{description}</p></article>)}
      </section>
    </main>
    <footer className="welcome-footer"><span>Localchemy © {new Date().getFullYear()}</span><p>{t('Demo workspace · Product analysis, cultural diagnostics and audience feedback are simulated. Live copy is available when configured.', '演示工作台 · 商品分析、文化诊断与受众反馈为模拟数据。配置后可使用实时 AI 文案。')}</p><span>Go global. Feel local.</span></footer>
  </div>;
}
