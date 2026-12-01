/**
 * A link preview's title and description are cut at their end with "…" in every browser (RTL QA).
 *
 * They take the linked page's own direction. With `unicode-bidi: plaintext` on the clamped
 * (-webkit-line-clamp) element, Safari dropped the "…" and Firefox put it at the start of the
 * left-to-right text inside a right-to-left bubble ("…-app Chat SDK & API For"). They now carry
 * `dir="auto"` (which isolates them) and no plaintext rule; Chrome already cut them correctly.
 */
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

const read = (ext: string) =>
  fs
    .readFileSync(path.join(__dirname, `cometchat-text-bubble.component.${ext}`), 'utf8')
    .replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');

describe('CometChatTextBubble link preview title and description', () => {
  it.each(['title', 'description'])('the %s takes its own direction with dir="auto"', (part) => {
    expect(read('html')).toContain(`<span class="cometchat-text-bubble__link-preview-${part}" dir="auto">`);
  });

  it('has no unicode-bidi: plaintext on the clamped title or description', () => {
    const css = read('css');
    const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)];
    const offending = rules.filter(
      ([, sel, body]) => /link-preview-(title|description)/.test(sel) && /unicode-bidi:\s*plaintext/.test(body)
    );
    expect(offending.map(([, sel]) => sel.trim())).toEqual([]);
  });
});
