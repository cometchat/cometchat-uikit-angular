/**
 * The emoji grid fits its keyboard (RTL QA): 8 columns of 32px with 8px gaps need 312px, but the
 * 300px keyboard leaves 276px inside its 12px padding, so the last column of every row was cut in
 * half at the edge (left in RTL, right in LTR) and the list scrolled sideways with no sign of it.
 * The keyboard now uses the React kit's sizes, 320px wide with a 4px grid gap: 8 × 32 + 7 × 4 =
 * 284px inside 296px. The 8 columns are also what arrow-key navigation steps by (gridColumns).
 */
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

const css = fs.readFileSync(path.join(__dirname, 'cometchat-emoji-keyboard.component.css'), 'utf8').replace(/\s+/g, ' ');

/** The px fallback of `var(--name, <n>px)`, or of a nested `var(--name, var(--other, <n>px))`. */
function fallbackPx(name: string): number {
  const m = css.match(new RegExp(`var\\(${name}, (?:var\\(--[\\w-]+, )?(\\d+)px`));
  expect(m, name).not.toBeNull();
  return Number(m![1]);
}

describe('CometChatEmojiKeyboard grid fits the keyboard width', () => {
  it('fits every column inside the list padding, so no emoji is cut at the edge', () => {
    const columns = Number(css.match(/grid-template-columns: repeat\((\d+), 1fr\)/)![1]);
    const width = fallbackPx('--cometchat-emoji-keyboard-width');
    const padding = fallbackPx('--cometchat-emoji-keyboard-list-padding');
    const item = fallbackPx('--cometchat-emoji-keyboard-emoji-item-width');
    const gap = fallbackPx('--cometchat-emoji-keyboard-emoji-grid-gap');
    expect(columns * item + (columns - 1) * gap).toBeLessThanOrEqual(width - 2 * padding);
  });

  it('navigates by the same number of columns the grid lays out', () => {
    const columns = Number(css.match(/grid-template-columns: repeat\((\d+), 1fr\)/)![1]);
    const ts = fs.readFileSync(path.join(__dirname, 'cometchat-emoji-keyboard.component.ts'), 'utf8');
    expect(Number(ts.match(/gridColumns = (\d+);/)![1])).toBe(columns);
  });
});

/**
 * The composer opens the keyboard in a cometchat-popover, whose content was capped at 300px
 * (--cometchat-popover-content-max-width), so the 320px keyboard was still cut by ~7px at its
 * edge and the popover scrolled sideways by 20px (RTL QA retest). The composer's emoji popovers
 * take the keyboard's width.
 */
describe('CometChatMessageComposer emoji popover fits the keyboard', () => {
  const composer = (ext: string) =>
    fs.readFileSync(path.join(__dirname, `../../cometchat-message-composer/cometchat-message-composer.component.${ext}`), 'utf8').replace(/\s+/g, ' ');

  it('marks both emoji popovers (inline and toolbar layouts)', () => {
    const popovers = composer('html').match(/<cometchat-popover [^>]*\[content\]="emojiKeyboardContent"[^>]*>/g) ?? [];
    expect(popovers.length).toBe(2);
    for (const p of popovers) expect(p).toContain('class="cometchat-message-composer__emoji-popover"');
  });

  it('lets that popover be as wide as the keyboard', () => {
    expect(composer('css')).toMatch(
      /\.cometchat-message-composer__emoji-popover \{[^}]*--cometchat-popover-content-max-width: var\(--cometchat-emoji-keyboard-width, 320px\);/
    );
  });

  /** The value the keyboard's own stylesheet gives `property`, with its fallback. */
  const keyboardValue = (property: string): string => {
    const m = css.match(new RegExp(`\\.cometchat-emoji-keyboard \\{[^}]*${property}: ([^;]+);`));
    expect(m, property).not.toBeNull();
    return m![1];
  };

  it("places the popover by a placeholder of the keyboard's own size until the keyboard loads", () => {
    // A 300px placeholder made the popover grow by 20px wide and 80px tall when the keyboard
    // replaced it, so its end edge jumped and a popover above the composer slid over it.
    const html = composer('html');
    const placeholders = html.match(/<div class="cometchat-message-composer__emoji-placeholder"[^>]*>/g) ?? [];
    expect(placeholders.length).toBe(2);
    for (const p of placeholders) expect(p).not.toContain('style=');
    const rule = composer('css').match(/\.cometchat-message-composer__emoji-placeholder \{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule![1]).toContain(`width: ${keyboardValue('width')};`);
    expect(rule![1]).toContain(`height: ${keyboardValue('height')};`);
  });

  it("gives the popover the keyboard's corners and shadow, which its scrolling box would clip", () => {
    const popoverCss = fs
      .readFileSync(path.join(__dirname, '../cometchat-popover/cometchat-popover.component.css'), 'utf8')
      .replace(/\s+/g, ' ');
    expect(popoverCss).toMatch(
      /\.cometchat-popover__content \{[^}]*box-shadow: var\(--cometchat-popover-content-box-shadow, none\);[^}]*overflow: auto;/
    );
    const popover = composer('css').match(/\.cometchat-message-composer__emoji-popover \{([^}]*)\}/)![1];
    expect(popover).toContain(
      `--cometchat-popover-content-box-shadow: var(--cometchat-emoji-keyboard-box-shadow, ${keyboardValue('box-shadow').replace(/^var\(--cometchat-emoji-keyboard-box-shadow, /, '').replace(/\)$/, '')});`
    );
    expect(popover).toContain(`--cometchat-popover-content-border-radius: ${keyboardValue('border-radius')};`);
  });
});
