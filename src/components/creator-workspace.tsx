'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Download, FilePlus2, LoaderCircle, Mail, Search, UsersRound } from 'lucide-react';
import type { Locale, LocalizationResult, PlatformAsset } from '@/domain/types';
import { collaborationStages, stageAfterDraft, creatorPlatforms, fitEvidence, mergeCreators, newCreator, outreachMailto, outreachTemplate, parseCreatorCsv, parseStoredCreators, type CollaborationBrief, type CollaborationStage, type CreatorPlatform, type CreatorRecord } from '@/domain/creators';
import { translate } from './common';
import { demoCollaboration } from '@/domain/demo-collaborations';
import { Button } from './ui/button';

const stageZh: Record<CollaborationStage, string> = { Discovered: '待评估', Shortlisted: '已入围', Drafted: '已起草', Contacted: '已联系（手动记录）', Replied: '已回复', Agreed: '已达成意向', Delivered: '已交付', Declined: '不合作' };

export function CreatorWorkspace({ locale, result, asset, liveAi }: { locale: Locale; result: LocalizationResult; asset?: PlatformAsset; liveAi: boolean }) {
  const t = translate(locale);
  const contentT = translate(result.config.copyLanguage ?? 'en');
  const campaignKey = `globalvibe-creators-v1:${encodeURIComponent(`${result.profile.name}|${result.config.market.id}|${result.config.audience.id}|${result.config.audience.name}`)}`;
  const [brief, setBrief] = useState<CollaborationBrief>({ merchant: '', objective: '', deliverables: '', budget: '' });
  const [briefOpen, setBriefOpen] = useState(true);
  const [records, setRecords] = useState<CreatorRecord[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [storageProblem, setStorageProblem] = useState(false);
  const [view, setView] = useState<'discover' | 'shortlist' | 'pipeline'>('discover');
  const [platform, setPlatform] = useState<CreatorPlatform>('Instagram');
  const [topic, setTopic] = useState(result.profile.name);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<'search' | 'draft'>();
  const [message, setMessage] = useState('');
  const [searchResults, setSearchResults] = useState<CreatorRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeId, setActiveId] = useState<string>();
  const [importText, setImportText] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [form, setForm] = useState({ name: '', profileUrl: '', email: '', category: '', market: '', evidence: '', evidenceUrl: '' });
  const request = useRef<AbortController | null>(null);
  const selected = records.find(record => record.id === activeId);
  const selectedPanel = useRef<HTMLElement>(null);
  const market = result.config.market.name;

  // Browser storage is an external source, hydrated after SSR and persisted after user edits.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    try {
      const raw = localStorage.getItem(campaignKey);
      if (raw) {
        const saved = parseStoredCreators(raw);
        if (saved) {
          const sample = result.profile.demoId ? demoCollaboration(result.profile.demoId, result.profile.name, market) : undefined;
          setBrief(saved.brief.merchant || !sample ? saved.brief : sample.brief);
          setRecords(sample ? mergeCreators(saved.records.filter(record => !(record.source === 'sample' && record.id.startsWith(`demo-${result.profile.demoId}-`))), sample.records) : saved.records);
          setBriefOpen(!saved.brief.merchant);
        }
        else setStorageProblem(true);
      } else if (result.profile.demoId) {
        const sample = demoCollaboration(result.profile.demoId, result.profile.name, market);
        setBrief(sample.brief); setRecords(sample.records);
      }
    } catch { setStorageProblem(true); }
    setHydrated(true);
    const controller = new AbortController();
    fetch('/api/creators', { signal: controller.signal, cache: 'no-store' }).then(response => response.json()).then(data => setConfigured(Boolean(data.discoveryConfigured))).catch(() => setConfigured(false));
    return () => { controller.abort(); request.current?.abort(); };
  }, [campaignKey, result.profile.demoId, result.profile.name, market]);

  useEffect(() => {
    if (!hydrated || storageProblem) return;
    try { localStorage.setItem(campaignKey, JSON.stringify({ brief, records })); }
    catch { setStorageProblem(true); }
  }, [brief, records, hydrated, campaignKey, storageProblem]);

  /* eslint-enable react-hooks/set-state-in-effect */

  function patch(id: string, changes: Partial<CreatorRecord>) { setRecords(prev => prev.map(record => record.id === id ? { ...record, ...changes } : record)); }
  function shortlist(record: CreatorRecord) {
    setRecords(prev => {
      const all = mergeCreators(prev, [record]);
      return all.map(item => item.id === record.id && item.stage === 'Discovered' ? { ...item, stage: 'Shortlisted' } : item);
    });
    setActiveId(record.id); setView('shortlist'); setMessage(t('Added to this campaign’s shortlist.', '已加入此营销项目的合作名单。'));
  }
  async function search() {
    if (busy || !configured) return;
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setBusy('search'); setMessage(''); setSearchResults([]);
    try {
      const response = await fetch('/api/creators', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: topic, market, platform }), signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error === 'quota' ? t('Search rate limit reached. Retry later.', '检索频率受限，请稍后重试。') : t('Search unavailable. Use manual import or research links.', '检索暂不可用，可使用手动导入或研究链接。'));
      setSearchResults(data.records ?? []); setSearchQuery(data.query ?? topic);
      setMessage(t(`${data.records?.length ?? 0} profile results. Search snippets are evidence to review, not verified audience data.`, `找到 ${data.records?.length ?? 0} 个主页结果。检索摘要待人工审阅，不代表受众数据已核验。`));
    } catch (error) { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : t('Search failed.', '检索失败。')); }
    finally { if (!controller.signal.aborted) setBusy(undefined); }
  }
  async function generateDraft() {
    if (!selected || busy) return;
    if (!brief.merchant.trim() || !brief.objective.trim() || !brief.deliverables.trim()) { setBriefOpen(true); setMessage(t('Complete brand, objective and deliverables first.', '请先填写品牌、目标与交付要求。')); return; }
    if (!liveAi) {
      const draft = outreachTemplate(selected, brief, result.profile.name, market, contentT);
      patch(selected.id, { ...draft, stage: stageAfterDraft(selected.stage), draftSource: 'template' });
      setMessage(t('Template prepared; no AI call was made. Review before using.', '已生成模板，未调用 AI。请审阅后使用。')); return;
    }
    const controller = new AbortController(); request.current = controller; setBusy('draft'); setMessage('');
    try {
      const response = await fetch('/api/campaign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: JSON.stringify({ stage: 'creator-outreach', locale, copyLanguage: result.config.copyLanguage ?? 'en', market, productName: result.profile.name, ...brief, creatorName: selected.name, creatorEvidence: selected.evidence, evidenceUrl: selected.evidenceUrl }) });
      const data = await response.json();
      if (!response.ok || !data.result) throw new Error(t('AI drafting unavailable. Your existing draft is preserved; use the template option.', 'AI 起草暂不可用，已有草稿已保留。可使用模板。'));
      patch(selected.id, { subject: data.result.subject, body: data.result.body, draftSource: 'ai', stage: stageAfterDraft(selected.stage) });
      setMessage(data.result.reason);
    } catch (error) { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : t('Draft failed.', '起草失败。')); }
    finally { if (!controller.signal.aborted) setBusy(undefined); }
  }
  function exportWorkspace() {
    const blob = new Blob([JSON.stringify({ campaign: result.profile.name, market, brief, records }, null, 2)], { type: 'application/json' });
    const href = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = href; anchor.download = 'globalvibe-creator-collaborations.json'; anchor.click(); setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  function sampleWorkflow() {
    const sample: CreatorRecord = { id: 'sample-creator', name: t('Sample creator — fictional', '示例达人 — 虚构角色'), platform, profileUrl: '', email: '', category: topic, market, evidence: t('Fictional example showing where a creator’s content evidence will appear.', '用于演示达人内容依据展示位置的虚构示例。'), evidenceUrl: '', source: 'sample', addedAt: new Date().toISOString(), stage: 'Shortlisted', notes: '', nextFollowUp: '', subject: '', body: '' };
    setRecords(prev => mergeCreators(prev, [sample])); setActiveId(sample.id); setView('shortlist');
  }
  const shown = records.filter(record => view === 'discover' ? record.stage === 'Discovered' : view === 'shortlist' ? ['Shortlisted','Drafted'].includes(record.stage) : !['Discovered','Shortlisted'].includes(record.stage));
  const researchQuery = `site:${{ Instagram: 'instagram.com', TikTok: 'tiktok.com', YouTube: 'youtube.com' }[platform]} ${topic} ${market} creator`;
  const candidates = view === 'discover' ? mergeCreators(shown, searchResults).filter(record => !records.some(saved => saved.id === record.id && saved.stage !== 'Discovered')) : shown;

  return <section className="creator-workspace" aria-label={t('Creator collaborations', '达人合作')}>
    <header className="creator-heading workspace-section-heading"><div><p className="context-eyebrow">{t('CREATOR COLLABORATIONS', '达人合作')}</p><h2>{t('Creator collaborations', '达人合作')}</h2><p>{t('Find the right partners. Make your campaign go further.', '找到合适的合作伙伴，让营销方案走得更远。')}</p></div><Button onClick={exportWorkspace} disabled={!hydrated}><Download size={15} />{t('Export workspace', '导出合作记录')}</Button></header>
    <p className="creator-storage-note">{result.profile.demoId && t('Real creator prospects researched from public sources on 4 Dec 2026. Open each source, shortlist candidates and review the prepared outreach. These are curated examples, not live discovery results or confirmed partnerships. Budgets are illustrative. ', '真实达人候选人来自2026年12月4日的公开资料研究。可查看来源、加入名单并审阅预填邀约。这是精选案例，非实时检索结果或已确认合作。预算仅供演示。')}{t('Stored on this browser for this campaign. No team sharing or connected inbox. Email handoff never marks a message as sent.', '记录仅保存在本浏览器、此营销项目中，未连接团队共享或收件箱。打开邮件不会自动标记为已发送。')}</p>
    {storageProblem && <p role="alert" className="input-error">{t('Browser storage is unavailable or its saved format is invalid. Current edits are not being saved; export before leaving.', '本地存储不可用或已保存格式无效。当前更改未自动保存，离开前请导出。')}</p>}
    <details className="support-disclosure collaboration-brief" open={briefOpen} onToggle={e => setBriefOpen(e.currentTarget.open)}><summary><strong>{t('Collaboration brief', '合作简报')}</strong><span>{brief.merchant || t('Set brand, objective and deliverables', '填写品牌、目标与交付要求')}</span></summary><div className="creator-form-grid">
      <label>{t('Brand / merchant', '品牌 / 商家')}<input maxLength={200} disabled={Boolean(busy)} value={brief.merchant} onChange={e => setBrief({ ...brief, merchant: e.target.value })} /></label>
      <label>{t('Indicative budget (optional, include currency)', '意向预算（选填，请注明币种）')}<input maxLength={200} disabled={Boolean(busy)} placeholder="USD 300–500 / creator" value={brief.budget} onChange={e => setBrief({ ...brief, budget: e.target.value })} /></label>
      <label>{t('Campaign objective', '合作目标')}<textarea rows={2} maxLength={600} disabled={Boolean(busy)} value={brief.objective} onChange={e => setBrief({ ...brief, objective: e.target.value })} /></label>
      <label>{t('Proposed deliverables', '拟定交付内容')}<textarea rows={2} maxLength={600} disabled={Boolean(busy)} placeholder={t('e.g. One product demonstration; terms to be agreed', '例如：一条产品演示视频，具体条款待商议')} value={brief.deliverables} onChange={e => setBrief({ ...brief, deliverables: e.target.value })} /></label>
    </div></details>
    <nav className="creator-views" aria-label={t('Creator workflow', '达人工作流')}>{(['discover','shortlist','pipeline'] as const).map(item => <Button key={item} aria-pressed={view === item} disabled={Boolean(busy)} onClick={() => setView(item)}>{item === 'discover' ? t('Discover', '发现达人') : item === 'shortlist' ? t('Shortlist', '合作名单') : t('Collaboration tracker', '合作进度')}</Button>)}</nav>
    {view === 'discover' && <>
      <div className="creator-search"><label>{t('Topic or product category', '主题或商品类别')}<input value={topic} maxLength={180} disabled={Boolean(busy)} onChange={e => setTopic(e.target.value)} /></label><label>{t('Platform', '平台')}<select value={platform} disabled={Boolean(busy)} onChange={e => setPlatform(e.target.value as CreatorPlatform)}>{creatorPlatforms.map(item => <option key={item}>{item}</option>)}</select></label><Button variant="default" disabled={!configured || Boolean(busy) || topic.trim().length < 2} onClick={search}>{busy === 'search' ? <LoaderCircle className="spin" size={15} /> : <Search size={15} />}{t('Search profiles', '检索达人主页')}</Button><a className="button" href={`https://www.google.com/search?q=${encodeURIComponent(researchQuery)}`} target="_blank" rel="noopener noreferrer">{t('Research on web', '在网页中研究')}<ArrowUpRight size={14} /></a></div>
      <p className="creator-storage-note">{configured === null ? t('Checking discovery connection…', '正在检查检索连接…') : configured ? t('Live web discovery connected. Results include source snippets; follower counts, fees and audience geography are not verified.', '已连接网页检索。结果附来源摘要，粉丝数、报价与受众地区未核验。') : t('Live discovery is not connected. Research profiles externally and import your shortlist, or try the clearly labeled sample workflow.', '尚未连接实时检索。可在外部研究后导入候选达人，或体验明确标注的示例流程。')}</p>
      {!!searchQuery && <p className="creator-storage-note">{t('Last search', '上次检索')}: {searchQuery}</p>}
      <details className="support-disclosure"><summary><strong><FilePlus2 size={16} /> {t('Add or import creators', '添加或导入达人')}</strong><span>{t('Profile links & business contacts', '主页链接与商务联系方式')}</span></summary>
      <form className="creator-form-grid" onSubmit={e => { e.preventDefault(); try { const record = newCreator(form); setRecords(prev => mergeCreators(prev, [record])); setForm({ name: '', profileUrl: '', email: '', category: '', market: '', evidence: '', evidenceUrl: '' }); setMessage(t('Creator added. Contact and audience data are merchant-provided.', '已添加达人，联系方式与受众信息为商家提供。')); } catch (error) { setMessage(error instanceof Error ? error.message : 'Invalid creator'); } }}>
        <label>{t('Creator name', '达人名称')}<input required maxLength={150} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label><label>{t('Profile URL', '达人主页 URL')}<input type="url" required value={form.profileUrl} placeholder="https://www.instagram.com/…/" onChange={e => setForm({ ...form, profileUrl: e.target.value })} /></label>
        <label>{t('Published business email (optional)', '公开商务邮箱（选填）')}<input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label><label>{t('Content category', '内容类别')}<input maxLength={200} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} /></label>
        <label>{t('Creator location (merchant-provided, not audience geography)', '达人所在地（商家提供，非受众地区）')}<input maxLength={200} value={form.market} onChange={e => setForm({ ...form, market: e.target.value })} /></label><label>{t('Evidence URL (optional)', '内容依据链接（选填）')}<input type="url" value={form.evidenceUrl} onChange={e => setForm({ ...form, evidenceUrl: e.target.value })} /></label><label className="creator-full">{t('Relevant content evidence', '相关内容依据')}<textarea maxLength={2000} rows={2} value={form.evidence} onChange={e => setForm({ ...form, evidence: e.target.value })} /></label><Button type="submit" disabled={!hydrated || Boolean(busy)}>{t('Add creator', '添加达人')}</Button>
      </form><div className="creator-csv"><label>{t('Paste CSV (name, profile_url required)', '粘贴 CSV（必须含 name、profile_url）')}<textarea rows={4} maxLength={200000} value={importText} onChange={e => setImportText(e.target.value)} placeholder={'name,profile_url,business_email,category,market,content_evidence,evidence_url\n'} /></label><Button disabled={!importText.trim() || Boolean(busy)} onClick={() => { try { const imported = parseCreatorCsv(importText); const merged = mergeCreators(records, imported.records); setRecords(merged); setImportErrors(imported.errors); setMessage(t(`${merged.length - records.length} new creators imported; ${imported.errors.length} rows rejected. Duplicates skipped.`, `新增 ${merged.length - records.length} 位达人，${imported.errors.length} 行被拒绝，重复记录已跳过。`)); } catch (error) { setImportErrors([error instanceof Error ? error.message : 'Invalid CSV']); } }}>{t('Import CSV', '导入 CSV')}</Button>{importErrors.length > 0 && <ul className="input-error">{importErrors.slice(0, 8).map(error => <li key={error}>{error}</li>)}</ul>}</div>
      </details></>}
    <p className="creator-action-message" role="status">{message}</p>
    <div className="creator-list">{candidates.map(record => { const fit = fitEvidence(record, topic, market); return <article className={`creator-record ${activeId === record.id ? 'is-active' : ''}`} key={record.id}><div><div className="creator-record-heading"><h3>{record.name}</h3><span className="neutral-pill">{record.platform} · {record.source === 'sample' ? t('Fictional sample', '虚构示例') : record.discoveryMethod === 'curated' ? t('Researched prospect', '研究候选人') : record.source === 'search' ? t('Search result', '检索结果') : t('Merchant-provided', '商家提供')}</span></div><p className="creator-evidence">{record.evidence || t('No content evidence yet. Review before outreach.', '暂无内容依据，联系前请先审阅。')}</p><p className="creator-fit">{fit.matchedTerms.length ? t(`Topic overlap: ${fit.matchedTerms.join(', ')}`, `内容关键词匹配：${fit.matchedTerms.join('、')}`) : t('Content fit requires review.', '内容契合度待审阅。')} · {t('Audience location and engagement unverified.', '受众地区与互动质量未核验。')}</p>{record.source !== 'sample' && record.evidenceUrl && <a className="creator-source" href={record.evidenceUrl} target="_blank" rel="noopener noreferrer">{t('Open content source', '查看内容来源')} ↗</a>}<p className="creator-fit">{record.discoveryMethod === 'curated' ? t('Researched', '研究于') : record.source === 'search' ? t('Retrieved', '检索于') : t('Added', '添加于')}: {new Date(record.addedAt).toLocaleDateString(locale)} · {t(record.stage, stageZh[record.stage])}</p></div><div className="creator-record-actions">{record.source !== 'sample' && <a href={record.profileUrl} target="_blank" rel="noopener noreferrer">{t('View profile', '查看主页')} ↗</a>}{record.stage === 'Discovered' ? <Button disabled={Boolean(busy)} onClick={() => shortlist(record)}><Check size={14} />{t('Shortlist', '加入名单')}</Button> : <Button disabled={Boolean(busy)} onClick={() => { setActiveId(record.id); setTimeout(() => selectedPanel.current?.scrollIntoView({ block: 'nearest' }), 0); }}>{t('Open collaboration', '管理合作')}</Button>}</div></article>; })}</div>
    {!candidates.length && <div className="creator-empty"><UsersRound size={28} /><h3>{view === 'discover' ? t('Start with a real creator profile.', '从真实达人主页开始。') : t('No creators in this stage yet.', '此阶段暂无达人。')}</h3><p>{t('Import research, shortlist candidates and prepare outreach within this campaign.', '导入研究结果、筛选候选人，并在此项目中准备合作邀约。')}</p><Button onClick={sampleWorkflow} disabled={Boolean(busy)}>{t('Try fictional sample workflow', '体验虚构示例流程')}</Button></div>}
    {selected && <section ref={selectedPanel} className="creator-collaboration" aria-label={t('Selected collaboration', '当前合作')}><div className="creator-record-heading"><h3>{selected.name}</h3><span>{selected.source === 'sample' ? t('Fictional sample · cannot contact', '虚构示例 · 不可联系') : t('Review before contacting', '联系前请审阅')}</span></div>
      <div className="creator-form-grid"><label>{t('Stage (manually recorded)', '阶段（手动记录）')}<select disabled={Boolean(busy)} value={selected.stage} onChange={e => patch(selected.id, { stage: e.target.value as CollaborationStage })}>{collaborationStages.map(stage => <option key={stage} value={stage}>{t(stage, stageZh[stage])}</option>)}</select></label><label>{t('Next follow-up date (tracker only)', '下次跟进日期（仅记录）')}<input type="date" value={selected.nextFollowUp} disabled={Boolean(busy)} onChange={e => patch(selected.id, { nextFollowUp: e.target.value })} /></label><label>{t('Business email', '商务邮箱')}<input type="email" disabled={Boolean(busy) || selected.source === 'sample'} value={selected.email} onChange={e => patch(selected.id, { email: e.target.value })} /></label><label>{t('Notes / reply / agreed terms', '备注 / 回复 / 商定条款')}<textarea rows={2} disabled={Boolean(busy)} maxLength={4000} value={selected.notes} onChange={e => patch(selected.id, { notes: e.target.value })} /></label></div>
      <div className="creator-draft-actions"><Button variant="default" onClick={generateDraft} disabled={Boolean(busy)}>{busy === 'draft' ? <LoaderCircle size={15} className="spin" /> : <Mail size={15} />}{liveAi ? t('Draft with AI', 'AI 起草邀约') : t('Prepare outreach template', '生成邀约模板')}</Button><Button disabled={Boolean(busy)} onClick={() => { patch(selected.id, { ...outreachTemplate(selected, brief, result.profile.name, market, contentT), stage: stageAfterDraft(selected.stage), draftSource: 'template' }); setMessage(t('Template prepared; review all placeholders and terms.', '已生成模板，请检查占位内容与合作条款。')); }}>{t('Use template', '使用模板')}</Button><span>{selected.draftSource === 'ai' ? t('AI draft · needs review', 'AI 草稿 · 待审阅') : selected.draftSource === 'template' ? t('Template · not AI-generated', '模板 · 非 AI 生成') : t('Editable draft', '可编辑草稿')}</span></div>
      <label className="creator-draft-label">{t('Email subject', '邮件主题')}<input lang={result.config.copyLanguage ?? 'en'} value={selected.subject} maxLength={180} disabled={Boolean(busy)} onChange={e => patch(selected.id, { subject: e.target.value.replace(/[\r\n]/g, ''), draftSource: 'manual' })} /></label><label className="creator-draft-label">{t('Outreach message', '邀约正文')}<textarea rows={9} maxLength={6000} disabled={Boolean(busy)} lang={result.config.copyLanguage ?? 'en'} value={selected.body} onChange={e => patch(selected.id, { body: e.target.value, draftSource: 'manual' })} /></label>
      <div className="creator-draft-actions"><Button disabled={!selected.body} onClick={async () => { try { await navigator.clipboard.writeText(`${selected.subject}\n\n${selected.body}`); setMessage(t('Draft copied. Nothing sent.', '草稿已复制，未发送。')); } catch { setMessage(t('Select the draft text and copy manually.', '请选中文字手动复制。')); } }}>{t('Copy draft', '复制草稿')}</Button>{outreachMailto(selected) && selected.body && <a className="button button-primary" href={outreachMailto(selected)!}>{t('Review in your email app', '在邮件应用中审阅')}<ArrowUpRight size={14} /></a>}</div>
      <p className="creator-storage-note">{t('No automatic sending, inbox sync or follow-up scheduling. Sending happens only in your email app. Record contact and replies manually. Samples cannot be contacted.', '未自动发送、同步收件箱或安排跟进。发送仅由你在邮件应用中完成，联系与回复需手动记录，虚构示例不可联系。')}</p>
      {asset && <details className="creator-campaign-reference"><summary>{t(`Campaign reference · ${asset.channel}`, `营销方案参考 · ${asset.channel}`)}</summary>{asset.sections.map(section => <div key={section.label}><strong>{section.label}</strong><p>{section.text}</p></div>)}</details>}
    </section>}
  </section>;
}
