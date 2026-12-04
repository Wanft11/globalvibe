export const creatorPlatforms = ['Instagram', 'TikTok', 'YouTube'] as const;
export type CreatorPlatform = typeof creatorPlatforms[number];
export const collaborationStages = ['Discovered', 'Shortlisted', 'Drafted', 'Contacted', 'Replied', 'Agreed', 'Delivered', 'Declined'] as const;
export type CollaborationStage = typeof collaborationStages[number];
export interface CreatorRecord {
  id: string;
  name: string;
  platform: CreatorPlatform;
  profileUrl: string;
  email: string;
  category: string;
  market: string;
  evidence: string;
  evidenceUrl: string;
  source: 'imported' | 'search' | 'sample';
  discoveryMethod?: 'curated';
  addedAt: string;
  stage: CollaborationStage;
  notes: string;
  nextFollowUp: string;
  subject: string;
  body: string;
  draftSource?: 'ai' | 'template' | 'manual';
}
export function stageAfterDraft(stage: CollaborationStage): CollaborationStage {
  return ['Discovered', 'Shortlisted', 'Drafted'].includes(stage) ? 'Drafted' : stage;
}

export interface CollaborationBrief { merchant: string; objective: string; deliverables: string; budget: string; }

export function canonicalCreatorProfile(raw: string): { url: string; platform: CreatorPlatform } | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const parts = url.pathname.split('/').filter(Boolean);
    if (host === 'instagram.com' && parts.length === 1 && /^[a-z\d._]{1,30}$/i.test(parts[0]) && !['p','reel','reels','explore','accounts','stories','direct','about','legal'].includes(parts[0].toLowerCase())) return { url: `https://www.instagram.com/${parts[0].toLowerCase()}/`, platform: 'Instagram' };
    if (host === 'tiktok.com' && parts.length === 1 && /^@[a-z\d._]{1,30}$/i.test(parts[0])) return { url: `https://www.tiktok.com/${parts[0].toLowerCase()}`, platform: 'TikTok' };
    if (host === 'youtube.com' && ((parts.length === 1 && /^@[\p{L}\p{N}._-]{1,60}$/u.test(parts[0])) || (parts.length === 2 && parts[0] === 'channel' && /^UC[a-z\d_-]{20,30}$/i.test(parts[1])))) return { url: `https://www.youtube.com/${parts.join('/')}`, platform: 'YouTube' };
    return null;
  } catch { return null; }
}

