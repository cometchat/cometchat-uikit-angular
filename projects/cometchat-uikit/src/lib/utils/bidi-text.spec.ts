/**
 * Text direction of content and labels (RTL plan NG3.2).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { containsRtl, firstStrongDirection, setGlobalLayoutDirection } from './layout-direction';
import {
  FSI,
  PDI,
  formatCount,
  isolateEmailsIn,
  isolateEmailsInHtml,
  isolateForBidi,
  labelDirection,
} from './bidi-text';
import { CometChatLocalize } from '../resources/CometChatLocalize/cometchat-localize';
import { growthOnFourTimesTheInput } from '../testing/test-helpers';

describe('text direction helpers', () => {
  afterEach(() => {
    setGlobalLayoutDirection('auto');
    CometChatLocalize.setCurrentLanguage('en-US');
  });

  describe('containsRtl', () => {
    it('finds Arabic, Hebrew and the right-to-left mark', () => {
      expect(containsRtl('مرحبا')).toBe(true);
      expect(containsRtl('שלום')).toBe(true);
      expect(containsRtl('a‏b')).toBe(true);
    });

    it('is false for left-to-right text and Western digits', () => {
      expect(containsRtl('Hello, 12:05 AM')).toBe(false);
      expect(containsRtl('')).toBe(false);
    });

    it('counts Arabic-Indic digits, unlike firstStrongDirection, which skips them as weak', () => {
      // containsRtl matches the whole right-to-left block range, digits included. It only decides
      // whether text needs isolating, where isolating digits too is harmless.
      expect(containsRtl('١٢:٠٥')).toBe(true);
      expect(firstStrongDirection('١٢:٠٥')).toBeUndefined();
    });
  });

  describe('firstStrongDirection', () => {
    it('takes the first letter', () => {
      expect(firstStrongDirection('Hello مرحبا')).toBe('ltr');
      expect(firstStrongDirection('مرحبا Hello')).toBe('rtl');
      expect(firstStrongDirection('12. ?! مرحبا')).toBe('rtl');
    });

    it('treats the strong right-to-left punctuation as strong ("؟", "؛", "־"), as the React kit does', () => {
      expect(firstStrongDirection('؟ hello')).toBe('rtl');
      expect(firstStrongDirection('؛ hello')).toBe('rtl');
      expect(firstStrongDirection('־ hello')).toBe('rtl');
      expect(firstStrongDirection('؟')).toBe('rtl');
      // The Arabic comma, Arabic-Indic digits and combining marks stay weak.
      expect(firstStrongDirection('٣ new messages')).toBe('ltr');
      expect(firstStrongDirection('،Hi')).toBe('ltr');
      expect(firstStrongDirection('، ١ hello')).toBe('ltr');
      expect(firstStrongDirection('\u064B hello')).toBe('ltr');
    });

    it('is undefined with no letters, so the element follows its surroundings', () => {
      expect(firstStrongDirection('12:05 👍 !!')).toBeUndefined();
      expect(firstStrongDirection('')).toBeUndefined();
    });

    it('skips tags, entities, mentions and isolated names', () => {
      expect(firstStrongDirection('<b class="x">مرحبا</b>')).toBe('rtl');
      expect(firstStrongDirection('&amp; مرحبا')).toBe('rtl');
      expect(
        firstStrongDirection(
          '<span class="cometchat-mentions cometchat-mentions-other">@George</span> مرحبا'
        )
      ).toBe('rtl');
      expect(firstStrongDirection(`${FSI}George${PDI}: مرحبا`)).toBe('rtl');
    });
    it('keeps an unclosed isolate or "<" as text', () => {
      expect(firstStrongDirection('\u2068\u2069 مرحبا')).toBe('rtl');
      expect(firstStrongDirection('\u2068George: مرحبا')).toBe('ltr');
      expect(firstStrongDirection('<> abc')).toBe('ltr');
      expect(firstStrongDirection('<<b> مرحبا')).toBe('rtl');
    });

    it('gives the same result as the regular expressions it replaces', () => {
      const before = (html: string) => {
        const text = html
          .replace(/\u2068[^\u2069]*\u2069/g, ' ')
          .replace(/<span[^>]*class="[^"]*cometchat-mention[^"]*"[^>]*>[\s\S]*?<\/span>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&[a-z0-9#]+;/gi, ' ');
        for (const char of text) {
          if (/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC\u200F\u202B\u202E\u2067]/u.test(char)) {
            return 'rtl';
          }
          if (/[\p{L}\u200E\u202A\u202D\u2066]/u.test(char)) return 'ltr';
        }
        return undefined;
      };
      const parts = ['\u2068', '\u2069', '<', '>', 'a', 'ب', ' ', '&amp;', '1'];
      let seed = 7;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 3000; i++) {
        let html = '';
        for (let j = Math.floor(random() * 12); j > 0; j--) {
          html += parts[Math.floor(random() * parts.length)] ?? '';
        }
        expect(firstStrongDirection(html), JSON.stringify(html)).toBe(before(html));
      }
    });

    it('stays linear on long text with unclosed isolates or "<" (no quadratic rescans)', () => {
      // Linear work grows about 4x on 4x the input; a rescan from every opener grew about 16x.
      for (const opener of ['\u2068', '<']) {
        expect(growthOnFourTimesTheInput(n => `${opener}a`.repeat(n), firstStrongDirection, 10_000) ?? 0).toBeLessThan(10);
      }
    });
  });

  describe('isolateForBidi', () => {
    it('leaves all-left-to-right text unchanged in a left-to-right kit', () => {
      expect(isolateForBidi('George Alan', 'Hello how are you?')).toBe('George Alan');
    });

    it('isolates when the value or its context is right-to-left', () => {
      expect(isolateForBidi('علي', 'Hello')).toBe(`${FSI}علي${PDI}`);
      expect(isolateForBidi('George', 'مرحبا')).toBe(`${FSI}George${PDI}`);
    });

    it('isolates when the kit is set to right-to-left', () => {
      setGlobalLayoutDirection('rtl');
      expect(isolateForBidi('George', 'Hello')).toBe(`${FSI}George${PDI}`);
    });

    it('never wraps an empty value', () => {
      setGlobalLayoutDirection('rtl');
      expect(isolateForBidi('', 'مرحبا')).toBe('');
    });
  });

  describe('isolateEmailsIn', () => {
    it('wraps an address in <bdi dir="ltr"> and keeps the text around it', () => {
      const html = isolateEmailsInHtml('راسلني على george.alan@example.com شكرا');
      expect(html).toBe('راسلني على <bdi dir="ltr">george.alan@example.com</bdi> شكرا');
    });

    it('skips links, code, mentions and existing <bdi>s', () => {
      const html =
        '<a href="mailto:a@b.com">a@b.com</a> <code>c@d.com</code> ' +
        '<span class="cometchat-mentions">@George</span> <bdi>e@f.com</bdi>';
      expect(isolateEmailsInHtml(html)).toBe(html);
    });

    it('returns HTML with no address as written', () => {
      const html = '<p class="x">Hello @George, 12:05</p>';
      expect(isolateEmailsInHtml(html)).toBe(html);
    });

    it('is idempotent', () => {
      const div = document.createElement('div');
      div.innerHTML = 'mail a@b.com';
      expect(isolateEmailsIn(div)).toBe(1);
      expect(isolateEmailsIn(div)).toBe(0);
      expect(div.innerHTML).toBe('mail <bdi dir="ltr">a@b.com</bdi>');
    });
  });

  describe('labelDirection', () => {
    it("is the UI language's direction", () => {
      expect(labelDirection()).toBe('ltr');
      CometChatLocalize.setCurrentLanguage('ar');
      expect(labelDirection()).toBe('rtl');
    });

    // A Hebrew, Persian or Urdu browser: the kit has no strings in those languages, so it shows
    // English, and its labels must read left to right, not "!Oops".
    it.each(['he-IL', 'he', 'fa-IR', 'ur-PK'])(
      "follows the language shown, not the one requested ('%s' shows English)",
      (tag) => {
        CometChatLocalize.setCurrentLanguage(tag);
        expect(CometChatLocalize.getCurrentLanguage()).toBe('en-US');
        expect(labelDirection()).toBe('ltr');
        expect(CometChatLocalize.getDirection()).toBe('ltr');
        expect(document.body.getAttribute('data-cometchat-language-direction')).toBe('ltr');
        // Asked about the tag itself, the direction is still the language's own.
        expect(CometChatLocalize.getDirection(tag)).toBe('rtl');
      }
    );

    it("is right to left for a regional Arabic tag, which shows the Arabic strings", () => {
      CometChatLocalize.setCurrentLanguage('ar-EG');
      expect(labelDirection()).toBe('rtl');
    });
  });

  describe('formatCount', () => {
    it('writes Latin digits in English and Arabic-Indic digits in Arabic', () => {
      expect(formatCount(15)).toBe('15');
      CometChatLocalize.setCurrentLanguage('ar');
      expect(formatCount(15)).toBe('١٥');
    });
  });
});
