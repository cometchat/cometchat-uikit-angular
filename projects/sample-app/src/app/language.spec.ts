/**
 * Language picker (RTL NG6.1): the app, not the kit, sets `<html lang>` and `<html dir>` from the
 * language, the same path a customer's app takes.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { CometChatLocalize } from '@cometchat/chat-uikit-angular';
import {
  applyLanguage,
  getLanguageName,
  getLanguageOptionName,
  getLanguageOptions,
  readLanguageChoice,
  readStoredLanguage,
  storeLanguage,
} from './language';
import { sampleAppTranslations } from './i18n';

describe('sample-app language picker', () => {
  afterEach(() => {
    localStorage.clear();
    CometChatLocalize.setCurrentLanguage('en-US');
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
  });

  it('offers English, Arabic and the system language, as the React sample app does', () => {
    expect(getLanguageOptions()).toEqual(['en-US', 'ar', 'system']);
  });

  it('labels the choices "English", "العربية" and "System language" in the UI language', () => {
    CometChatLocalize.addTranslation(sampleAppTranslations);
    expect(getLanguageOptionName('en-US')).toBe('English');
    expect(getLanguageOptionName('ar')).toBe('العربية');
    expect(getLanguageOptionName('system')).toBe('System language');
    CometChatLocalize.setCurrentLanguage('ar');
    expect(getLanguageOptionName('system')).toBe('لغة النظام');
  });

  it('names each language in that language', () => {
    expect(getLanguageName('ar')).toBe('العربية');
    expect(getLanguageName('de')).toBe('Deutsch');
    expect(getLanguageName('not a tag')).toBe('not a tag');
  });

  it('keeps the choice, and ignores a stored value that is not a language tag', () => {
    expect(readStoredLanguage()).toBeNull();
    storeLanguage('ar');
    expect(readStoredLanguage()).toBe('ar');
    localStorage.setItem('cometchat-language', 'en_us');
    expect(readStoredLanguage()).toBeNull();
  });

  it('applies a stored right-to-left language to the kit and to <html>', () => {
    storeLanguage('ar');
    applyLanguage();
    expect(CometChatLocalize.getCurrentLanguage()).toBe('ar');
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
  });

  it("with nothing stored, keeps the browser's language, as before the picker", () => {
    CometChatLocalize.setCurrentLanguage('de-DE');
    expect(readLanguageChoice()).toBe('system');
    applyLanguage();
    expect(CometChatLocalize.getCurrentLanguage()).toBe('de');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('with "System language", keeps the browser\'s language that the kit picked at init', () => {
    storeLanguage('system');
    CometChatLocalize.setCurrentLanguage('ar-SA');
    applyLanguage();
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');

    CometChatLocalize.setCurrentLanguage('de-DE');
    applyLanguage();
    expect(document.documentElement.lang).toBe('de');
    expect(document.documentElement.dir).toBe('ltr');
  });
});
