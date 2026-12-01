/**
 * The strings an app supplied through `CometChatLocalize.addTranslation` (or `init`'s
 * `translationsForLanguage`), by language.
 *
 * `addTranslation` merges an app's strings into the kit's own bundles, so once merged an app's
 * word can't be told from the kit's. Counts need to tell them apart: an app that changed an old
 * count word (`thread_replies`) before the plural keys existed keeps its word (localize-count.ts).
 *
 * @internal
 */
const appKeys = new Map<string, Set<string>>();

/** Records the keys of `resources` as the app's own, per language. */
export function recordAppTranslations(resources: Record<string, Record<string, string>>): void {
  for (const language in resources) {
    const strings = resources[language];
    if (!strings) continue;
    let keys = appKeys.get(language);
    if (!keys) appKeys.set(language, (keys = new Set()));
    for (const key in strings) {
      // An empty string reads as missing (`getLocalizedString` skips it), so it isn't the app's word.
      if (strings[key]) keys.add(key);
      else keys.delete(key);
    }
  }
}

/** Whether the app supplied `key` for `language`. */
export function isAppTranslation(language: string, key: string): boolean {
  return appKeys.get(language)?.has(key) ?? false;
}
