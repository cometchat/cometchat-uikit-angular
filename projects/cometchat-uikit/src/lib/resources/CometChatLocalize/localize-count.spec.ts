/**
 * Counts in the language's plural forms. Arabic read "١ عضو", "٢ أعضاء", "١١ أعضاء" and
 * "قبل ٢ دقائق": the kit only knew "one" and "more than one". Every other language must read
 * exactly as before, because it has no plural forms of its own.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CometChatLocalize } from './cometchat-localize';
import { localizeCount, ownPluralForms } from './localize-count';
import { formatDate } from './localize-helpers';

const legacy = (count: number) => `${count} ${count === 1 ? 'Member' : 'Members'}`;

describe('localizeCount', () => {
  afterEach(() => CometChatLocalize.init({ language: 'en-US', disableAutoDetection: true }));

  it.each([
    [0, '0 عضو'],
    [1, 'عضو واحد'],
    [2, 'عضوان'],
    [3, '3 أعضاء'],
    [5, '5 أعضاء'],
    [11, '11 عضوًا'],
    [100, '100 عضو'],
  ])('Arabic: %i members reads "%s"', (count, expected) => {
    CometChatLocalize.init({ language: 'ar', disableAutoDetection: true });
    expect(localizeCount('member_count', count, String(count), () => legacy(count))).toBe(expected);
  });

  it.each([
    ['thread_reply_count', 2, 'ردّان'],
    ['thread_reply_count', 7, '7 ردود'],
    ['thread_view_reply_count', 1, 'رد واحد'],
    ['thread_view_reply_count', 11, '11 ردًا'],
  ])('Arabic: %s for %i reads "%s"', (key, count, expected) => {
    CometChatLocalize.init({ language: 'ar', disableAutoDetection: true });
    expect(localizeCount(key, count, String(count), () => 'legacy')).toBe(expected);
  });

  it('puts the formatted number in the phrase (Arabic digits, "999+")', () => {
    CometChatLocalize.init({ language: 'ar', disableAutoDetection: true });
    expect(localizeCount('member_count', 5, '٥', () => 'legacy')).toBe('٥ أعضاء');
    // "999+" takes the form of 999, which Arabic counts with 11 to 99 ("many").
    expect(localizeCount('thread_reply_count', 999, '٩٩٩+', () => 'legacy')).toBe('٩٩٩+ ردًا');
  });

  it('follows a region-tagged Arabic language too', () => {
    CometChatLocalize.init({ language: 'ar-SA', disableAutoDetection: true });
    expect(localizeCount('member_count', 2, '٢', () => 'legacy')).toBe('عضوان');
  });

  it('keeps English and every language without plural forms exactly as it was', () => {
    CometChatLocalize.init({ language: 'en-US', disableAutoDetection: true });
    expect(localizeCount('member_count', 1, '1', () => legacy(1))).toBe('1 Member');
    expect(localizeCount('member_count', 2, '2', () => legacy(2))).toBe('2 Members');
    CometChatLocalize.init({ language: 'de', disableAutoDetection: true });
    expect(localizeCount('member_count', 3, '3', () => '3 Mitglieder')).toBe('3 Mitglieder');
    // Russian has a "few" category but no forms in its bundle: it doesn't borrow English ones.
    CometChatLocalize.init({ language: 'ru', disableAutoDetection: true });
    expect(localizeCount('member_count', 2, '2', () => 'unchanged')).toBe('unchanged');
  });

  it("doesn't call the app's missing-key handler for languages without plural forms", () => {
    const missingKeyHandler = vi.fn();
    CometChatLocalize.init({ language: 'en-US', disableAutoDetection: true, missingKeyHandler });
    localizeCount('member_count', 4, '4', () => legacy(4));
    expect(ownPluralForms('last_seen_minutes_ago', '%d')).toBeUndefined();
    expect(missingKeyHandler).not.toHaveBeenCalled();
  });

  it('uses the forms an app adds for its own language', () => {
    CometChatLocalize.init({ language: 'ru', disableAutoDetection: true });
    CometChatLocalize.addTranslation({
      ru: { member_count_one: '{{count}} участник', member_count_few: '{{count}} участника', member_count_other: '{{count}} участников' },
    });
    expect(localizeCount('member_count', 2, '2', () => 'legacy')).toBe('2 участника');
    expect(localizeCount('member_count', 5, '5', () => 'legacy')).toBe('5 участников');
  });
});

describe('"X minutes/hours ago" in plural forms', () => {
  const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
  const ago = (ms: number) => Math.floor((NOW - ms) / 1000);
  const t = (key: string) => CometChatLocalize.getLocalizedString(key);

  afterEach(() => {
    vi.useRealTimers();
    CometChatLocalize.init({ language: 'en-US', disableAutoDetection: true });
  });

  const lastSeen = (secondsAgo: number) =>
    formatDate(
      ago(secondsAgo * 1000),
      {
        today: 'HH:mm',
        relativeTime: {
          minute: t('message_header_minute_ago'),
          minutes: t('message_header_minutes_ago'),
          hour: t('message_header_hour_ago'),
          hours: t('message_header_hours_ago'),
          ...(ownPluralForms('last_seen_minutes_ago', '%d') && { minutesPlural: ownPluralForms('last_seen_minutes_ago', '%d') }),
          ...(ownPluralForms('last_seen_hours_ago', '%d') && { hoursPlural: ownPluralForms('last_seen_hours_ago', '%d') }),
        },
      },
      'UTC',
      CometChatLocalize.getDateLocaleLanguage(),
      t
    );

  it.each([
    [30, 'منذ دقيقة'],
    [2 * 60, 'منذ دقيقتين'],
    [7 * 60, 'منذ ٧ دقائق'],
    [45 * 60, 'منذ ٤٥ دقيقة'],
    [60 * 60, 'منذ ساعة'],
    [2 * 3600, 'منذ ساعتين'],
    [5 * 3600, 'منذ ٥ ساعات'],
  ])('Arabic: %i seconds ago reads "%s"', (seconds, expected) => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    CometChatLocalize.init({ language: 'ar', disableAutoDetection: true });
    expect(lastSeen(seconds)).toBe(expected);
  });

  it('keeps English exactly as it was, including "1 minutes ago" past the first minute', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    CometChatLocalize.init({ language: 'en-US', disableAutoDetection: true });
    expect(lastSeen(30)).toBe('1 minute ago');
    expect(lastSeen(90)).toBe('1 minutes ago');
    expect(lastSeen(7 * 60)).toBe('7 minutes ago');
    expect(lastSeen(3600)).toBe('1 hour ago');
    expect(lastSeen(5 * 3600)).toBe('5 hours ago');
  });

  it('picks the form for the count at the time, so a periodic refresh stays right', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    CometChatLocalize.init({ language: 'ar', disableAutoDetection: true });
    const config = {
      relativeTime: {
        minutes: t('message_header_minutes_ago'),
        minutesPlural: ownPluralForms('last_seen_minutes_ago', '%d'),
      },
    };
    const seenAt = ago(2 * 60 * 1000);
    const read = () => formatDate(seenAt, config, 'UTC', CometChatLocalize.getDateLocaleLanguage(), t);
    expect(read()).toBe('منذ دقيقتين');
    vi.setSystemTime(NOW + 3 * 60 * 1000);
    expect(read()).toBe('منذ ٥ دقائق');
  });
});

// With date localization off, dates use 'en-US', but the forms are still the Arabic strings: the
// category was picked with English rules, so 2 minutes read "منذ 2 دقيقة" and 5 "منذ 5 دقيقة".
describe('"X minutes/hours ago" with disableDateTimeLocalization', () => {
  const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
  const t = (key: string) => CometChatLocalize.getLocalizedString(key);

  afterEach(() => {
    vi.useRealTimers();
    CometChatLocalize.init({ language: 'en-US', disableAutoDetection: true });
  });

  // What the message header passes to <cometchat-date>, which calls CometChatLocalize.formatDate.
  const lastSeen = (secondsAgo: number) =>
    CometChatLocalize.formatDate(Math.floor(NOW / 1000) - secondsAgo, {
      today: 'HH:mm',
      relativeTime: {
        minute: t('message_header_minute_ago'),
        minutes: t('message_header_minutes_ago'),
        hour: t('message_header_hour_ago'),
        hours: t('message_header_hours_ago'),
        minutesPlural: ownPluralForms('last_seen_minutes_ago', '%d'),
        hoursPlural: ownPluralForms('last_seen_hours_ago', '%d'),
      },
    });

  it.each([
    [30, 'منذ دقيقة'],
    [2 * 60, 'منذ دقيقتين'],
    [5 * 60, 'منذ 5 دقائق'],
    [11 * 60, 'منذ 11 دقيقة'],
    [2 * 3600, 'منذ ساعتين'],
    [5 * 3600, 'منذ 5 ساعات'],
  ])('Arabic: %i seconds ago reads "%s" (Arabic forms, Western digits)', (seconds, expected) => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    CometChatLocalize.init({ language: 'ar', disableAutoDetection: true, disableDateTimeLocalization: true });
    expect(CometChatLocalize.getDateLocaleLanguage()).toBe('en-US');
    expect(lastSeen(seconds)).toBe(expected);
  });

  it('keeps English as it was', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    CometChatLocalize.init({ language: 'en-US', disableAutoDetection: true, disableDateTimeLocalization: true });
    expect(lastSeen(30)).toBe('1 minute ago');
    expect(lastSeen(5 * 60)).toBe('5 minutes ago');
    expect(lastSeen(5 * 3600)).toBe('5 hours ago');
  });
});