export function publicEvidenceUrl(raw: string): string {
  try { const url = new URL(raw); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}
export function validBusinessEmail(value: string): boolean { return !value || /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(value); }

export function newCreator(input: { name: string; profileUrl: string; email?: string; category?: string; market?: string; evidence?: string; evidenceUrl?: string }, source: 'imported' | 'search' = 'imported'): CreatorRecord {
  const profile = canonicalCreatorProfile(input.profileUrl);
  if (!profile) throw new Error('Use a valid HTTPS Instagram, TikTok or YouTube creator profile URL.');
  if (!input.name.trim() || input.name.length > 150) throw new Error('Creator name is required (maximum 150 characters).');
  if (!validBusinessEmail(input.email ?? '')) throw new Error('Invalid business email.');
  return { id: profile.url, name: input.name.trim(), platform: profile.platform, profileUrl: profile.url, email: (input.email ?? '').trim(), category: (input.category ?? '').slice(0, 200), market: (input.market ?? '').slice(0, 200), evidence: (input.evidence ?? '').slice(0, 2000), evidenceUrl: publicEvidenceUrl(input.evidenceUrl ?? '') || profile.url, source, addedAt: new Date().toISOString(), stage: 'Discovered', notes: '', nextFollowUp: '', subject: '', body: '' };
}

/** RFC-style quoted CSV cells, including commas and newlines in evidence notes. */
export function parseCreatorCsv(text: string): { records: CreatorRecord[]; errors: string[] } {
  if (text.length > 200_000) throw new Error('CSV is too large. Use at most 200 KB.');
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  const csv = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (ch === '"') { if (quoted && csv[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (ch === ',' && !quoted) { row.push(cell); cell = ''; }
    else if (ch === '\n' && !quoted) { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (quoted) throw new Error('CSV has an unclosed quoted field.');
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  const headers = rows.shift()?.map(value => value.trim().toLowerCase()) ?? [];
  if (!headers.includes('profile_url') || !headers.includes('name')) throw new Error('CSV requires name and profile_url columns.');
  if (rows.length > 200) throw new Error('Import up to 200 creators at a time.');
  const records: CreatorRecord[] = [], errors: string[] = [];
  rows.forEach((values, index) => {
    if (values.every(value => !value.trim())) return;
    const value = (key: string) => values[headers.indexOf(key)]?.trim() ?? '';
    try { records.push(newCreator({ name: value('name'), profileUrl: value('profile_url'), email: value('business_email'), category: value('category'), market: value('market'), evidence: value('content_evidence'), evidenceUrl: value('evidence_url') })); }
    catch (error) { errors.push(`Row ${index + 2}: ${error instanceof Error ? error.message : 'Invalid record'}`); }
  });
  return { records, errors };
}

export function mergeCreators(existing: CreatorRecord[], incoming: CreatorRecord[]): CreatorRecord[] {
  const seen = new Set(existing.map(record => record.id));
  return [...existing, ...incoming.filter(record => { if (seen.has(record.id)) return false; seen.add(record.id); return true; })].slice(0, 500);
}

export function fitEvidence(creator: CreatorRecord, topic: string, market: string): { matchedTerms: string[]; marketMatch: boolean; unknownAudience: true } {
  const words = [...new Set(topic.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length >= 3 && !['the','and','for','with','product','creator'].includes(word)))];
  const evidence = `${creator.category} ${creator.evidence}`.toLowerCase();
  return { matchedTerms: words.filter(word => evidence.includes(word)).slice(0, 5), marketMatch: Boolean(creator.market.trim() && creator.market.toLowerCase().trim() === market.toLowerCase().trim()), unknownAudience: true };
}

const sentence = (value: string) => value.trim().replace(/[.!?。！？]+$/, '');

export function outreachTemplate(creator: CreatorRecord, brief: CollaborationBrief, product: string, market: string, t: (english: string, chinese?: string, values?: string[]) => string = (english, chinese, values) => { void chinese; return english.replace(/\{(\d+)\}/g, (_, i) => values?.[Number(i)] ?? ''); }) {
  const brand = brief.merchant || t('[Your brand]', '[你的品牌]');
  const reference = creator.evidence.trim()
    ? t('We would like to explore whether our campaign could be a fit for your published content.', '我们想了解此次合作是否适合你已发布的内容。')
    : t('We are exploring potential creator partnerships for an upcoming campaign.', '我们正在为即将开展的营销活动寻找达人合作伙伴。');
  return {
    subject: t('Collaboration inquiry: {0}', '合作邀约：{0}', [product]).slice(0, 180),
    body: [
      t('Hi {0},', '{0}，你好：', [creator.name]),
      t('I’m reaching out from {0}.', '我代表{0}与你联系。', [brand]) + ' ' + reference,
      t('We are introducing {0} to {1}.', '我们正在向{1}市场介绍{0}。', [product, market]),
      t('Campaign objective', '合作目标') + ': ' + (sentence(brief.objective) || t('[Confirm campaign objective]', '[请确认合作目标]')),
      t('Proposed deliverables', '拟定交付内容') + ': ' + (sentence(brief.deliverables) || t('[Confirm deliverables]', '[请确认交付内容]')),
      brief.budget ? t('Indicative budget for discussion: {0}.', '意向预算，待商议：{0}。', [brief.budget]) : t('We would welcome your rate card and proposed terms.', '欢迎提供你的报价与合作条件。'),
      t('Would you be interested in discussing availability, audience fit and collaboration terms?', '你是否有兴趣讨论档期、受众契合度与合作条件？'),
      t('Best,', '祝好，') + '\n' + t('[Your name]', '[你的姓名]') + '\n' + brand,
    ].join('\n\n'),
  };
}

export function outreachMailto(creator: CreatorRecord): string | null {
  if (!creator.email || !validBusinessEmail(creator.email) || creator.source === 'sample') return null;
  return `mailto:${encodeURIComponent(creator.email)}?subject=${encodeURIComponent(creator.subject.replace(/[\r\n]/g, ' '))}&body=${encodeURIComponent(creator.body)}`;
}

/** Only data, never access control: these records belong to this browser. */
export function parseStoredCreators(raw: string): { brief: CollaborationBrief; records: CreatorRecord[] } | null {
  try {
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.records) || data.records.length > 500) return null;
    const brief = data.brief;
    if (!brief || !['merchant','objective','deliverables','budget'].every(key => typeof brief[key] === 'string' && brief[key].length <= 2000)) return null;
    const records = data.records.filter((r: CreatorRecord) => r && typeof r.id === 'string' && typeof r.name === 'string' && typeof r.email === 'string' && r.email.length <= 320 && creatorPlatforms.includes(r.platform) && collaborationStages.includes(r.stage) && ['imported','search','sample'].includes(r.source) && ['profileUrl','category','market','evidence','evidenceUrl','addedAt','notes','nextFollowUp','subject','body'].every(key => typeof r[key as keyof CreatorRecord] === 'string' && String(r[key as keyof CreatorRecord]).length <= 12000) && (r.source === 'sample' || canonicalCreatorProfile(r.profileUrl)?.url === r.id));
    return { brief, records: records.map((record: CreatorRecord) => ({ ...record, evidenceUrl: publicEvidenceUrl(record.evidenceUrl) })) };
  } catch { return null; }
}
