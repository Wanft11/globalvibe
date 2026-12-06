export const languageCodes = ['zh', 'en', 'de', 'fr', 'es', 'it', 'da', 'pt', 'ja', 'ko'] as const;
export type Language = typeof languageCodes[number];
export const languages: Record<Language, { name: string; native: string; html: string }> = {
  zh: { name: 'Simplified Chinese', native: '简体中文', html: 'zh-Hans' },
  en: { name: 'English', native: 'English', html: 'en' },
  de: { name: 'German', native: 'Deutsch', html: 'de' },
  fr: { name: 'French', native: 'Français', html: 'fr' },
  es: { name: 'Spanish', native: 'Español', html: 'es' },
  it: { name: 'Italian', native: 'Italiano', html: 'it' },
  da: { name: 'Danish', native: 'Dansk', html: 'da' },
  pt: { name: 'Portuguese', native: 'Português', html: 'pt' },
  ja: { name: 'Japanese', native: '日本語', html: 'ja' },
  ko: { name: 'Korean', native: '한국어', html: 'ko' },
};
export function isLanguage(value: unknown): value is Language { return typeof value === 'string' && languageCodes.includes(value as Language); }
export function languageContract(locale: Language, copyLanguage: Language = 'en'): string {
  return `FINAL LANGUAGE CONTRACT (overrides earlier English-only writing examples, not fact/safety rules):
Write all marketing copy in ${languages[copyLanguage].name}: sellingPoints.literal/localized/highlight, assets, instagramVisual, edits.newText, and outreach subject/body.
Write other user-facing editorial text (productName, attributes, explanations, recommendations, reasons, culturalNotes, changes, personas and their feedback, reply, blockedReason) in ${languages[locale].name}. Fields ending in Zh must still be Simplified Chinese for backwards compatibility.
Keep JSON keys, platform names, enum values, section labels, source IDs and exact quoted source text unchanged. Do not change market, currency, specs, materials, certifications, numbers or evidence because the language changed. Use natural native phrasing. Preserve Arabic numerals and standard specification units. All fact, claim and cultural restrictions apply equally in every language.`;
}
