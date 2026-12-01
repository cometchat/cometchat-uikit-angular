/**
 * Counts in the UI language's plural forms: "عضوان" (two members), "١١ عضوًا", "منذ دقيقتين".
 *
 * A key `name` can have a whole-phrase form per `Intl.PluralRules` category of the language,
 * `name_zero`, `name_one`, `name_two`, `name_few`, `name_many` and `name_other`, with `{{count}}`
 * where the number goes (a form may leave the number out, as Arabic does for one and two). Like
 * the offline notices' `getLocalizedPlural`, a missing category falls back to `name_other`.
 *
 * Unlike that lookup, only the bundle of the language the UI is in counts, never the fallback
 * language's: a language without forms of its own keeps the text it had before ("4 Members"),
 * so English and every language that only has the old "1 / more than 1" words are unchanged.
 * Today only Arabic has the forms; an app can add them for its own languages with
 * `CometChatLocalize.addTranslation`.
 *
 * @internal
 */
import { CometChatLocalize } from './cometchat-localize';
import { isAppTranslation } from './app-translations';

/** The plural categories `Intl.PluralRules` can return. */
export type CometChatPluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

const CATEGORIES: readonly CometChatPluralCategory[] = ['zero', 'one', 'two', 'few', 'many', 'other'];

/**
 * The bundle of the language the UI is in. Read directly, not through `getLocalizedString`,
 * which would answer from the fallback language and call the app's missing-key handler for every
 * language that has no plural forms.
 */
function currentBundle(): Record<string, string> | undefined {
  const bundles = (CometChatLocalize as unknown as { translations?: Record<string, Record<string, string>> })
    .translations;
  return bundles?.[CometChatLocalize.getCurrentLanguage()];
}

/** The plural category of `count` in the UI language ('other' if the platform can't tell). */
export function pluralCategory(count: number): CometChatPluralCategory {
  try {
    return new Intl.PluralRules(CometChatLocalize.getCurrentLanguage() || 'en').select(count) as CometChatPluralCategory;
  } catch {
    return count === 1 ? 'one' : 'other';
  }
}

/**
 * The single and plural word a count was written with before the plural keys (5.3 and earlier),
 * as "<count> <word>": `[word for 1, word for any other count]`.
 */
export type CometChatLegacyCountKeys = readonly [one: string, other: string];

/** The bundle's key for `category`'s form of `key`, else for its `other` form, else undefined. */
function formKey(bundle: Record<string, string>, key: string, category: CometChatPluralCategory): string | undefined {
  if (bundle[`${key}_${category}`]) return `${key}_${category}`;
  if (bundle[`${key}_other`]) return `${key}_other`;
  return undefined;
}

/**
 * Whether the app's old word wins over the kit's plural form, as in the React kit: the app
 * changed `oldKey` (`thread_replies: 'تعليقات'`, through `addTranslation`) and not the plural
 * form `pluralKey`, which is then the kit's. An app that wrote the plural keys gets them.
 */
function keepsAppWord(oldKey: string, pluralKey: string): boolean {
  const language = CometChatLocalize.getCurrentLanguage();
  return isAppTranslation(language, oldKey) && !isAppTranslation(language, pluralKey);
}

/**
 * The UI language's own forms of `key`, by category, or `undefined` when it has none. `count`
 * stands for the number in each form: `{{count}}` keeps the bundle's placeholder, `'%d'` gives
 * the date formatter's relative-time placeholder.
 *
 * With `legacyKeys`, a category whose old word the app changed and whose form is the kit's takes
 * the app's old word instead (see `keepsAppWord`); every category is then filled, so the date
 * formatter's fall back to `other` can't skip it. The `one` category takes the word for 1 and the
 * others the plural word: exact for the kit's own forms, which only Arabic has, where `one` is 1.
 */
export function ownPluralForms(
  key: string,
  count = '{{count}}',
  legacyKeys?: CometChatLegacyCountKeys
): Partial<Record<CometChatPluralCategory, string>> | undefined {
  const bundle = currentBundle();
  if (!bundle) return undefined;
  let forms: Partial<Record<CometChatPluralCategory, string>> | undefined;
  for (const category of CATEGORIES) {
    const text = bundle[`${key}_${category}`];
    if (text) (forms ??= {})[category] = text.replace(/\{\{count\}\}/g, count);
  }
  if (!forms || !legacyKeys) return forms;
  for (const category of CATEGORIES) {
    const pluralKey = formKey(bundle, key, category);
    if (!pluralKey) continue;
    const oldKey = category === 'one' ? legacyKeys[0] : legacyKeys[1];
    forms[category] = keepsAppWord(oldKey, pluralKey)
      ? CometChatLocalize.getLocalizedString(oldKey)
      : bundle[pluralKey].replace(/\{\{count\}\}/g, count);
  }
  return forms;
}

/**
 * `count` with its noun in the UI language's plural form, with `formattedCount` (the number in
 * the locale's digits, or "٩٩٩+") where the form has `{{count}}`. When the UI language has no
 * forms for `key`, returns `fallback()`: the text the caller built before plural forms existed.
 * With `legacyKeys` (the old words `fallback` uses), `fallback()` also wins when the app changed
 * the old word for this count but not the plural form, so an app's own wording stays.
 */
export function localizeCount(
  key: string,
  count: number,
  formattedCount: string,
  fallback: () => string,
  legacyKeys?: CometChatLegacyCountKeys
): string {
  const bundle = currentBundle();
  const pluralKey = bundle && formKey(bundle, key, pluralCategory(count));
  if (!bundle || !pluralKey) return fallback();
  if (legacyKeys && keepsAppWord(count === 1 ? legacyKeys[0] : legacyKeys[1], pluralKey)) return fallback();
  return bundle[pluralKey].replace(/\{\{count\}\}/g, formattedCount);
}
