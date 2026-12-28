const JAKARTA_TZ = 'Asia/Jakarta';

const idrNumberFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
});

const datePartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: JAKARTA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const shortDateFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: JAKARTA_TZ,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const monthLabelFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: JAKARTA_TZ,
  month: 'long',
  year: 'numeric',
});

/**
 * Returns today's calendar date in Asia/Jakarta as YYYY-MM-DD.
 */
export function getTodayJakarta(): string {
  return datePartsFormatter.format(new Date());
}

/**
 * Adds or subtracts calendar days from a YYYY-MM-DD date string safely (UTC noon anchor).
 */
export function shiftDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Formats an integer amount as Indonesian Rupiah (e.g., "Rp 25.000", "-Rp 25.000").
 */
export function formatIDR(amount: number, options?: { signed?: boolean }): string {
  const safe = Math.round(Number.isFinite(amount) ? amount : 0);
  const absFormatted = idrNumberFormatter.format(Math.abs(safe));
  if (options?.signed) {
    if (safe > 0) return `+Rp ${absFormatted}`;
    if (safe < 0) return `-Rp ${absFormatted}`;
    return 'Rp 0';
  }
  return safe < 0 ? `-Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

/**
 * Formats a compact IDR display for tight labels (e.g., "Rp 1,5jt", "Rp 250rb").
 */
export function formatIDRCompact(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 1);
    return `${sign}Rp ${val.replace('.', ',')}jt`;
  }
  if (abs >= 100_000) {
    return `${sign}Rp ${Math.round(abs / 1_000)}rb`;
  }
  return formatIDR(amount);
}

/**
 * Formats raw digits as dotted IDR input display (e.g., "25000" -> "25.000").
 */
export function formatNumericInput(digitsOnly: string): string {
  const clean = digitsOnly.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!clean) return '';
  return idrNumberFormatter.format(Number(clean));
}

/**
 * Parses any digit-containing string into a non-negative integer.
 */
export function parseAmountDigits(raw: string): number {
  const clean = raw.replace(/\D/g, '');
  if (!clean) return 0;
  const parsed = Number.parseInt(clean, 10);
  return Number.isFinite(parsed) ? Math.min(parsed, 999_999_999_999) : 0;
}

/**
 * Formats a YYYY-MM-DD date string into a human-friendly Indonesian group heading.
 */
export function formatDateHeading(dateStr: string, todayStr: string): string {
  if (dateStr === todayStr) return `Hari Ini · ${formatShortDate(dateStr)}`;
  if (dateStr === shiftDate(todayStr, -1)) {
    return `Kemarin · ${formatShortDate(dateStr)}`;
  }
  return formatShortDate(dateStr);
}

export function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateStr;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return shortDateFormatter.format(dt);
}

export function formatCurrentMonthLabel(todayStr: string): string {
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return monthLabelFormatter.format(dt);
}

/**
 * Returns YYYY-MM-DD start date and elapsed days count for the selected period.
 * - 'week': rolling 7 days (today - 6 days .. today), elapsedDays = 7
 * - 'month': current calendar month (YYYY-MM-01 .. today), elapsedDays = current day of month
 */
export function getPeriodBounds(
  period: 'week' | 'month',
  todayStr: string
): { startDate: string; endDate: string; elapsedDays: number; label: string } {
  if (period === 'week') {
    const startDate = shiftDate(todayStr, -6);
    return {
      startDate,
      endDate: todayStr,
      elapsedDays: 7,
      label: `${formatShortDate(startDate)} – ${formatShortDate(todayStr)}`,
    };
  }
  const [y, m, d] = todayStr.split('-');
  const startDate = `${y}-${m}-01`;
  const elapsedDays = Math.max(1, Number.parseInt(d, 10));
  return {
    startDate,
    endDate: todayStr,
    elapsedDays,
    label: formatCurrentMonthLabel(todayStr),
  };
}

export function createTransactionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `web_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `web_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
