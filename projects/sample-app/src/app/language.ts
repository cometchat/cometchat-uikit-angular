import { CometChatLocalize } from '@cometchat/chat-uikit-angular';

/**
 * Language picker (RTL plan, task NG6.1).
 *
 * The app's language, kept in localStorage so a reload keeps the choice. The app, not the kit,
 * writes `<html lang>` and `<html dir>` from it (`applyDocumentLanguage`): the same path a
 * customer's app takes when it switches to a right-to-left language. Separate from the
 * "Kit direction" switch, which never touches `<html dir>`.
 */

const STORAGE_KEY = 'cometchat-language';

/** The picker's "System language" choice: the app follows the browser's language. */
export const SYSTEM_LANGUAGE = 'system';

/** The picker's choices, as in the React sample app: English, Arabic, and the browser's language. */
export const LANGUAGE_OPTIONS: readonly string[] = ['en-US', 'ar', SYSTEM_LANGUAGE];

/**
 * The choice used when none is stored: the browser's language, as the sample app did before the
 * picker (the theming E2E specs run it in fr-FR, de-DE and ja-JP).
 */
export const DEFAULT_LANGUAGE = SYSTEM_LANGUAGE;

export function getLanguageOptions(): readonly string[] {
  return LANGUAGE_OPTIONS;
}

/** A picker choice's label: "English", "العربية", or "System language" in the UI language. */
export function getLanguageOptionName(choice: string): string {
  if (choice === SYSTEM_LANGUAGE) return CometChatLocalize.getLocalizedString('language_system');
  if (choice === 'en-US') return getLanguageName('en');
  return getLanguageName(choice);
}

/** A language's name in that language (its endonym), e.g. "Deutsch", "日本語", "العربية". */
export function getLanguageName(language: string): string {
  try {
    const name = new Intl.DisplayNames([language], { type: 'language' }).of(language);
    if (name) return name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
  } catch {
    // Unknown or malformed code: fall through and show the code itself.
  }
  return language;
}

/** The stored language, or `null` when nothing (or something unusable) is stored. */
export function readStoredLanguage(): string | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)?.trim();
    if (!stored) return null;
    Intl.getCanonicalLocales(stored); // throws on a malformed tag such as "en_us"
    return stored;
  } catch {
    return null;
  }
}

export function storeLanguage(language: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Storage blocked (private mode, sandboxed iframe): the choice lasts until the next reload.
  }
}

/** The picker's current choice: the stored one, or the browser's language when none is stored. */
export function readLanguageChoice(): string {
  return readStoredLanguage() ?? DEFAULT_LANGUAGE;
}

/**
 * Applies the picked language to the kit, then sets the page's language and direction from the
 * language the kit ended up using. "System language" keeps the browser's language, which
 * `CometChatUIKit.init()` selects. Call after `init()` and before bootstrapping, so the page has
 * its direction before the first paint.
 */
export function applyLanguage(): void {
  const choice = readLanguageChoice();
  if (choice !== SYSTEM_LANGUAGE) CometChatLocalize.setCurrentLanguage(choice);
  applyDocumentLanguage(CometChatLocalize.getCurrentLanguage());
}

/** The app's job, not the kit's: `<html lang>` for screen readers, `<html dir>` for the layout. */
export function applyDocumentLanguage(language: string): void {
  const root = document.documentElement;
  root.lang = language;
  root.dir = CometChatLocalize.getDirection(language);
}
