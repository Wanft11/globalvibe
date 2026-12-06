import { localize } from './i18n';
import { languages } from './languages';
import type {
  Channel,
  ConsumerFeedback,
  ContentVersion,
  CulturalRisk,
  Locale,
  LocalizationConfig,
  PlatformAsset,
  ProductProfile,
  VisualTheme,
  ZhihuInsightPack,
  ZhihuReference,
  ZhihuSourceRef,
} from '@/domain/types';

export function getCurrentRevisionTraces(v1?: ContentVersion, v2?: ContentVersion) {
  return (v2?.revisionTraces ?? []).filter(trace =>
    v1?.assets.find(asset => asset.channel === trace.channel)
      ?.sections.some(section => section.label === trace.sectionLabel && section.text === trace.beforeText)
    && v2?.assets.find(asset => asset.channel === trace.channel)
      ?.sections.some(section => section.label === trace.sectionLabel && section.text === trace.afterText),
  );
}

export async function compressImageToDataUrl(srcOrFile: File | string, maxEdge = 960): Promise<string | undefined> {
  const objectUrl = typeof srcOrFile === 'string' ? undefined : URL.createObjectURL(srcOrFile);
  try {
    const img = await loadImage(objectUrl ?? srcOrFile as string);
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return undefined;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

const themePalettes: Record<
  VisualTheme,
  {
    bg: string;
    imageBg: string;
    title: string;
    body: string;
    ctaBg: string;
    ctaText: string;
    ctaBorder: string;
    tag: string;
  }
> = {
  indigo: {
    bg: '#25204b',
    imageBg: '#e7e3fc',
    title: '#ffffff',
    body: '#e1ddfa',
    ctaBg: 'rgba(255,255,255,0.12)',
    ctaText: '#ffffff',
    ctaBorder: 'rgba(255,255,255,0.34)',
    tag: '#bfb4fd',
  },
  travertine: {
    bg: '#f5f0e8',
    imageBg: '#ebe3d5',
    title: '#241f1a',
    body: '#5c5349',
    ctaBg: '#241f1a',
    ctaText: '#faf7f2',
    ctaBorder: '#241f1a',
    tag: '#8b7355',
  },
  obsidian: {
    bg: '#161b19',
    imageBg: '#242c29',
    title: '#f2f5f3',
    body: '#b8c4be',
    ctaBg: '#dce8e1',
    ctaText: '#161b19',
    ctaBorder: '#dce8e1',
    tag: '#86a897',
  },
};

function clampTokenToWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, withEllipsis = false): string {
  const suffix = withEllipsis ? '…' : '';
  if (ctx.measureText(text + suffix).width <= maxWidth) return text + suffix;
  let out = '';
  for (const ch of Array.from(text)) {
    if (ctx.measureText(out + ch + suffix).width > maxWidth) break;
    out += ch;
  }
  return out + suffix;
}

function splitOversizedTokens(ctx: CanvasRenderingContext2D, words: string[], maxWidth: number): string[] {
  const tokens: string[] = [];
  for (const word of words) {
    if (ctx.measureText(word).width <= maxWidth) {
      tokens.push(word);
      continue;
    }
    let chunk = '';
    for (const ch of Array.from(word)) {
      if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
        tokens.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    if (chunk) tokens.push(chunk);
  }
  return tokens;
}

function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (!rawWords.length || maxLines < 1) return [];
  const words = splitOversizedTokens(ctx, rawWords, maxWidth);
  if (maxLines === 1) {
    return [words.length > 1 ? clampTokenToWidth(ctx, words.join(' '), maxWidth, ctx.measureText(words.join(' ')).width > maxWidth) : words[0]];
  }
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        lines.push(
          ctx.measureText(rest).width <= maxWidth ? rest : clampTokenToWidth(ctx, rest, maxWidth, true),
        );
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawCoverOrContainImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  mode: 'cover' | 'contain',
) {
  const iw = img.naturalWidth || 1;
  const ih = img.naturalHeight || 1;
  const scale = mode === 'cover' ? Math.max(w / iw, h / ih) : Math.min((w * 0.88) / iw, (h * 0.88) / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'localchemy-asset'
  );
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function exportTikTokProductionBrief(opts: {
  productName: string;
  config: LocalizationConfig;
  versionNumber: ContentVersion['number'];
  asset: PlatformAsset;
}) {
  const { productName, config, versionNumber, asset } = opts;
  if (asset.channel !== 'TikTok') throw new Error('Expected a TikTok asset');
  const fields = new Map(asset.sections.map(section => [section.label, section.text.trim()]));
  const hook = fields.get('3-second Hook');
  const script = fields.get('Video Script');
  const direction = fields.get('Scene Direction');
  const cta = fields.get('CTA');
  if (!hook || !script || !direction || !cta) throw new Error('TikTok production brief requires four complete fields');

  const content = [
    `# ${productName} — TikTok production brief (V${versionNumber})`,
    '',
    `- Market: ${config.market.name}`,
    `- Audience: ${config.audience.name}`,
    `- Copy language: ${languages[config.copyLanguage ?? 'en'].native}`,
    '- Suggested framing: 9:16 vertical. Follow the shot notes and confirm the final runtime against recorded narration.',
    '',
    '## Shot notes',
    direction,
    '',
    '## Opening hook',
    hook,
    '',
    '## Voice-over and subtitle copy',
    script,
    '',
    '## End card',
    cta,
    '',
    '## Instructions for the video tool',
    '- Attach the actual product reference image and use it consistently for every shot.',
    '- Generate clean visuals. Add the voice-over, exact text, and caption timings in editing.',
    '- Use the supplied copy and product specifications. Verify any factual claim against the brief before production.',
    '- Keep text legible and clear of the right and bottom interface overlays.',
    '',
    'Draft. Confirm product appearance, claims, and subtitle timing before publishing.',
  ].join('\n');
  triggerDownload(new Blob([content], { type: 'text/markdown;charset=utf-8' }),
    `${slugify(productName)}-tiktok-production-${config.copyLanguage ?? 'en'}-v${versionNumber}.md`);
}

export function exportProductPageDraft(opts: {
  productName: string;
  config: LocalizationConfig;
  versionNumber: ContentVersion['number'];
  asset: PlatformAsset;
}) {
  const { productName, config, versionNumber, asset } = opts;
  if (asset.channel !== 'Website') throw new Error('Expected a Website asset');
  const fields = new Map(asset.sections.map(section => [section.label, section.text.trim()]));
  const headline = fields.get('Hero Headline') ?? '';
  const description = fields.get('Subheadline') ?? '';
  const bullets = (fields.get('Product Benefits') ?? '').split('\n')
    .map(line => line.trim().replace(/^[-*•]\s*/, '')).filter(Boolean);
  const cta = fields.get('CTA') ?? '';
  const missingFields = [
    ...(!headline && !productName.trim() ? ['title'] : []),
    ...(!description ? ['description'] : []),
    ...(!bullets.length ? ['bullets'] : []),
  ];
  const title = headline || productName.trim();
  const reviewWarnings = [
    ...([...title].length > 60 ? ['seoTitleOver60Characters'] : []),
    ...([...description].length > 155 ? ['seoDescriptionOver155Characters'] : []),
  ];
  const draft = {
    status: 'draft',
    productName,
    market: config.market.name,
    language: languages[config.copyLanguage ?? 'en'].html,
    version: versionNumber,
    content: { title, description, bullets, cta },
    seoCandidates: { title, description },
    missingFields,
    reviewWarnings,
  };
  triggerDownload(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json;charset=utf-8' }),
    `${slugify(productName)}-product-page-${config.copyLanguage ?? 'en'}-v${versionNumber}.json`);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function exportVisualPosterPng(opts: {
  asset: PlatformAsset;
  imageSrc?: string;
  theme: VisualTheme;
  productName: string;
  versionNumber: number;
  copyLanguage?: Locale;
}): Promise<boolean> {
  try {
    const { asset, imageSrc, theme, productName, versionNumber, copyLanguage = 'en' } = opts;
    if (!asset.visual || !imageSrc) return false;
    const palette = themePalettes[theme];
    const isInstagram = asset.channel === 'Instagram';
    const width = isInstagram ? 1080 : 1440;
    const height = isInstagram ? 1350 : 760;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);

    const imgX = isInstagram ? 0 : Math.round(width * 0.52);
    const imgY = 0;
    const imgW = isInstagram ? width : width - imgX;
    const imgH = isInstagram ? Math.round(height * 0.56) : height;

    ctx.fillStyle = palette.imageBg;
    ctx.fillRect(imgX, imgY, imgW, imgH);

    if (imageSrc) {
      const img = await loadImage(imageSrc);
      const isTransparentOrIcon = imageSrc.endsWith('.webp') || img.naturalWidth < 600;
      drawCoverOrContainImage(ctx, img, imgX, imgY, imgW, imgH, isTransparentOrIcon ? 'contain' : 'cover');
    }

    const copyX = isInstagram ? 72 : 84;
    const copyW = isInstagram ? width - 144 : Math.round(width * 0.52) - 156;
    const ctaH = 56;
    const maxCtaTop = height - ctaH - 42;
    let cursorY = isInstagram ? imgH + 54 : 88;

    ctx.fillStyle = palette.tag;
    ctx.font = '600 20px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    const tagLine = wrapCanvasLines(ctx, productName.toUpperCase(), copyW, 1)[0] ?? '';
    ctx.fillText(tagLine, copyX, cursorY);
    cursorY += 48;

    ctx.fillStyle = palette.title;
    const headlineSize = asset.visual.headline.length > 42 ? 46 : isInstagram ? 52 : 50;
    ctx.font = `600 ${headlineSize}px Georgia, "Iowan Old Style", serif`;
    const headlineLines = wrapCanvasLines(ctx, asset.visual.headline, copyW, 2);
    for (const line of headlineLines) {
      ctx.fillText(line, copyX, cursorY);
      cursorY += Math.round(headlineSize * 1.15);
    }
    cursorY += 12;

    ctx.fillStyle = palette.body;
    ctx.font = '500 24px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    const maxBenefitBottom = maxCtaTop - 18;
    for (const benefit of asset.visual.benefits.slice(0, 3)) {
      if (cursorY + 32 > maxBenefitBottom) break;
      const maxLinesForBenefit = cursorY + 68 <= maxBenefitBottom ? 2 : 1;
      const bulletLines = wrapCanvasLines(ctx, `•  ${benefit}`, copyW, maxLinesForBenefit);
      for (const line of bulletLines) {
        if (cursorY > maxBenefitBottom) break;
        ctx.fillText(line, copyX, cursorY);
        cursorY += 33;
      }
      cursorY += 4;
    }

    cursorY = Math.min(maxCtaTop, cursorY + 18);
    ctx.font = '600 23px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    const ctaPaddingX = 28;
    const arrowSuffix = '  →';
    const maxCtaTextW = Math.max(40, copyW - ctaPaddingX * 2 - Math.ceil(ctx.measureText(arrowSuffix).width));
    const rawCta = asset.visual.cta.trim();
    const fittedCta = clampTokenToWidth(ctx, rawCta, maxCtaTextW, ctx.measureText(rawCta).width > maxCtaTextW);
    const ctaLabel = `${fittedCta}${arrowSuffix}`;
    const ctaW = Math.min(copyW, Math.ceil(ctx.measureText(ctaLabel).width) + ctaPaddingX * 2);

    ctx.fillStyle = palette.ctaBg;
    ctx.strokeStyle = palette.ctaBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, copyX, cursorY, ctaW, ctaH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.ctaText;
    ctx.fillText(ctaLabel, copyX + ctaPaddingX, cursorY + 36, Math.max(1, ctaW - ctaPaddingX * 2));

    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;
    triggerDownload(
      blob,
      `${slugify(productName)}-${asset.channel.toLowerCase()}-${copyLanguage}-v${versionNumber}-${theme}.png`,
    );
    return true;
  } catch {
    return false;
  }
}

export function exportMarkdownBrief(opts: {
  productName: string;
  config: LocalizationConfig;
  version: ContentVersion;
  activeChannel: Channel;
  risks: CulturalRisk[];
  feedback?: ConsumerFeedback[];
  zhihuCitations?: ZhihuReference[];
  versions?: ContentVersion[];
  locale: Locale;
}) {
  const { productName, config, version, activeChannel, risks, feedback, locale } = opts;
  const isZh = locale === 'zh';
  const t = (english: string, chinese = english) => localize(locale, english, chinese);
  const asset = version.assets.find(a => a.channel === activeChannel) ?? version.assets[0];

  const lines: string[] = [
    `# Localchemy ${t('Cross-Border Localization Pack', '跨境营销本地化物料包')} — ${productName}`,
    '',
    `- **${t('Target Market', '目标市场')}**: ${isZh ? config.market.zh : config.market.name}`,
    `- **${t('Target Audience', '目标受众')}**: ${isZh ? config.audience.zh : config.audience.name}`,
    `- **${t('Version', '当前版本')}**: V${version.number} (${version.source === 'getrun'
      ? t('Live AI', '实时 AI') : t('Demo / simulated content', '演示 / 模拟内容')})`,
    `- **${t('Primary Channel', '导出渠道')}**: ${activeChannel}`,
    `- **${t('Campaign language', '文案语言')}**: ${languages[config.copyLanguage ?? 'en'].native}`,
    '',
  ];

  if (asset) {
    lines.push(`## 1. ${activeChannel} ${t('Campaign Copy', '推广物料（目标语言成稿）')}`);
    lines.push('');
    for (const sec of asset.sections) {
      lines.push(`### ${sec.label}`);
      lines.push(sec.text);
      lines.push('');
    }
    if (asset.visual) {
      lines.push(`### ${t('Artwork headline', '画面标题')}`, asset.visual.headline, '');
      lines.push(`### ${t('Artwork benefits', '画面卖点')}`, ...asset.visual.benefits.map(benefit => `- ${benefit}`), '');
      lines.push(`### ${t('Artwork call to action', '画面行动提示')}`, asset.visual.cta, '');
    }
    const notes = isZh ? asset.culturalNotesZh ?? asset.culturalNotes : asset.culturalNotes;
    if (notes?.length) {
      lines.push(`### ${t('Cross-Cultural Guidance', '跨文化传播提示')}`);
      for (const note of notes) lines.push(`- ${note}`);
      lines.push('');
    }
  }

  lines.push(`## 2. ${t('Selling Point Reconstruction', '卖点重构对照')}`);
  lines.push('');
  for (const sp of version.sellingPoints) {
    const reason = isZh ? sp.reasonZh ?? sp.reason : sp.reason;
    lines.push(`- **${t('Source', '原始卖点')}**: ${sp.original}`);
    lines.push(`  - **${t('Literal', '直译')}**: ${sp.literal}`);
    lines.push(`  - **${t('Localized', '本地化表达')}**: ${sp.localized}`);
    lines.push(`  - **${t('Rationale', '调整依据')}**: ${reason}`);
  }
  lines.push('');

  if (risks.length) {
    const levelLabelZh: Record<CulturalRisk['level'], string> = { High: '高危', Medium: '注意', Low: '提示' };
    const dimLabelZh: Record<CulturalRisk['dimension'], string> = {
      'Language & Tone': '语言与语态适配',
      'Cultural Sensitivity': '文化敏感度与禁忌',
      'Marketing Claims': '宣传合规与绝对化声明',
      'Visual Adaptation': '视觉审美本地化',
      'Units & Localization': '度量衡与本土规范',
    };
    lines.push(`## 3. ${t('Cross-Cultural Diagnostics', '跨文化风险诊断')}`);
    lines.push('');
    for (const r of risks) {
      const exp = isZh ? r.explanationZh ?? r.explanation : r.explanation;
      const rec = isZh ? r.recommendationZh ?? r.recommendation : r.recommendation;
      const lvl = isZh ? levelLabelZh[r.level] : r.level;
      const dim = isZh ? dimLabelZh[r.dimension] : r.dimension;
      lines.push(`- **[${lvl}] ${dim}** (${r.original})`);
      lines.push(`  - ${t('Issue', '说明')}: ${exp}`);
      lines.push(`  - ${t('Action', '建议')}: ${rec}`);
    }
    lines.push('');
  }

  if (feedback?.length) {
    lines.push(`## 4. ${t('Virtual Focus Group Feedback', '虚拟焦点小组反馈')}`);
    lines.push('');
    for (const fb of feedback) {
      const concern = isZh ? fb.trustConcernsZh ?? fb.trustConcerns : fb.trustConcerns;
      lines.push(`- **${fb.persona.name}** (${isZh ? fb.persona.profileZh ?? fb.persona.profile : fb.persona.profile}): "${fb.comment}"`);
      lines.push(`  - ${fb.groundingStatus === 'grounded' ? 'Source-supported simulation' : 'Unverified hypothesis / 待验证假设'}`);
      if (isZh && fb.commentZh) lines.push(`  - 中文参考: ${fb.commentZh}`);
      lines.push(`  - ${t('Trust Concern', '信任顾虑')}: ${concern}`);
    }
    lines.push('');
  }

  if (opts.zhihuCitations?.length) {
    lines.push(`## ${t('Zhihu sources', '知乎一线实战引证与溯源链接')}`, '');
    for (const item of opts.zhihuCitations) {
      const url = new URL(item.url);
      url.searchParams.set('utm_medium', 'openapi_platform');
      lines.push(`- [${item.title.replace(/[\[\]\r\n]/g, ' ')}](${url.href}) — ${item.author} (ID: ${item.id})`);
    }
    lines.push('');
  }
  if (opts.versions?.some(v => v.number === 1) && opts.versions.some(v => v.number === 2)) {
    lines.push(`## ${t('V1 → V2 copy comparison', 'V1 → V2 文案演进对照（知乎草稿复盘版）')}`, '');
    for (const draft of opts.versions) {
      lines.push(`### V${draft.number}`, '');
      for (const channelAsset of draft.assets) {
        lines.push(`#### ${channelAsset.channel}`, '');
        for (const section of channelAsset.sections) lines.push(`**${section.label}**`, section.text, '');
      }
      for (const point of draft.sellingPoints) {
        if (draft.number === 2) lines.push(`  ${point.groundingStatus === 'grounded' ? `Source IDs: ${point.sourceIds?.join(', ')}` : 'Unverified hypothesis / 待验证假设'}`);
        lines.push(`- ${point.original} → ${point.localized}`, `  ${point.reason}`, ...(point.reasonZh ? [`  ${point.reasonZh}`] : []));
      }
    }
  }
  const appliedSourceIds = [...new Set(feedback?.flatMap(item => item.sourceIds) ?? [])];
  if (appliedSourceIds.length) lines.push(`${t('Feedback source IDs (not proof of application)', '反馈关联来源（不代表已采纳）')}: ${appliedSourceIds.join(', ')}`, '');
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, `${slugify(productName)}-${activeChannel.toLowerCase().replace(/\s+/g, '-')}-${config.copyLanguage ?? 'en'}-v${version.number}.md`);
}

export function exportZhihuCaseDraftMarkdown(opts: {
  profile: ProductProfile;
  sourceDescription?: string;
  config: LocalizationConfig;
  versions: ContentVersion[];
  activeChannel: Channel;
  risks: CulturalRisk[];
  feedback?: ConsumerFeedback[];
  zhihuInsights?: ZhihuInsightPack;
  locale: Locale;
}) {
  const { profile, sourceDescription, config, versions, activeChannel, risks, feedback, zhihuInsights } = opts;
  const v1 = versions[0];
  const v2 = versions.find(v => v.number === 2);
  const titleZh = profile.nameZh ? `${profile.nameZh}（${profile.name}）` : profile.name;

  // Build lookup of real Zhihu sources for ID resolution, while separating actually cited posts
  const sourceMap = new Map<string, ZhihuSourceRef>();
  if (zhihuInsights?.source === 'live') {
    for (const it of zhihuInsights.items) {
      sourceMap.set(it.id, {
        id: it.id,
        title: it.title,
        url: it.url,
        author: it.author || '知乎出海答主',
        authorBadge: it.authorBadge,
        excerpt: it.excerpt,
        livedContext: it.livedContext,
      });
    }
  }
  const citedSourceMap = new Map<string, ZhihuSourceRef>();
  for (const fb of feedback ?? []) {
    for (const s of fb.matchedSources ?? []) {
      sourceMap.set(s.id, s);
      citedSourceMap.set(s.id, s);
    }
    for (const id of fb.sourceIds ?? []) {
      const resolved = sourceMap.get(id);
      if (resolved) citedSourceMap.set(id, resolved);
    }
  }
  for (const s of v2?.referencedSources ?? []) {
    sourceMap.set(s.id, s);
    citedSourceMap.set(s.id, s);
  }
  for (const tr of getCurrentRevisionTraces(v1, v2)) {
    for (const id of tr.sourceIds) {
      const resolved = sourceMap.get(id);
      if (resolved) citedSourceMap.set(id, resolved);
    }
  }

  const lines: string[] = [
    `# 【出海实战复盘】${titleZh} · ${config.market.zh}（${config.market.name}）跨文化本地化改稿全记录`,
    '',
    `> **发布审校提示 / Editorial Note**：本双语复盘初稿由 **Localchemy** 自动整理，供运营团队人工审阅后发布至知乎专栏或想法。文中所引知乎答主原帖为真实社区内容（保留原帖链接与作者署名），针对本商品的虚拟消费者点评系 AI 基于目标市场语境的推演参考，无匹配原帖支撑的观点已明确标为「待验证假设」。`,
    '',
    `- **商品 / Product**: ${titleZh}`,
    `- **目标市场与受众 / Market & Audience**: ${config.market.zh}（${config.market.name}） · ${config.audience.zh}（${config.audience.name}）`,
    `- **覆盖渠道 / Channels**: ${config.channels.join(', ')}（主看渠道：${activeChannel}）`,
    '',
  ];

  if (sourceDescription?.trim()) {
    lines.push('## 一、原始国内卖点简报与跨文化合规诊断（Brief & Compliance Diagnostics）');
    lines.push('');
    lines.push('**原始输入简报（Source Brief）**：');
    lines.push(`> ${sourceDescription.trim().replace(/\n+/g, ' ')}`);
    lines.push('');
  } else {
    lines.push('## 一、跨文化合规诊断（Cross-Cultural Diagnostics）');
    lines.push('');
  }

  if (risks.length) {
    const levelZh: Record<CulturalRisk['level'], string> = { High: '高危', Medium: '注意', Low: '提示' };
    for (const r of risks) {
      lines.push(`- **[${levelZh[r.level]} / ${r.level}] ${r.dimension}** — 命中原文：\`${r.original}\``);
      lines.push(`  - 中文解析：${r.explanationZh ?? r.explanation}`);
      lines.push(`  - English Diagnosis: ${r.explanation}`);
      lines.push(`  - 改造建议 / Action: ${r.recommendationZh ?? r.recommendation} (${r.recommendation})`);
    }
    lines.push('');
  }

  lines.push('## 二、参考的知乎在地经验与一线实战原帖（Referenced Zhihu Posts）');
  lines.push('');
  const sectionTwoSources = citedSourceMap.size > 0 ? [...citedSourceMap.values()] : [...sourceMap.values()];
  if (sectionTwoSources.length > 0) {
    if (citedSourceMap.size === 0) {
      lines.push('_当前检索到的知乎实时原帖参考（尚未绑定至具体点评或改句）：_');
    }
    for (const src of sectionTwoSources) {
      const badge = src.authorBadge ? `（${src.authorBadge}）` : '';
      lines.push(`- **[@${src.author}${badge}：《${src.title}》](${src.url})**`);
      if (src.livedContext) {
        lines.push(`  - 在地亲历线索（${src.livedContext.label} / ${src.livedContext.labelEn}）：「${src.livedContext.snippet}」`);
      }
      lines.push(`  - 摘要摘录：${src.excerpt}`);
    }
    lines.push('');
  } else if (zhihuInsights?.items.length) {
    lines.push('_当前环境未命中实时知乎原帖，以下为系统检索入口参考（非答主原帖引证）：_');
    for (const item of zhihuInsights.items) {
      lines.push(`- [${item.title}](${item.url}) — ${item.excerpt}`);
    }
    lines.push('');
  } else {
    lines.push('- 本轮未关联知乎原帖。');
    lines.push('');
  }

  if (zhihuInsights?.zhidaBrief) {
    lines.push('**知乎直答（Zhida）实操避坑提炼**：');
    lines.push(zhihuInsights.zhidaBrief);
    lines.push('');
  }

  lines.push('## 三、海外虚拟客群内测：原帖佐证推演 vs 待验证假设（Focus Group Simulation）');
  lines.push('');
  if (feedback?.length) {
    for (const fb of feedback) {
      const refs =
        fb.matchedSources?.length
          ? fb.matchedSources
          : (fb.sourceIds ?? []).map(id => sourceMap.get(id)).filter((s): s is ZhihuSourceRef => Boolean(s));
      const sourceTag = refs.length
        ? `知乎原帖依据 · AI 推演（引用：${refs.map(s => `[@${s.author}《${s.title}》](${s.url})`).join('、')}）`
        : '待验证假设 / Unverified Hypothesis（无直接匹配原帖）';
      const scoreText = fb.scores
        ? ` | 评分：清晰度 ${fb.scores.clarity}/5 · 相关性 ${fb.scores.relevance}/5 · 可信度 ${fb.scores.trust}/5`
        : '';
      lines.push(`### ${fb.persona.name} — ${fb.persona.profileZh ?? fb.persona.profile} (${fb.persona.profile})`);
      lines.push(`- **证据归属 / Attribution**: ${sourceTag}${scoreText}`);
      lines.push(`- **English Reaction**: "${fb.comment}"`);
      if (fb.commentZh) lines.push(`- **中文译文**: ${fb.commentZh}`);
      if (refs.length && (fb.sourceRationaleZh || fb.sourceRationale)) {
        lines.push(`- **原帖关联说明**: ${fb.sourceRationaleZh ?? fb.sourceRationale}`);
      }
      if (fb.issue) {
        lines.push(
          `- **指向字段 (${fb.issue.sectionLabel})**: ${fb.issue.quoteVerified && fb.issue.quote ? `\`"${fb.issue.quote}"\` → ` : ''}${fb.issue.suggestedDirectionZh ?? fb.issue.suggestedDirection}`,
        );
      }
      lines.push('');
    }
  } else {
    lines.push('_尚未运行海外虚拟客群内测。_');
    lines.push('');
  }

  lines.push('## 四、V1 → V2 逐句改稿溯源对照（Version 1 vs Version 2 Decision Trace）');
  lines.push('');
  if (v2) {
    const traces = getCurrentRevisionTraces(v1, v2);
    if (traces.length) {
      for (const tr of traces) {
        const trRefs = tr.sourceIds.map(id => sourceMap.get(id)).filter((s): s is ZhihuSourceRef => Boolean(s));
        const citeLine = trRefs.length
          ? trRefs.map(s => `[@${s.author}《${s.title}》](${s.url})`).join('、')
          : '模拟客群反馈（待验证假设 / Unverified Hypothesis）';
        lines.push(`### 改动字段：${tr.channel} · ${tr.sectionLabel}`);
        lines.push(`- **V1 修改前 (Before)**: ${tr.beforeText}`);
        lines.push(`- **V2 修改后 (After)**: **${tr.afterText}**`);
        lines.push(`- **改稿依据 (中文)**: ${tr.reasonZh ?? tr.reason}`);
        lines.push(`- **Revision Rationale (EN)**: ${tr.reason}`);
        lines.push(`- **关联出处 / Source**: ${citeLine}`);
        lines.push('');
      }
    }
    const summaryZh = v2.changesZh ?? v2.changes;
    if (summaryZh.length) {
      lines.push('**V2 整体优化要点 / Summary of V2 Improvements**：');
      v2.changes.forEach((enItem, i) => {
        const zhItem = v2.changesZh?.[i];
        lines.push(`- ${zhItem ? `${zhItem} / ` : ''}${enItem}`);
      });
      lines.push('');
    }
  } else {
    lines.push('_当前仅生成 V1 初稿；运行虚拟客群测试并点击「采纳反馈一键优化」后再次导出，即可自动附带 V1 → V2 逐句改稿与原帖溯源对照。_');
    lines.push('');
  }

  if (v1) {
    lines.push('## 五、中英双语卖点与多渠道成稿附录（Bilingual Assets Appendix）');
    lines.push('');
    lines.push('### 5.1 核心卖点重构（Selling Points: V1 vs V2）');
    v1.sellingPoints.forEach((sp1, idx) => {
      const sp2 = v2?.sellingPoints[idx];
      lines.push(`- **中文原句**: ${sp1.original}`);
      lines.push(`  - 字面直译 (Literal): ${sp1.literal}`);
      lines.push(`  - V1 本地化 (V1 EN): ${sp1.localized}`);
      if (sp2 && sp2.localized !== sp1.localized) {
        lines.push(`  - V2 精修版 (V2 EN): **${sp2.localized}** _(${sp2.reasonZh ?? sp2.reason})_`);
      }
    });
    lines.push('');

    const orderedChannels: Channel[] = Array.from(
      new Set<Channel>([
        activeChannel,
        ...config.channels,
        ...v1.assets.map(a => a.channel),
        ...(v2?.assets.map(a => a.channel) ?? []),
      ]),
    );
    lines.push('### 5.2 各渠道 V1 初稿 vs V2 终稿完整对照（Full Multi-Channel V1 & V2 Assets）');
    lines.push('');

    const activeTraces = v2 ? getCurrentRevisionTraces(v1, v2) : [];

    for (const ch of orderedChannels) {
      const v1Asset = v1.assets.find(a => a.channel === ch);
      const v2Asset = v2?.assets.find(a => a.channel === ch);
      if (!v1Asset && !v2Asset) continue;

      const primaryTag = ch === activeChannel ? '（主看渠道 / Active）' : '';
      lines.push(`#### 渠道：${ch}${primaryTag}`);
      lines.push('');

      const sections = (v2Asset ?? v1Asset)!.sections;
      for (const sec of sections) {
        const textV1 = v1Asset?.sections.find(s => s.label === sec.label)?.text;
        const textV2 = v2Asset?.sections.find(s => s.label === sec.label)?.text;
        const matchedTrace = activeTraces.find(tr => tr.channel === ch && tr.sectionLabel === sec.label);
        const traceRefs = (matchedTrace?.sourceIds ?? [])
          .map(id => sourceMap.get(id))
          .filter((s): s is ZhihuSourceRef => Boolean(s));

        lines.push(`- **${sec.label}**`);
        if (v2Asset && textV1 !== undefined && textV2 !== undefined) {
          if (textV1 === textV2) {
            lines.push(`  - V1 / V2（未改动 / Unchanged）：${textV2}`);
          } else {
            lines.push(`  - V1 初稿 (Before)：${textV1}`);
            lines.push(`  - V2 终稿 (After)：**${textV2}**`);
            if (matchedTrace) {
              lines.push(`  - 改句理由：${matchedTrace.reasonZh ?? matchedTrace.reason} (${matchedTrace.reason})`);
              if (traceRefs.length) {
                lines.push(
                  `  - 知乎原帖出处：${traceRefs.map(s => `[@${s.author}《${s.title}》](${s.url})`).join('、')}`,
                );
              }
            }
          }
        } else {
          lines.push(`  - V1 初稿：${textV1 ?? textV2 ?? ''}`);
        }
      }

      const finalAsset = v2Asset ?? v1Asset;
      if (finalAsset?.culturalNotesZh?.length || finalAsset?.culturalNotes?.length) {
        lines.push(`- **跨文化传播提示 / Cultural Guidance (${ch})**：`);
        const maxLen = Math.max(finalAsset.culturalNotesZh?.length ?? 0, finalAsset.culturalNotes?.length ?? 0);
        for (let i = 0; i < maxLen; i += 1) {
          const zhNote = finalAsset.culturalNotesZh?.[i];
          const enNote = finalAsset.culturalNotes?.[i];
          lines.push(`  - ${[zhNote, enNote].filter(Boolean).join(' / ')}`);
        }
      }
      lines.push('');
    }
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, `${slugify(profile.name)}-${config.copyLanguage ?? 'en'}-zhihu-bilingual-draft.md`);
}
