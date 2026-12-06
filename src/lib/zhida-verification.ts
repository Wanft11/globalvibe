import { localize } from './i18n';
import type { Language } from './languages';

export function isZhidaVerificationSummary(summary: string | undefined): summary is string {
  const lines = summary?.split(/\r?\n/).map(line => line.trim()).filter(Boolean) ?? [];
  return lines.length === 3 && lines.every((line, index) => line.startsWith(`${index + 1}.`) && /[?？]$/.test(line));
}

export function zhidaFallbackSummary(locale: Language): string {
  return [
    localize(locale, 'Use verified product facts.', '使用可核验的商品事实。'),
    localize(locale, 'Adapt the message to the channel.', '按渠道调整表达，并查阅平台要求。'),
    localize(locale, 'Review buyer concerns before publishing.', '发布前核对买家关切和适用条件。'),
  ].map((line, index) => `${index + 1}. ${line}`).join('\n');
}
