/**
 * The member count under a group's name in Group Info and the join-group dialog (RTL QA): in
 * Arabic it read "4 الأعضاء" / "1 أعضاء" (Latin digits, the Members tab label as the unit) where
 * the kit's message header reads "٤ أعضاء" / "١ عضو". Other languages now read as the message
 * header does; English keeps its wording from before RTL support.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CometChatLocalize } from '@cometchat/chat-uikit-angular';
import { memberCountLabel } from './member-count';
import { sampleAppTranslations } from './i18n';

describe('sample-app member count label', () => {
  // The sample app registers its own strings after init (main.ts).
  beforeAll(() => CometChatLocalize.addTranslation(sampleAppTranslations));
  afterEach(() => CometChatLocalize.setCurrentLanguage('en-US'));

  it('reads in English exactly as before RTL support: "1 Members", "4 Members"', () => {
    // dev-v5 wrote "{count} Members" in both places ('details_members' and 'members'), for every
    // count. The English wording is kept as it was; only other languages get a singular.
    expect(memberCountLabel(1)).toBe('1 Members');
    expect(memberCountLabel(4)).toBe('4 Members');
    CometChatLocalize.setCurrentLanguage('en-GB');
    expect(memberCountLabel(1)).toBe('1 Members');
  });

  it('uses the Arabic plural forms, in Arabic digits', () => {
    // One and two have their own words, 3 to 10 the plural, 11 to 99 the singular with tanween,
    // and 0 and 100 the singular; before, every count above one read "أعضاء".
    CometChatLocalize.setCurrentLanguage('ar');
    expect(memberCountLabel(0)).toBe('٠ عضو');
    expect(memberCountLabel(1)).toBe('عضو واحد');
    expect(memberCountLabel(2)).toBe('عضوان');
    expect(memberCountLabel(3)).toBe('٣ أعضاء');
    expect(memberCountLabel(11)).toBe('١١ عضوًا');
    expect(memberCountLabel(100)).toBe('١٠٠ عضو');
  });

  it('shows the word alone, not "NaN Members", when a group has no count', () => {
    expect(memberCountLabel(undefined)).toBe('Members');
    expect(memberCountLabel(null)).toBe('Members');
    expect(memberCountLabel(Number.NaN)).toBe('Members');
    CometChatLocalize.setCurrentLanguage('ar');
    expect(memberCountLabel(undefined)).toBe('أعضاء');
  });

  it('uses a singular in the other languages', () => {
    CometChatLocalize.setCurrentLanguage('de');
    expect(memberCountLabel(1)).toBe('1 Mitglied');
    expect(memberCountLabel(3)).toBe('3 Mitglieder');
  });
});
