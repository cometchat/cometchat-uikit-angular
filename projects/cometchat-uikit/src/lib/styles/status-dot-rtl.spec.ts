/**
 * The online-status dot sits a quarter outside its avatar's end corner: `translate(25%, 25%)` in a
 * left-to-right layout. In a right-to-left layout the end edge is the left one, so every stylesheet
 * that nudges a dot that way also mirrors it under `:dir(rtl)` with `translate(-25%, 25%)`, as the
 * React kit does. Without the mirror the dot sticks out over the avatar's middle in RTL.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const LIB = join(__dirname, '..');

function stylesheets(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : stylesheets(path);
    return name.endsWith('.css') ? [path] : [];
  });
}

/** Each innermost rule's selectors and body (rules inside `@media` included). */
function rules(css: string): { selectors: string[]; body: string }[] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector = '', body = '']) => ({
    selectors: selector.split(',').map((s) => s.trim()),
    body,
  }));
}

const NUDGE = /translate\(\s*25%\s*,\s*25%\s*\)/;
const MIRROR = /translate\(\s*-25%\s*,\s*25%\s*\)/;

const nudging = stylesheets(LIB).filter((path) => NUDGE.test(readFileSync(path, 'utf8')));

describe('status dots in RTL', () => {
  it('are nudged in the stylesheets this check expects', () => {
    expect(nudging.map((path) => relative(LIB, path)).sort()).toEqual([
      'components/cometchat-conversation-item/cometchat-conversation-item.component.css',
      'components/cometchat-group-member-item/cometchat-group-member-item.component.css',
      'components/cometchat-message-header/cometchat-message-header.component.css',
      'components/cometchat-user-item/cometchat-user-item.component.css',
    ]);
  });

  it.each(nudging.map((path) => [relative(LIB, path), path]))('%s mirrors every dot it nudges', (_name, path) => {
    const all = rules(readFileSync(path, 'utf8'));
    const nudged = all.filter((rule) => NUDGE.test(rule.body)).flatMap((rule) => rule.selectors);
    expect(nudged.length).toBeGreaterThan(0);
    for (const selector of nudged) {
      const mirror = all.find((rule) => rule.selectors.includes(`${selector}:dir(rtl)`));
      expect(mirror?.body, `${selector}:dir(rtl)`).toMatch(MIRROR);
    }
  });
});
