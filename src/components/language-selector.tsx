'use client';
import { languageCodes, languages, type Language } from '@/lib/languages';
import { translate } from './common';

export function LanguageSelector({ locale, value = locale, onChange, label = 'Interface language', id }: {
  locale: Language; value?: Language; onChange: (value: Language) => void; label?: string; id?: string;
}) {
  const t = translate(locale);
  return <select id={id} className="language-selector" aria-label={t(label, label === 'Campaign language' ? '文案语言' : '界面语言')} value={value} onChange={e => onChange(e.target.value as Language)}>
    {languageCodes.map(code => <option value={code} key={code} lang={languages[code].html}>{languages[code].native}</option>)}
  </select>;
}
