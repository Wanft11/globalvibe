import { Bookmark, ChevronRight, Heart, Home, ImageIcon, Mail, MessageCircle, MoreHorizontal, Music2, Search, Send, Share2, ShoppingBag, UserRound } from 'lucide-react';
import type { Locale, PlatformAsset, VisualTheme } from '@/domain/types';
import { CampaignVisual, formatSectionLabel, translate } from './common';

export function PlatformPreview({ asset, image, imageLabel, locale, theme, copyLanguage = 'en' }: {
  asset: PlatformAsset; image?: string; imageLabel: string; locale: Locale; theme: VisualTheme; copyLanguage?: Locale;
}) {
  const t = translate(locale);
  const field = (label: string) => asset.sections.find(section => section.label === label)?.text ?? '';
  const picture = <div className="post-product-image">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {image ? <img src={image} alt={imageLabel} /> : <div className="post-no-image"><ImageIcon size={25} /><span>{imageLabel}</span></div>}
  </div>;
  return <div className="platform-preview">
    <p className="preview-caption">{asset.channel} · {t('Live layout preview', '实时排版预览')}</p>
    {asset.channel === 'TikTok' ? <div lang={copyLanguage} className="platform-frame tiktok-frame">
      <div className="tiktok-top">{t('Following', '关注')} <strong>{t('For You', '推荐')}</strong><Search size={17} /></div>
      <div className="tiktok-cover">{picture}<span className="cover-note">{t('Cover layout · No video generated', '封面排版 · 尚未生成视频')}</span><h3>{field('3-second Hook')}</h3></div>
      <div className="tiktok-social" aria-hidden="true"><span className="post-avatar">G</span><Heart /><MessageCircle /><Bookmark /><Share2 /></div>
      <div className="tiktok-caption"><strong>@yourbrand</strong><p>{field('Video Script')}</p><div className="tiktok-cta">{field('CTA')} <ChevronRight size={14} /></div><span className="post-music"><Music2 size={12} /> Original sound · yourbrand</span></div>
      <div className="tiktok-bottom" aria-hidden="true"><Home /><Search /><MessageCircle /><UserRound /></div>
    </div> : asset.channel === 'Instagram' ? <div lang={copyLanguage} className="platform-frame instagram-frame">
      <div className="instagram-header"><span className="post-avatar">G</span><div><strong>yourbrand</strong><small>{t('Sponsored preview', '推广贴文预览')}</small></div><MoreHorizontal size={19} /></div>
      {asset.visual ? <CampaignVisual asset={asset} image={image} label={imageLabel} theme={theme} /> : picture}
      {asset.visual?.cta && <div className="instagram-link">{asset.visual.cta}<ChevronRight size={16} /></div>}
      <div className="instagram-icons" aria-hidden="true"><Heart /><MessageCircle /><Send /><Bookmark /></div>
      <div className="instagram-caption"><strong>yourbrand</strong><p>{field('Caption')}</p><p className="post-hashtags">{field('Hashtags')}</p></div>
    </div> : asset.channel === 'Website' ? <div lang={copyLanguage} className="platform-frame website-frame">
      <div className="website-browser"><span aria-hidden="true">● ● ●</span><span>yourbrand.com</span></div>
      <div className="website-header"><strong>YOURBRAND</strong><span>{t('Shop', '商店')}　{t('About', '关于')}　<ShoppingBag size={14} /></span></div>
      <div lang={copyLanguage} className={`website-hero theme-${theme}`}><span className="website-eyebrow">{t('PRODUCT COLLECTION', '产品系列')}</span><h3>{field('Hero Headline') || asset.visual?.headline}</h3><p>{field('Subheadline')}</p><span className="website-preview-cta">{field('CTA') || asset.visual?.cta}</span>{picture}</div>
      {!!field('Product Benefits') && <p className="website-benefits">{field('Product Benefits')}</p>}
    </div> : <div lang={copyLanguage} className="platform-frame text-post-frame"><div className="text-post-header">{asset.channel === 'Reddit' ? <MessageCircle size={20} /> : <Mail size={20} />}<strong>{asset.channel === 'Reddit' ? 'u/yourbrand · Brand team' : t('Email draft', '邮件草稿')}</strong></div>{asset.sections.map(section => <div className="text-post-section" key={section.label}><small>{formatSectionLabel(locale, section.label)}</small><p>{section.text}</p></div>)}</div>}
    <p className="preview-disclaimer">{t('Representative layout, not a published post. Your product image and draft update here as you edit. Actual platform rendering may differ.', '此为平台排版模拟，并非已发布截图。商品图与文案随编辑更新，实际平台显示可能不同。')}</p>
    {asset.channel === 'TikTok' && <p className="preview-disclaimer">{t('Script is shown as an expanded caption reference; no video or audio is generated.', '口播脚本以展开文案供参考；未生成视频或音频。')}</p>}
  </div>;
}
