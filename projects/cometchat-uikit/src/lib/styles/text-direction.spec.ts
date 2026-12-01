/**
 * Text direction in right-to-left layouts (RTL plan NG3.2): the stylesheet rules that jsdom can't
 * lay out, checked as rules.
 *
 * - The kit's labels read in the UI language's direction (styles/text-direction.css), from the
 *   attribute `CometChatLocalize.init()` writes on the body.
 * - Content that carries its own `dir` is aligned from its parent's direction, never with
 *   `text-align: match-parent` or `start`: Chromium resolves those against the element's own
 *   direction, so an English file name in an RTL bubble sat on the left.
 * - The composer's placeholder sits on the layout's start side.
 */
import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { globSync } from 'glob';
import { CometChatLocalize } from '../resources/CometChatLocalize/cometchat-localize';
import { LANGUAGE_DIRECTION_ATTRIBUTE } from '../utils/layout-direction';

const LIB = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(LIB, rel), 'utf8');
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The rule for `selector` in `css`, as `selector { body }` with any whitespace. */
const ruleFor = (selector: string, body: string): RegExp =>
  new RegExp(`${escape(selector).replace(/ /g, '\\s*')}\\s*\\{\\s*${escape(body)}\\s*\\}`);

describe('text direction (RTL)', () => {
  describe("the kit's labels (styles/text-direction.css)", () => {
    const css = read('styles/text-direction.css');
    const labelBlock = /:where\(([\s\S]*?)\)\s*\{\s*direction: var\(--cometchat-language-direction, ltr\);\s*unicode-bidi: isolate;\s*\}/.exec(css);

    it('ships with the global kit stylesheet', () => {
      expect(read('styles/css-variables.css')).toContain("@import './text-direction.css';");
    });

    it('maps the body attribute to the language direction property', () => {
      for (const dir of ['ltr', 'rtl']) {
        expect(css).toMatch(
          ruleFor(`[${LANGUAGE_DIRECTION_ATTRIBUTE}='${dir}']`, `--cometchat-language-direction: ${dir};`)
        );
      }
    });

    it.each([
      // Empty and error states ("OOPS!", "Something went wrong. Please try again.")
      '.cometchat-call-logs__error-state-view-body-title',
      '.cometchat-call-logs__empty-state-view-body-description',
      '.cometchat-group-members__error-state-view-title',
      '.cometchat-users__error-state-view-subtitle',
      '.cometchat-groups__empty-state-view-subtitle',
      '.cometchat-search__error-view-body-title',
      '.cometchat-search__empty-view-body-description',
      '.cometchat-conversation-summary__error',
      '.cometchat-conversation-summary__empty',
      '.cometchat-smart-replies__error-text',
      '.cometchat-conversation-starter__error-text',
      '.cometchat-message-list__error-text',
      '.cometchat-pinned-messages__empty-subtitle',
      '.cometchat-pinned-messages__state > p',
      '.cometchat-saved-messages__empty-subtitle',
      '.cometchat-saved-messages__state > p',
      '.cometchat-attachment-tile__error-text',
      // Dialogs ("Do you want to unpin…?", "…about this message.")
      '.cometchat-change-scope__description',
      '.cometchat-confirm-dialog__content-description',
      '.cometchat-flag-message-dialog__header-subtitle',
      // Call screens: "Calling...", not "...Calling" (RTL QA bug 6)
      '.cometchat-outgoing-call__subtitle',
      // "1 of 5"
      '.cometchat-fullscreen-viewer__index-display',
      // Toasts: "Message copied to clipboard.", not ".Message copied to clipboard" (RTL QA)
      '.cometchat-toast__text',
    ])('reads %s in the UI language\'s direction', (selector) => {
      expect(labelBlock).not.toBeNull();
      const selectors = labelBlock![1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim());
      expect(selectors).toContain(selector);
    });

    it('gives placeholders their own direction on the layout\'s start side, typed text untouched', () => {
      const inputs = [
        '.cometchat-search-bar__input',
        '.cometchat-search__input input',
        '.cometchat-flag-message-dialog__remark-input',
        '.cometchat-create-poll__input',
        '.cometchat-link-dialog__input',
      ];
      const placeholderRule = /:where\(([^)]*)\)::placeholder\s*\{\s*unicode-bidi: plaintext;\s*\}/.exec(css);
      const rtlRule = /:where\(([^)]*)\):dir\(rtl\)::placeholder\s*\{\s*text-align: right;\s*\}/.exec(css);
      const ltrRule = /:where\(([^)]*)\):dir\(ltr\)::placeholder\s*\{\s*text-align: left;\s*\}/.exec(css);
      for (const input of inputs) {
        expect(placeholderRule?.[1]).toContain(input);
        expect(rtlRule?.[1]).toContain(input);
        expect(ltrRule?.[1]).toContain(input);
      }
      // The search bar's typed text still takes its own direction.
      expect(read('components/base-elements/cometchat-search-bar/cometchat-search-bar.component.css')).toMatch(
        ruleFor('.cometchat-search-bar__input', 'unicode-bidi: plaintext;')
      );
      // So does the text typed in the report and link dialogs.
      expect(read('components/base-elements/cometchat-flag-message-dialog/cometchat-flag-message-dialog.component.css')).toMatch(
        /\.cometchat-flag-message-dialog__remark-input\s*\{[^}]*unicode-bidi: plaintext;/
      );
      expect(read('components/base-elements/cometchat-link-dialog/cometchat-link-dialog.component.css')).toMatch(
        /\.cometchat-link-dialog__input:not\(\[dir='ltr'\]\)\s*\{[^}]*unicode-bidi: plaintext;/
      );
    });

    // The Chats search panel and the message search (cometchat-search) showed "hello world." as
    // ".hello world" in right to left (RTL QA); their typed text takes its own direction too.
    it('gives the search panel\'s typed text its own direction, as the search bar does', () => {
      expect(read('components/cometchat-search/cometchat-search.component.css')).toMatch(
        ruleFor('.cometchat-search__input input', 'unicode-bidi: plaintext;')
      );
    });

    it.each([
      ['components/base-elements/cometchat-conversation-summary/cometchat-conversation-summary.component.css', ':is(.cometchat-conversation-summary__empty, .cometchat-conversation-summary__error)'],
      ['components/base-elements/cometchat-flag-message-dialog/cometchat-flag-message-dialog.component.css', '.cometchat-flag-message-dialog__header-subtitle'],
      ['components/cometchat-attachment-tile/cometchat-attachment-tile.component.css', '.cometchat-attachment-tile__error-text'],
      ['components/base-elements/cometchat-media-recorder/cometchat-media-recorder.component.css', '.cometchat-media-recorder__inline-error-text'],
      ['components/cometchat-message-composer/cometchat-message-composer.component.css', '.cometchat-message-composer__file-size-error-message'],
    ])('keeps the start-aligned label in %s on the layout\'s start side', (file, selector) => {
      const componentCss = read(file);
      expect(componentCss).toMatch(ruleFor(`${selector}:dir(ltr)`, 'text-align: left;'));
      expect(componentCss).toMatch(ruleFor(`${selector}:dir(rtl)`, 'text-align: right;'));
    });
  });

  describe('CometChatLocalize writes the UI language\'s direction on the body', () => {
    afterEach(() => CometChatLocalize.setCurrentLanguage('en-US'));

    it.each([
      ['en-US', 'ltr'],
      ['ar', 'rtl'],
      ['ar-SA', 'rtl'],
      ['fr', 'ltr'],
    ])('%s → %s', (language, direction) => {
      CometChatLocalize.setCurrentLanguage(language);
      expect(document.body.getAttribute(LANGUAGE_DIRECTION_ATTRIBUTE)).toBe(direction);
    });

    it('through init() too, and never sets the page direction', () => {
      document.documentElement.removeAttribute('dir');
      document.body.removeAttribute('dir');
      CometChatLocalize.init({ language: 'ar' });
      expect(document.body.getAttribute(LANGUAGE_DIRECTION_ATTRIBUTE)).toBe('rtl');
      expect(document.documentElement.hasAttribute('dir')).toBe(false);
      expect(document.body.hasAttribute('dir')).toBe(false);
    });
  });

  describe('own-direction content, aligned from its parent', () => {
    it('no stylesheet in the library uses text-align: match-parent', () => {
      const files = globSync('**/*.css', { cwd: LIB });
      expect(files.length).toBeGreaterThan(50);
      for (const file of files) {
        expect(read(file), file).not.toMatch(/text-align:[^;]*match-parent/);
      }
    });

    it.each([
      // [stylesheet, parent, element]
      ['components/cometchat-file-bubble/cometchat-file-bubble.component.css', '.cometchat-file-bubble__metadata', '.cometchat-file-bubble__filename'],
      ['components/base-elements/cometchat-message-preview/cometchat-message-preview.component.css', '.cometchat-message-preview__subtitle', '.cometchat-message-preview__subtitle-text'],
      ['components/cometchat-conversation-item/cometchat-conversation-item.component.css', '.cometchat-conversation-item__subtitle', '.cometchat-conversation-item__subtitle-text'],
      ['components/cometchat-search/cometchat-search-messages-list/cometchat-search-messages-list.component.css', '.cometchat-search-messages__list-item-subtitle', '.cometchat-search__messages-list-item-subtitle-content'],
      ['components/cometchat-ai-assistant-chat-history/cometchat-ai-assistant-chat-history.component.css', '.cometchat-ai-assistant-chat-history__item', '.cometchat-ai-assistant-chat-history__item-text'],
      ['components/base-elements/cometchat-list-item/cometchat-list-item.component.css', '.cometchat-list-item__body-subtitle', '.cometchat-list-item__body-subtitle-text'],
      ['components/cometchat-attachment-tile/cometchat-attachment-tile.component.css', '.cometchat-attachment-tile__audio-body', '.cometchat-attachment-tile__name'],
      ['components/cometchat-saved-messages/cometchat-saved-messages.component.css', '.cometchat-saved-messages__row-body', '.cometchat-saved-messages__row-title'],
      ['components/cometchat-saved-messages/cometchat-saved-messages.component.css', '.cometchat-saved-messages__row-subtitle', '.cometchat-saved-messages__row-preview'],
    ])('%s: %s picks the side for %s', (file, parent, element) => {
      const css = read(file).replace(/\s+/g, ' ');
      const block = (dir: string): RegExp =>
        new RegExp(`${escape(`${parent}:dir(${dir}) > ${element}`)}[^{]*\\{ text-align: ${dir === 'rtl' ? 'right' : 'left'}; \\}`);
      expect(css).toMatch(block('ltr'));
      expect(css).toMatch(block('rtl'));
    });

    it('the context menu label (no dir of its own, plaintext) aligns from :dir(), keeping its variable', () => {
      const css = read('components/base-elements/cometchat-context-menu/cometchat-context-menu.component.css');
      expect(css).toContain('text-align: var(--cometchat-context-menu-menu-item-title-text-align, left);');
      expect(css).toMatch(
        ruleFor('.cometchat-menu-list__sub-menu-item-title:dir(rtl)', 'text-align: var(--cometchat-context-menu-menu-item-title-text-align, right);')
      );
    });
  });

  describe('code in a sent message (styles/rich-text-styles.css)', () => {
    it('a code block reads left to right even when its first line starts in Arabic; inline code follows its own text', () => {
      // jsdom can't lay out bidi text, so this checks the computed rules on the bubble's markup
      // (the markdown formatter's <pre><code>). In Chrome, plaintext on the block's code put a
      // line starting with "// تعليق" on the right.
      const style = document.createElement('style');
      style.textContent = read('styles/rich-text-styles.css');
      document.head.appendChild(style);
      const host = document.createElement('div');
      host.dir = 'rtl';
      host.innerHTML =
        '<div class="cometchat-text-bubble__text" dir="auto">' +
        '<pre class="cometchat-rich-text__code-block"><code class="cometchat-rich-text__code">// تعليق\nconst x = 1;</code></pre>' +
        '<p>inline <code>// تعليق</code></p></div>';
      document.body.appendChild(host);
      try {
        const block = host.querySelector('pre') as HTMLElement;
        const blockCode = host.querySelector('pre code') as HTMLElement;
        const inlineCode = host.querySelector('p code') as HTMLElement;
        expect(getComputedStyle(block).direction).toBe('ltr');
        expect(getComputedStyle(blockCode).unicodeBidi).not.toBe('plaintext');
        expect(getComputedStyle(inlineCode).unicodeBidi).toBe('plaintext');
      } finally {
        host.remove();
        style.remove();
      }
    });
  });

  describe('composer placeholder', () => {
    const css = read('styles/rich-text-styles.css');

    it("an empty composer takes the layout's direction, so the placeholder sits on its start side", () => {
      expect(css).toMatch(ruleFor('.cometchat-rich-text-editor__content:empty', 'unicode-bidi: isolate;'));
      expect(css).toMatch(ruleFor('.cometchat-rich-text-editor__content:empty::before', 'unicode-bidi: plaintext;'));
    });

    it('typed lines still take their own direction', () => {
      expect(css).toMatch(
        /\.cometchat-rich-text-editor__content,\s*\.cometchat-rich-text-editor__content :is\(div, p, blockquote\)\s*\{\s*unicode-bidi: plaintext;\s*\}/
      );
    });
  });

  it('the pinned header keeps a space between the dot and the date in RTL', () => {
    const css = read('components/cometchat-pinned-messages/cometchat-pinned-messages.component.css');
    expect(css).toMatch(ruleFor('.cometchat-pinned-messages__entry-date:dir(rtl)', 'margin-inline-start: 0.25em;'));
  });
});
