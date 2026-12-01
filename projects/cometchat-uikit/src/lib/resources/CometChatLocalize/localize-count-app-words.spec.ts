/**
 * An app's own count words win over the kit's new plural forms, as in the React kit.
 *
 * Apps supporting Arabic shipped their own strings through `addTranslation` before 5.4.0. One that
 * changed an old word (`thread_replies`) and not the new plural keys got the kit's new wording
 * instead of its own. The app's old word now wins until it writes the plural keys.
 *
 * Its own file: `addTranslation` changes the kit's bundles for the rest of the file.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CometChatLocalize } from './cometchat-localize';
import { isAppTranslation } from './app-translations';
import { localizeCount, ownPluralForms } from './localize-count';

const THREAD: readonly [string, string] = ['thread_reply', 'thread_replies'];
const MEMBERS: readonly [string, string] = ['message_header_member', 'message_header_members'];
const t = (key: string) => CometChatLocalize.getLocalizedString(key);

/** As the thread header builds its fallback. */
const replies = (count: number, formatted: string) =>
  localizeCount('thread_reply_count', count, formatted, () => `${formatted} ${t(count === 1 ? 'thread_reply' : 'thread_replies')}`, THREAD);

/** As the message header builds its fallback. */
const members = (count: number, formatted: string) =>
  localizeCount('member_count', count, formatted, () => `${formatted} ${t(count === 1 ? 'message_header_member' : 'message_header_members')}`, MEMBERS);

afterEach(() => {
  vi.useRealTimers();
  CometChatLocalize.init({ language: 'en-US', disableAutoDetection: true });
});

describe('an app that changed an old count word', () => {
  it('keeps its word for the counts that word is for, and the kit forms for the others', () => {
    CometChatLocalize.addTranslation({ ar: { thread_replies: 'تعليقات' } });
    CometChatLocalize.init({ language: 'ar', disableAutoDetection: true });
    expect(replies(7, '٧')).toBe('٧ تعليقات');
    expect(replies(2, '٢')).toBe('٢ تعليقات');
    // `thread_reply` (one) is still the kit's, so one reply takes the kit's form.
    expect(replies(1, '١')).toBe('رد واحد');
  });

  it('gets its plural forms when it writes them too', () => {
    CometChatLocalize.addTranslation({
      ar: { message_header_members: 'مشاركين', member_count_two: 'مشاركان', member_count_few: '{{count}} مشاركين' },
    });
    CometChatLocalize.init({ language: 'ar', disableAutoDetection: true });
    expect(members(2, '٢')).toBe('مشاركان');
    expect(members(5, '٥')).toBe('٥ مشاركين');
    // 11 is "many", which the app didn't write: the kit's form would win over the app's old word,
    // so the app's word is kept.
    expect(members(11, '١١')).toBe('١١ مشاركين');
  });

  it('applies to the relative last-seen time', () => {
    const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    CometChatLocalize.addTranslation({ ar: { message_header_minutes_ago: 'قبل %d دقائق' } });
    CometChatLocalize.init({ language: 'ar', disableAutoDetection: true });
    const config = {
      relativeTime: {
        minute: t('message_header_minute_ago'),
        minutes: t('message_header_minutes_ago'),
        hour: t('message_header_hour_ago'),
        hours: t('message_header_hours_ago'),
        // As the message header builds them.
        minutesPlural: ownPluralForms('last_seen_minutes_ago', '%d', ['message_header_minute_ago', 'message_header_minutes_ago']),
        hoursPlural: ownPluralForms('last_seen_hours_ago', '%d', ['message_header_hour_ago', 'message_header_hours_ago']),
      },
    };
    const lastSeen = (secondsAgo: number) => CometChatLocalize.formatDate(Math.floor(NOW / 1000) - secondsAgo, config);
    expect(lastSeen(5 * 60)).toBe('قبل ٥ دقائق');
    expect(lastSeen(2 * 60)).toBe('قبل ٢ دقائق');
    expect(lastSeen(11 * 60)).toBe('قبل ١١ دقائق');
    // The one-minute word and the hours are the kit's.
    expect(lastSeen(30)).toBe('منذ دقيقة');
    expect(lastSeen(2 * 3600)).toBe('منذ ساعتين');
  });

  it("doesn't count an empty string as the app's word", () => {
    CometChatLocalize.addTranslation({ ar: { message_header_member: '' } });
    expect(isAppTranslation('ar', 'message_header_member')).toBe(false);
    CometChatLocalize.init({ language: 'ar', disableAutoDetection: true });
    expect(members(1, '١')).toBe('عضو واحد');
  });

  it('keeps an English app word as before (English has no plural forms)', () => {
    CometChatLocalize.addTranslation({ 'en-US': { thread_replies: 'Comments' } });
    CometChatLocalize.init({ language: 'en-US', disableAutoDetection: true });
    expect(replies(7, '7')).toBe('7 Comments');
    expect(replies(1, '1')).toBe('1 Reply');
  });

  it("uses an app language's old words when it has no plural keys", () => {
    CometChatLocalize.addTranslation({ pl: { message_header_member: 'członek', message_header_members: 'członków' } });
    CometChatLocalize.init({ language: 'pl', disableAutoDetection: true });
    expect(members(1, '1')).toBe('1 członek');
    expect(members(5, '5')).toBe('5 członków');
  });

  it('records keys from init translationsForLanguage too', () => {
    CometChatLocalize.init({
      language: 'ar',
      disableAutoDetection: true,
      translationsForLanguage: { ar: { thread_view_replies: 'تعقيبات' } },
    });
    expect(isAppTranslation('ar', 'thread_view_replies')).toBe(true);
    expect(isAppTranslation('ar', 'thread_view_reply_count_few')).toBe(false);
  });
});
