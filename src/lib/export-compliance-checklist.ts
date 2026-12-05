/**
 * Compliance checklist serialization (Step 3) and browser download helpers (Step 4).
 *
 * `exportChecklistToMarkdown` and `exportChecklistToCSV` are pure string functions:
 * they run on the server, in tests, or in the browser. Only the `download*` helpers
 * touch `Blob`, `URL.createObjectURL` and the DOM.
 */

import {
  summarizeChecklistRisk,
  checklistStage,
  type ComplianceChecklistItem,
  type ComplianceRiskLevel,
} from '@/domain/compliance-checklist';

/** Export order, worst-case risk first. */
const RISK_ORDER: ComplianceRiskLevel[] = [
  'High (Banned/Customs Seizure)',
  'Medium (Listing Removal)',
  'Low (Warning)',
];

const RISK_BADGE: Record<ComplianceRiskLevel, string> = {
  'High (Banned/Customs Seizure)': '🔴 High',
  'Medium (Listing Removal)': '🟠 Medium',
  'Low (Warning)': '🟡 Low',
};

/** Collapse newlines and escape Markdown characters that would break a table cell. */
function escapeMarkdownCell(value: string): string {
  return (value || '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

/** Escape link text so a `]` in a Zhihu title cannot break the hyperlink. */
function escapeLinkText(value: string): string {
  return escapeMarkdownCell(value).replace(/([[\]])/g, '\\$1');
}

/** Render a source as a Markdown hyperlink, or plain text when no URL survived validation. */
function renderSourceLink(item: ComplianceChecklistItem): string {
  const title = escapeLinkText(item.zhihuSourceTitle) || 'Zhihu discussion';
  const url = (item.zhihuSourceUrl || '').trim();
  if (!url) return `${title} (source URL unavailable)`;
  return `[${title}](${encodeURI(url)})`;
}

/* ------------------------------------------------------------------ *
 * Step 3.1 — Markdown export
 * ------------------------------------------------------------------ */

export interface MarkdownExportOptions {
  /** Document heading context, e.g. `Portable Power Bank · US`. */
  title?: string;
  productCategory?: string;
  targetMarket?: string;
  /** Generation timestamp; injectable so snapshot tests stay deterministic. */
  generatedAt?: Date;
  completedIds?: readonly string[];
}

/**
 * Format the checklist as a human-readable Markdown document: a risk summary table,
 * then one section per risk level with the action item and a link to its Zhihu source.
 */
export function exportChecklistToMarkdown(
  items: ComplianceChecklistItem[],
  options: MarkdownExportOptions = {},
): string {
  const heading = options.title || 'Compliance & Certification Checklist';
  const generatedAt = (options.generatedAt ?? new Date()).toISOString().slice(0, 10);
  const lines: string[] = [`# ${heading}`, ''];

  const context = [
    options.productCategory ? `**Product category:** ${escapeMarkdownCell(options.productCategory)}` : '',
    options.targetMarket ? `**Target market:** ${escapeMarkdownCell(options.targetMarket)}` : '',
    `**Generated:** ${generatedAt}`,
    `**Requirements:** ${items.length}`,
  ].filter(Boolean);
  lines.push(context.join(' · '), '');

  if (!items.length) {
    lines.push(
      '> No requirement was extracted from the supplied Zhihu sources. Broaden the search keywords or verify the requirements directly with the destination regulator.',
      '',
    );
    return lines.join('\n');
  }

  // Risk summary table.
  const summary = summarizeChecklistRisk(items);
  lines.push('| Risk level | Count |', '| --- | --- |');
  for (const level of RISK_ORDER) {
    lines.push(`| ${RISK_BADGE[level]} — ${escapeMarkdownCell(level)} | ${summary[level]} |`);
  }
  lines.push('');

  // One section per risk level, skipping empty levels.
  for (const level of RISK_ORDER) {
    const group = items.filter(item => item.riskLevel === level);
    if (!group.length) continue;

    lines.push(`## ${RISK_BADGE[level]} · ${level} (${group.length})`, '');
    for (const item of group) {
      lines.push(`### ${escapeMarkdownCell(item.requirementName)}`, '');
      lines.push(`- [${options.completedIds?.includes(item.id) ? 'x' : ' '}] Reviewed · ${checklistStage(item.requirementName)}`);
      if (item.trigger) lines.push(`- **Trigger:** ${escapeMarkdownCell(item.trigger)}`);
      lines.push(`- **Market:** ${escapeMarkdownCell(item.market)}`);
      lines.push(`- **Category:** ${escapeMarkdownCell(item.category)}`);
      lines.push(`- **Risk:** ${escapeMarkdownCell(item.riskLevel)}`);
      lines.push(`- **Action item:** ${escapeMarkdownCell(item.actionItem)}`);
      lines.push(`- **Source:** ${renderSourceLink(item)}`);
      lines.push('');
    }
  }

  lines.push(
    '---',
    '',
    '_Derived from community discussion for operational planning. Confirm each requirement with an accredited laboratory, a notified body, or the destination regulator before shipping._',
    '',
  );
  return lines.join('\n');
}

/* ------------------------------------------------------------------ *
 * Step 3.2 — CSV export
 * ------------------------------------------------------------------ */

/** Column order of the exported CSV. */
const CSV_COLUMNS: Array<{ header: string; pick: (item: ComplianceChecklistItem) => string }> = [
  { header: 'ID', pick: item => item.id },
  { header: 'Market', pick: item => item.market },
  { header: 'Category', pick: item => item.category },
  { header: 'Requirement', pick: item => item.requirementName },
  { header: 'Stage', pick: item => checklistStage(item.requirementName) },
  { header: 'Trigger', pick: item => item.trigger ?? '' },
  { header: 'Risk Level', pick: item => item.riskLevel },
  { header: 'Action Item', pick: item => item.actionItem },
  { header: 'Zhihu Source Title', pick: item => item.zhihuSourceTitle },
  { header: 'Zhihu Source URL', pick: item => item.zhihuSourceUrl },
];

/** UTF-8 BOM so Excel on Windows reads non-ASCII titles correctly. */
export const CSV_BOM = '\uFEFF';

/**
 * Quote one field for RFC 4180: collapse line breaks, double the inner quotes,
 * and neutralize leading `= + - @` so a spreadsheet never evaluates the value
 * as a formula (CSV injection).
 */
function escapeCsvField(value: string): string {
  const flattened = (value ?? '').replace(/\r?\n/g, ' ').replace(/\t/g, ' ').trim();
  const safe = /^[=+\-@]/.test(flattened) ? `'${flattened}` : flattened;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Format the checklist as a CSV string with a header row and fully quoted fields,
 * ready for Excel, Numbers or Google Sheets import.
 */
export function exportChecklistToCSV(items: ComplianceChecklistItem[], completedIds: readonly string[] = []): string {
  const rows: string[] = [[...CSV_COLUMNS.map(column => escapeCsvField(column.header)), '"Reviewed"'].join(',')];
  for (const item of items) {
    rows.push([...CSV_COLUMNS.map(column => escapeCsvField(column.pick(item))), escapeCsvField(completedIds.includes(item.id) ? 'Yes' : 'No')].join(','));
  }
  // CRLF is the RFC 4180 record separator and the safest for legacy spreadsheets.
  return `${rows.join('\r\n')}\r\n`;
}

/* ------------------------------------------------------------------ *
 * Step 4 — client-side download helpers (browser only)
 * ------------------------------------------------------------------ */

/** Build a filesystem-safe file stem such as `powerbank-us-compliance`. */
export function buildChecklistFileStem(productCategory: string, targetMarket: string): string {
  const stem = `${productCategory || 'product'}-${targetMarket || 'global'}-compliance-checklist`
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return stem || 'compliance-checklist';
}

/**
 * Trigger a browser download for in-memory text. Creates a Blob, attaches a
 * temporary object URL to a synthetic anchor, clicks it, then revokes the URL so
 * the blob is released instead of leaking for the lifetime of the tab.
 */
export function downloadTextFile(filename: string, text: string, mimeType: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return; // SSR no-op
  const blob = new Blob([text], { type: `${mimeType};charset=utf-8` });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** Download the checklist as `.md`. */
export function downloadChecklistMarkdown(
  items: ComplianceChecklistItem[],
  options: MarkdownExportOptions & { filename?: string } = {},
): void {
  const filename =
    options.filename ??
    `${buildChecklistFileStem(options.productCategory ?? '', options.targetMarket ?? '')}.md`;
  downloadTextFile(filename, exportChecklistToMarkdown(items, options), 'text/markdown');
}

/** Download the checklist as `.csv`, BOM-prefixed for Excel. */
export function downloadChecklistCsv(
  items: ComplianceChecklistItem[],
  options: { productCategory?: string; targetMarket?: string; filename?: string; completedIds?: readonly string[] } = {},
): void {
  const filename =
    options.filename ??
    `${buildChecklistFileStem(options.productCategory ?? '', options.targetMarket ?? '')}.csv`;
  downloadTextFile(filename, `${CSV_BOM}${exportChecklistToCSV(items, options.completedIds)}`, 'text/csv');
}
