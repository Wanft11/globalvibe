'use client';

import { AlertTriangle, Check, Languages, Plus, X } from 'lucide-react';
import { useState } from 'react';
import {
  glossaryLimits,
  normalizeGlossary,
  resolveTargetLocales,
  robotMowerGlossary,
  type BrandGlossary,
  type TermViolation,
} from '@/lib/brand-glossary';
import { languageCodes, languages, type Language } from '@/lib/languages';
import { localeStatusLabel, type LocaleStatus } from '@/lib/locale-status';
import { translate } from './common';

interface Props {
  locale: Language;
  /** Ordered locale set; the first entry is the primary output language. */
  targetLocales: Language[];
  glossary: BrandGlossary;
  onTargetLocales: (locales: Language[]) => void;
  onGlossary: (glossary: BrandGlossary) => void;
  /** Per-locale readiness, supplied by the fan-out result. */
  statuses?: Array<{ locale: Language; status: LocaleStatus }>;
  violations?: Partial<Record<Language, TermViolation[]>>;
  disabled?: boolean;
}

const statusZh: Record<LocaleStatus, string> = {
  ready: '已生成',
  pending: '待生成',
  failed: '需重试',
  stale: '需刷新',
};

export function LocalePanel(p: Props) {
  const t = translate(p.locale);
  const [termDraft, setTermDraft] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const selected = resolveTargetLocales(p.targetLocales, 'en');
  const statusByLocale = new Map((p.statuses ?? []).map(item => [item.locale, item.status]));

  function toggleLocale(code: Language) {
    if (p.disabled) return;
    if (selected.includes(code)) {
      // Keep at least one output language so generation can never be empty.
      if (selected.length === 1) return;
      p.onTargetLocales(selected.filter(item => item !== code));
      return;
    }
    if (selected.length >= glossaryLimits.maxLocales) return;
    p.onTargetLocales([...selected, code]);
  }

  function makePrimary(code: Language) {
    if (p.disabled || !selected.includes(code)) return;
    p.onTargetLocales([code, ...selected.filter(item => item !== code)]);
  }

  function addTerm() {
    const term = termDraft.trim();
    if (!term || term.length > glossaryLimits.maxTermLength) return;
    if (p.glossary.protectedTerms.some(item => item.toLowerCase() === term.toLowerCase())) {
      setTermDraft('');
      return;
    }
    if (p.glossary.protectedTerms.length >= glossaryLimits.maxTerms) return;
    p.onGlossary(normalizeGlossary({ ...p.glossary, protectedTerms: [...p.glossary.protectedTerms, term] }));
    setTermDraft('');
  }

  function removeTerm(term: string) {
    p.onGlossary(
      normalizeGlossary({
        ...p.glossary,
        protectedTerms: p.glossary.protectedTerms.filter(item => item !== term),
        bannedTerms: p.glossary.bannedTerms.filter(item => item !== term),
      }),
    );
  }

  const totalViolations = Object.values(p.violations ?? {}).reduce((sum, list) => sum + (list?.length ?? 0), 0);
  const atLimit = selected.length >= glossaryLimits.maxLocales;

  return (
    <fieldset className="form-field locale-panel">
      <legend>{t('Output languages', '输出语种')}</legend>
      <p className="field-hint">
        {t(
          'Each language is generated as its own request. The first is the primary language.',
          '每个语种独立生成一次请求，第一个为主语种。',
        )}
      </p>

      <div className="locale-chips" role="group" aria-label={t('Target languages', '目标语种')}>
        {languageCodes.map(code => {
          const active = selected.includes(code);
          const position = selected.indexOf(code);
          const status = statusByLocale.get(code);
          return (
            <button
              key={code}
              type="button"
              className="locale-chip"
              aria-pressed={active}
              aria-label={
                active && position === 0
                  ? `${languages[code].native} · ${t('Primary language', '主语种')}`
                  : languages[code].native
              }
              disabled={p.disabled || (!active && atLimit)}
              onClick={() => toggleLocale(code)}
              onDoubleClick={() => makePrimary(code)}
              title={active && position > 0 ? t('Double-click to make primary', '双击设为主语种') : undefined}
              lang={languages[code].html}
            >
              {active && position === 0 && (
                <span className="locale-primary" aria-hidden="true">
                  1
                </span>
              )}
              {languages[code].native}
              {active && status && (
                <em className={`locale-status is-${status}`}>{t(localeStatusLabel[status], statusZh[status])}</em>
              )}
              {active && <Check size={12} />}
            </button>
          );
        })}
      </div>

      <p className="field-hint">
        {t('Selected languages', '已选语种')}: {selected.length}/{glossaryLimits.maxLocales}
      </p>

      <div className="glossary-head">
        <span>{t('Brand glossary', '品牌术语表')}</span>
        <button
          type="button"
          className="glossary-toggle"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced(value => !value)}
        >
          {showAdvanced ? t('Hide', '收起') : t('Edit', '编辑')}
        </button>
      </div>

      {p.glossary.protectedTerms.length > 0 ? (
        <ul className="glossary-terms">
          {p.glossary.protectedTerms.map(term => (
            <li key={term}>
              <span>{term}</span>
              {!p.disabled && (
                <button
                  type="button"
                  aria-label={`${t('Remove', '移除')} ${term}`}
                  onClick={() => removeTerm(term)}
                >
                  <X size={11} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="field-hint">{t('No protected terms yet.', '尚未设置受保护术语。')}</p>
      )}

      {showAdvanced && (
        <div className="glossary-editor">
          <div className="glossary-add">
            <input
              aria-label={t('Protected term', '受保护术语')}
              value={termDraft}
              maxLength={glossaryLimits.maxTermLength}
              onChange={e => setTermDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTerm();
                }
              }}
              placeholder={t('Product or technology name', '产品名或技术名')}
              disabled={p.disabled}
            />
            <button type="button" onClick={addTerm} disabled={p.disabled || !termDraft.trim()}>
              <Plus size={13} />
              {t('Add', '添加')}
            </button>
          </div>
          <label className="glossary-check">
            <input
              type="checkbox"
              checked={p.glossary.enforceProtectedTerms}
              onChange={e =>
                p.onGlossary(normalizeGlossary({ ...p.glossary, enforceProtectedTerms: e.target.checked }))
              }
              disabled={p.disabled}
            />
            {t('Warn when a protected term is dropped', '术语被翻译或丢失时提示')}
          </label>
          <button
            type="button"
            className="glossary-preset"
            disabled={p.disabled}
            onClick={() => p.onGlossary(robotMowerGlossary)}
          >
            {t('Load sample glossary', '载入示例术语表')}
          </button>
        </div>
      )}

      {totalViolations > 0 ? (
        <div className="glossary-alert" role="status">
          <AlertTriangle size={13} />
          <div>
            <strong>
              {t('Term issues to review', '术语问题待复核')}: {totalViolations}
            </strong>
            <ul>
              {Object.entries(p.violations ?? {}).flatMap(([code, list]) =>
                (list ?? []).slice(0, 2).map((item, i) => (
                  <li key={`${code}-${i}`}>
                    <Languages size={11} aria-hidden="true" />
                    <span>
                      {languages[code as Language].native}: {item.message}
                    </span>
                  </li>
                )),
              )}
            </ul>
          </div>
        </div>
      ) : null}
    </fieldset>
  );
}
