/**
 * Layout direction resolver, global setting and helpers (RTL plan NG1.3, contract F2).
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  getGlobalLayoutDirection,
  getLanguageDirection,
  logicalArrowKey,
  normalizeLayoutDirection,
  resolveLayoutDirection,
  setGlobalLayoutDirection,
  rememberedTextDirection,
} from './layout-direction';
import { UIKitSettingsBuilder } from '../UIKitSettings';
import { CometChatUIKit } from '../cometchat-uikit';
import { CometChatLocalize } from '../resources/CometChatLocalize/cometchat-localize';

describe('layout direction', () => {
  afterEach(() => setGlobalLayoutDirection('auto'));

  describe('resolveLayoutDirection', () => {
    it('writes nothing when nothing is set and the global setting is auto', () => {
      expect(resolveLayoutDirection({ global: 'auto' })).toBeUndefined();
      expect(resolveLayoutDirection({})).toBeUndefined();
    });

    it('uses the global setting when it is ltr or rtl', () => {
      expect(resolveLayoutDirection({ global: 'rtl' })).toBe('rtl');
      expect(resolveLayoutDirection({ global: 'ltr' })).toBe('ltr');
    });

    it('prefers the enclosing component over the global setting', () => {
      expect(resolveLayoutDirection({ inherited: 'ltr', global: 'rtl' })).toBe('ltr');
    });

    it("prefers the component's own setting over everything", () => {
      expect(resolveLayoutDirection({ own: 'rtl', inherited: 'ltr', global: 'ltr' })).toBe('rtl');
    });

    it('ignores invalid values, as unset', () => {
      expect(
        resolveLayoutDirection({ own: 'auto' as never, inherited: 'up' as never, global: 'rtl' })
      ).toBe('rtl');
    });
  });

  it('normalizes unknown global values to auto', () => {
    expect(normalizeLayoutDirection('rtl')).toBe('rtl');
    expect(normalizeLayoutDirection('RTL')).toBe('auto');
    expect(normalizeLayoutDirection(undefined)).toBe('auto');
  });

  describe('global setting', () => {
    it("defaults to 'auto' in UIKitSettings", () => {
      expect(new UIKitSettingsBuilder().build().getLayoutDirection()).toBe('auto');
    });

    it('is set by UIKitSettingsBuilder.setLayoutDirection()', () => {
      const settings = new UIKitSettingsBuilder().setLayoutDirection('rtl').build();
      expect(settings.getLayoutDirection()).toBe('rtl');
    });

    it('drops an invalid builder value to auto', () => {
      const settings = new UIKitSettingsBuilder().setLayoutDirection('sideways' as never).build();
      expect(settings.getLayoutDirection()).toBe('auto');
    });

    it('is applied by CometChatUIKit.init() before it resolves', () => {
      const settings = new UIKitSettingsBuilder()
        .setAppId('app')
        .setRegion('us')
        .setAuthKey('key')
        .setLayoutDirection('rtl')
        .build();
      // The SDK call itself may fail in tests; the direction is set synchronously before it.
      CometChatUIKit.init(settings)?.catch(() => undefined);
      expect(getGlobalLayoutDirection()).toBe('rtl');
    });

    it('is changed at runtime by CometChatUIKit.setLayoutDirection()', () => {
      CometChatUIKit.setLayoutDirection('rtl');
      expect(getGlobalLayoutDirection()).toBe('rtl');
      CometChatUIKit.setLayoutDirection('auto');
      expect(getGlobalLayoutDirection()).toBe('auto');
    });
  });

  describe('getDirection', () => {
    it.each(['ar', 'he', 'fa', 'ur', 'ar-SA', 'he_IL', 'FA-ir', ' ur '])("'%s' is rtl", (lang) => {
      expect(getLanguageDirection(lang)).toBe('rtl');
      expect(CometChatLocalize.getDirection(lang)).toBe('rtl');
    });

    it.each(['en-US', 'fr', 'zh-TW', 'hi', 'arn', ''])("'%s' is ltr", (lang) => {
      expect(CometChatLocalize.getDirection(lang)).toBe('ltr');
    });

    // Same list as the React kit: any language whose likely script is right to left.
    it.each(['ps', 'sd', 'ckb', 'ug', 'yi', 'dv', 'iw', 'pa-Arab', 'az-Arab', 'ps-AF', 'ckb-IQ'])(
      "'%s' is rtl (script from Intl.Locale)",
      (lang) => {
        expect(getLanguageDirection(lang)).toBe('rtl');
        expect(CometChatLocalize.getDirection(lang)).toBe('rtl');
      }
    );

    it.each(['pa', 'sd-Deva', 'uz', 'tr', 'ar-Latn', 'not a tag'])("'%s' is ltr", (lang) => {
      expect(getLanguageDirection(lang)).toBe('ltr');
    });

    describe('without Intl.Locale', () => {
      const locale = Intl.Locale;
      afterEach(() => {
        (Intl as { Locale: unknown }).Locale = locale;
      });

      it('falls back to the base language and a script subtag', () => {
        (Intl as { Locale: unknown }).Locale = undefined;
        for (const lang of ['ar', 'he-IL', 'iw', 'ps', 'sd', 'ckb', 'ug', 'yi', 'dv', 'fa_IR', 'pa-Arab']) {
          expect(getLanguageDirection(lang), lang).toBe('rtl');
        }
        for (const lang of ['en-US', 'pa', 'fr', '']) {
          expect(getLanguageDirection(lang), lang).toBe('ltr');
        }
      });
    });

    it("uses the kit's language when called without one", () => {
      const before = CometChatLocalize.getCurrentLanguage();
      try {
        CometChatLocalize.setCurrentLanguage('ar');
        expect(CometChatLocalize.getDirection()).toBe('rtl');
        CometChatLocalize.setCurrentLanguage('fr');
        expect(CometChatLocalize.getDirection()).toBe('ltr');
      } finally {
        CometChatLocalize.setCurrentLanguage(before);
      }
    });

    it("never sets the document's direction, even when the language becomes right to left", () => {
      const before = CometChatLocalize.getCurrentLanguage();
      document.documentElement.removeAttribute('dir');
      document.body.removeAttribute('dir');
      try {
        CometChatLocalize.init({ language: 'ar', disableAutoDetection: true });
        CometChatLocalize.setCurrentLanguage('he');
        CometChatLocalize.getDirection('ar');
        expect(document.documentElement.hasAttribute('dir')).toBe(false);
        expect(document.body.hasAttribute('dir')).toBe(false);
        expect(document.documentElement.style.direction).toBe('');
        expect(document.body.style.direction).toBe('');
      } finally {
        CometChatLocalize.init({ language: before, disableAutoDetection: true });
      }
    });
  });

  describe('logicalArrowKey', () => {
    it('swaps left and right in an rtl element only', () => {
      const rtl = document.createElement('div');
      rtl.setAttribute('dir', 'rtl');
      rtl.style.direction = 'rtl';
      document.body.appendChild(rtl);
      const ltr = document.createElement('div');
      document.body.appendChild(ltr);
      try {
        expect(logicalArrowKey('ArrowLeft', rtl)).toBe('ArrowRight');
        expect(logicalArrowKey('ArrowRight', rtl)).toBe('ArrowLeft');
        expect(logicalArrowKey('ArrowUp', rtl)).toBe('ArrowUp');
        expect(logicalArrowKey('ArrowLeft', ltr)).toBe('ArrowLeft');
      } finally {
        rtl.remove();
        ltr.remove();
      }
    });
  });
});

describe('rememberedTextDirection', () => {
  it("gives each text's own direction, left to right without letters, as it changes and changes back", () => {
    const dirOf = rememberedTextDirection();
    expect(dirOf('Hello')).toBe('ltr');
    expect(dirOf('Hello')).toBe('ltr');
    expect(dirOf('مرحبا')).toBe('rtl');
    expect(dirOf('123 + 456 = 579')).toBe('ltr');
    expect(dirOf('مرحبا')).toBe('rtl');
    expect(dirOf('')).toBe('ltr');
  });

  it('keeps a separate memory per binding site', () => {
    const a = rememberedTextDirection();
    const b = rememberedTextDirection();
    expect(a('مرحبا')).toBe('rtl');
    expect(b('Hello')).toBe('ltr');
    expect(a('مرحبا')).toBe('rtl');
  });
});
