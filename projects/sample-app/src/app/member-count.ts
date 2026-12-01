import { CometChatLocalize } from '@cometchat/chat-uikit-angular';

/**
 * A group's member count under the group name in Group Info and the join-group dialog, in the UI
 * locale's digits and the language's plural form.
 *
 * The forms are the sample app's `group_member_count_<category>` strings, picked with
 * `Intl.PluralRules`. Arabic's are whole phrases with `{{count}}` ("عضوان" for two, "١١ عضوًا"),
 * because the word changes with the number. The other languages have a word that follows the
 * number: "4 Mitglieder" / "1 Mitglied" in German. English keeps its wording from before RTL
 * support, "{count} Members" for every count, so its singular word is also "Members".
 */
export function memberCountLabel(count: number | null | undefined): string {
  // Typed as a number, but a group built locally can have no count: show the word alone, as the
  // template did before RTL support, not "NaN Members".
  if (count == null || !Number.isFinite(count)) return CometChatLocalize.getLocalizedString('members');
  const number = formatNumber(count);
  const form = pluralForm(count);
  return phrases() ? form.replace(/\{\{count\}\}/g, number) : `${number} ${form}`;
}

/** The `group_member_count` form for `count` in the UI language, else its `_other` form. */
function pluralForm(count: number): string {
  let category = 'other';
  try {
    category = new Intl.PluralRules(CometChatLocalize.getCurrentLanguage() || 'en').select(count);
  } catch {
    category = count === 1 ? 'one' : 'other';
  }
  return (
    CometChatLocalize.getLocalizedString(`group_member_count_${category}`) ||
    CometChatLocalize.getLocalizedString('group_member_count_other')
  );
}

/** Whether the UI language's forms are whole phrases (they place the number themselves). */
function phrases(): boolean {
  return CometChatLocalize.getLocalizedString('group_member_count_other').includes('{{count}}');
}

/** A number in the UI locale's digits, without grouping (as the kit formats its counts). */
function formatNumber(value: number): string {
  try {
    return new Intl.NumberFormat(CometChatLocalize.getDateLocaleLanguage(), { useGrouping: false }).format(value);
  } catch {
    return String(value);
  }
}
