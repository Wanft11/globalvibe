import messages from '../locales/messages.json' with { type: 'json' };
import interfaceUpdates from '../locales/interface-updates.json' with { type: 'json' };
import type { Language } from './languages';

const index: Partial<Record<Language, number>> = { de: 0, fr: 1, es: 2, it: 3, da: 4, pt: 5, ja: 6, ko: 7 };
const catalog: Record<string, string[]> = { ...messages, ...interfaceUpdates };
const patterns = Object.keys(catalog).filter(key => /\{\d+\}/.test(key)).map(key => {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { key, pattern: new RegExp('^' + escaped.replace(/\\\{\d+\\\}/g, '(.*?)') + '$') };
});
export function localize(locale: Language, english: string, chinese = english, values?: string[]): string {
  const fill = (text: string) => values ? text.replace(/\{(\d+)\}/g, (_, position) => values[Number(position)] ?? '') : text;
  if (locale === 'zh') return fill(chinese);
  if (locale === 'en') return fill(english);
  const column = index[locale]!;
  if (catalog[english]) return fill(catalog[english][column]);
  for (const { key, pattern } of patterns) {
    const match = english.match(pattern);
    if (match) return catalog[key][column].replace(/\{(\d+)\}/g, (_, position) => match[Number(position) + 1] ?? '');
  }
  // User-authored names, quoted sources and product content are never silently translated.
  return english;
}
