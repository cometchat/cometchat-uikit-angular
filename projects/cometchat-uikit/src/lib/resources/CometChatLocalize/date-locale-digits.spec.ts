/**
 * Dates, times and counts in the locale's own digits and punctuation (RTL plan NG3.2).
 *
 * `Intl` writes Arabic-Indic digits for 'ar-EG' and for 'ar' with the 'arab' numbering system.
 * The pattern formatter used to read those parts with `parseInt`, which gives NaN for "١١", so
 * the month name lookup failed and unpadded tokens (D, M, h, m) printed "NaN".
 */
import { afterEach, describe, expect, it } from 'vitest';
import { CometChatLocalize } from './cometchat-localize';
import { formatDateFromPattern, formatLocaleNumber } from './localize-helpers';

const MONTHS: Record<string, string> = { month_march_short: 'مارس' };
const t = (key: string): string => MONTHS[key] ?? '';

describe('dates and counts in the locale digits', () => {
  afterEach(() => CometChatLocalize.setCurrentLanguage('en-US'));

  const date = new Date(Date.UTC(2026, 2, 5, 9, 7));

  it('drops the leading zero in Latin digits', () => {
    expect(formatDateFromPattern(date, 'D/M h:m', 'UTC', 'en-US', t)).toBe('5/3 9:7');
  });

  it("keeps the locale's own digits rather than printing NaN", () => {
    // ar-EG writes Arabic-Indic digits: 5/3 9:7 is ٥/٣ ٩:٧.
    expect(formatDateFromPattern(date, 'D/M h:m', 'UTC', 'ar-EG', t)).toBe('٥/٣ ٩:٧');
  });

  it('finds the month name from an Arabic-Indic month number', () => {
    expect(formatDateFromPattern(date, 'DD MMM', 'UTC', 'ar-EG', t)).toBe('٠٥ مارس');
  });

  it("writes a pattern's comma as the Arabic comma for Arabic-script locales only", () => {
    expect(formatDateFromPattern(date, 'DD MMM, HH:mm', 'UTC', 'ar-EG', t)).toBe('٠٥ مارس، ٠٩:٠٧');
    expect(formatDateFromPattern(date, 'DD, HH:mm', 'UTC', 'en-US', t)).toBe('05, 09:07');
    // Commas in [literal] text are left alone.
    expect(formatDateFromPattern(date, '[a, b]', 'UTC', 'ar-EG', t)).toBe('a, b');
  });

  it("formats Arabic in Arabic-Indic digits, as 'ar-u-nu-arab'", () => {
    CometChatLocalize.setCurrentLanguage('ar');
    const locale = CometChatLocalize.getDateLocaleLanguage();
    expect(locale).toBe('ar-u-nu-arab');
    // 6:28 PM in UTC: "٠٦:٢٨ م".
    expect(formatDateFromPattern(new Date(Date.UTC(2026, 10, 12, 18, 28)), 'hh:mm A', 'UTC', locale, t)).toBe(
      '٠٦:٢٨ م'
    );
    // A regional Arabic keeps its own digits.
    CometChatLocalize.setCurrentLanguage('ar-MA');
    expect(CometChatLocalize.getDateLocaleLanguage()).toBe('ar-MA');
  });

  it("formats a whole date for 'ar' with Arabic-Indic digits and the Arabic comma", () => {
    CometChatLocalize.setCurrentLanguage('ar');
    // 17 Nov 2025, 18:31 UTC: well in the past, so the otherDays pattern applies.
    const timestamp = Date.UTC(2025, 10, 17, 18, 31) / 1000;
    const pattern = 'DD MMM, hh:mm A';
    const text = CometChatLocalize.formatDate(timestamp, {
      today: pattern,
      yesterday: pattern,
      lastWeek: pattern,
      otherDays: pattern,
    });
    expect(text).toContain('\u060C');
    expect(text).not.toContain(',');
    expect(text).toMatch(/[\u0660-\u0669]{2}:[\u0660-\u0669]{2}/);
    expect(text).not.toMatch(/[0-9]/);
  });

  it('writes counts in the locale digits', () => {
    expect(formatLocaleNumber(15, 'ar-u-nu-arab')).toBe('١٥');
    expect(formatLocaleNumber(15, 'en-US')).toBe('15');
    expect(formatLocaleNumber(15)).toBe('15');
  });
});
