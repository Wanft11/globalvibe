'use client';
import { ArrowRight, ArrowUpRight, Moon, Sun, Upload } from 'lucide-react';
import { useRef } from 'react';
import Link from 'next/link';
import type { ColorMode, Locale } from '@/domain/types';
import { Brand } from './brand';
import { SpinningGlobe } from './spinning-globe';
import { LanguageSelector } from './language-selector';
import { translate } from './common';
interface Props { locale: Locale; colorMode: ColorMode; onColorMode: () => void; onLanguage: (value: Locale) => void; onEnter: () => void; onUpload: (file: File) => void; onDemo: () => void; }
export function Welcome(p: Props) {
  const t = translate(p.locale);
  const upload = useRef<HTMLInputElement>(null);
  return <div className="welcome">
    <header className="welcome-nav">
      <Link className="welcome-wordmark" href="/" aria-label={t('Localchemy home', 'Localchemy 首页')}><Brand /></Link>
      <div className="welcome-nav-controls">
        <button className="welcome-theme-toggle" type="button" onClick={p.onColorMode} aria-pressed={p.colorMode === 'dark'} aria-label={p.colorMode === 'dark' ? t('Switch to light mode', '切换为浅色模式') : t('Switch to dark mode', '切换为深色模式')}>{p.colorMode === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button>
        <LanguageSelector locale={p.locale} onChange={p.onLanguage} />
        <button type="button" onClick={p.onEnter}>{t('Open studio', '进入工作台')} <ArrowUpRight size={14} /></button>
      </div>
    </header>
    <main id="welcome-main">
      <section className="welcome-hero" aria-labelledby="welcome-title">
        <div className="welcome-hero-left">
          <SpinningGlobe locale={p.locale} />
          <h1 id="welcome-title" className="welcome-company-name">Localchemy</h1>
          <p className="welcome-slogan">Go global. Feel local.</p>
          <p className="welcome-description">{t('Your product. A new audience. The right words.', '你的产品。全新受众。恰如其分的表达。')}<br />{t('Turn local insight into marketing that connects across borders.', '以本地洞察，连接跨越边界的营销灵感。')}</p>
          <div className="welcome-actions">
            <button className="welcome-primary" type="button" onClick={() => upload.current?.click()}><Upload size={17} />{t('Upload your product', '上传你的产品')}</button>
            <button className="welcome-example" type="button" onClick={p.onDemo}>{t('Explore an example campaign', '探索示例营销方案')}<ArrowRight size={17} /></button>
          </div>
          <input ref={upload} type="file" className="sr-only" tabIndex={-1} accept="image/png,image/jpeg,image/webp" aria-label={t('Upload product image', '上传商品图片')} onChange={e => { const file = e.target.files?.[0]; if (file) p.onUpload(file); e.target.value = ''; }} />
          <p className="welcome-format">{t('PNG, JPG or WebP · Or start with a', 'PNG、JPG 或 WebP · 也可以先')} <button type="button" onClick={p.onEnter}>{t('written brief', '填写商品简报')}</button></p>
        </div>
        <aside className="welcome-introduction" aria-labelledby="intro-title">
          <p className="intro-kicker">{t('LOCAL INSIGHT. GLOBAL IMPACT.', '本土洞察，全球共鸣。')}</p>
          <h2 id="intro-title">{t('More than translation.', '不止翻译。')}<br /><span>{t('A new way to connect.', '让好产品，被世界读懂。')}</span></h2>
          <p className="intro-lead">{t('Localchemy helps Chinese brands turn product strengths into ', 'Localchemy 帮助中国品牌将产品卖点转化为')}<strong>{t('marketing that feels local', '贴近当地文化的营销表达')}</strong>{t(' — from the first idea to a campaign ready for your next market.', '，从最初的灵感，到面向海外市场的多渠道营销方案。')}</p>
          <div className="intro-zhihu">
            <span className="intro-zhihu-label">{t('INSIGHT STARTS WITH', '洞察源于真实经验')}</span>
            <h3><span className="zhihu-wordmark">知乎</span><span>{t('Real questions. Better context.', '真实问题，更懂市场。')}</span></h3>
            <p>{t('Discover relevant community discussions with ', '通过')}<strong>{t('Zhihu Search', '知乎搜索')}</strong>{t(', then use ', '发现相关社区讨论，再借助')}<strong>{t('Zhida', '知乎直答')}</strong>{t(' to distil practical guidance for your product and market.', '提炼适合产品与目标市场的实用建议。')}</p>
            <span className="intro-evidence-note">{t('Live sources when connected. Examples are clearly labelled.', '接通后展示真实来源；示例内容始终明确标注。')}</span>
          </div>
          <ul className="intro-capabilities">
            <li><span>01</span><div><strong>{t('Cultural context', '跨文化洞察')}</strong><p>{t('Spot cultural risks before you publish.', '发布前识别文化差异与表达风险。')}</p></div></li>
            <li><span>02</span><div><strong>{t('Channel-ready creative', '多渠道内容创作')}</strong><p>{t('Adapt your message for TikTok, Instagram and beyond.', '为 TikTok、Instagram 等渠道重构表达。')}</p></div></li>
            <li><span>03</span><div><strong>{t('Creator collaboration', '创作者协作')}</strong><p>{t('Research prospects and prepare your next collaboration.', '研究潜在创作者，准备下一次品牌合作。')}</p></div></li>
          </ul>
        </aside>
      </section>
      <section className="welcome-grid" aria-label={t('From product to campaign', '从产品到营销方案')}>
        {[
          ['01', t('One product. New possibilities.', '一件产品。无限可能。'), t('Start with your product image or a few selling points.', '从一张商品图，或几条核心卖点开始。')],
          ['02', t('Across borders. Beyond translation.', '跨越国界。不止翻译。'), t('Shape your message around the people you want to reach.', '理解目标市场，让表达贴近当地受众。')],
          ['03', t('Every channel. A local voice.', '每个渠道。地道表达。'), t('Create for TikTok, Instagram, websites and more.', '为 TikTok、Instagram、网站等渠道创作物料。')],
        ].map(([number, title, description]) => <article key={number}><span>{number}</span><h2>{title}</h2><p>{description}</p></article>)}
      </section>
    </main>
    <footer className="welcome-footer"><span>Localchemy © {new Date().getFullYear()}</span><p>{t('AI-assisted workspace · Virtual audience feedback is simulated. Live AI and Zhihu sources require a connection; examples are labelled.', 'AI 辅助工作台 · 虚拟客群反馈为模拟结果。实时 AI 与知乎来源需接通服务；示例内容均有标注。')}</p><span>Go global. Feel local.</span></footer>
  </div>;
}
