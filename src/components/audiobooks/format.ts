import { t } from '@/i18n';

/** "3 h 20 min", "45 min" (book lengths). */
export function formatBookLength(ms: number): string {
  if (!ms || ms <= 0) return '';
  const minutes = Math.round(ms / 60_000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return t('{m} min', { m });
  return m === 0 ? t('{h} h', { h }) : t('{h} h {m} min', { h, m });
}
