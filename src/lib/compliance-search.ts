import type { ZhihuInsightPack } from '@/domain/types';

export type ComplianceSearchOutcome = 'found' | 'empty' | 'unavailable' | 'needs-brief' | 'cancelled';

export function complianceSearchOutcome(
  pack: Pick<ZhihuInsightPack, 'source' | 'degradedReason'> | undefined,
  extractedCount: number,
): ComplianceSearchOutcome {
  if (!pack) return 'unavailable';
  if (pack.source !== 'live') return pack.degradedReason === 'empty' ? 'empty' : 'unavailable';
  return extractedCount > 0 ? 'found' : 'empty';
}
