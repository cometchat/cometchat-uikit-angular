/**
 * CometChatFileBubble at phone width (RTL QA): a file with a long name made the bubble as wide as
 * the whole name (540px on a 390px screen), so it ran off the screen. At ≤768px the container's
 * 240px cap was lifted to `max-width: 100%`, and inside a bubble that sizes to its content
 * (`min-width: fit-content`) 100% caps nothing. The container keeps its 240px cap at every width,
 * as the React kit's does, so a long name is cut with "…". The batch width that file messages get
 * (400px) also drops to 240px when the message list itself is narrower than 560px.
 */
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

const read = (file: string) =>
  fs
    .readFileSync(path.join(__dirname, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');
const css = read('cometchat-file-bubble.component.css');

/** The rules inside `@media (max-width: <px>px) { … }`, braces balanced. */
function mediaBlock(px: number): string {
  const start = css.indexOf(`@media (max-width: ${px}px) {`);
  expect(start).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) return css.slice(start, i + 1);
  }
  return css.slice(start);
}

describe('CometChatFileBubble at phone width', () => {
  it('keeps the 240px container cap (min == max) by default', () => {
    expect(css).toContain('max-width: var(--cometchat-file-bubble-container-max-width, 240px);');
    expect(css).toContain('min-width: var(--cometchat-file-bubble-min-width, 240px);');
  });

  it('does not lift the cap on tablet and phone widths', () => {
    expect(mediaBlock(768)).not.toMatch(/\.cometchat-file-bubble__container \{[^}]*max-width/);
  });

  it('narrows the batch width to 240px in a message list under 560px wide', () => {
    expect(read('../cometchat-message-list/cometchat-message-list.component.css')).toMatch(
      /\.cometchat-message-list__container \{[^}]*container: cometchat-message-list \/ inline-size;/
    );
    // 240px, or the app's own --cometchat-multi-attachment-width when that is smaller.
    expect(read('../cometchat-files-bubble/cometchat-files-bubble.component.ts')).toMatch(
      /@container cometchat-message-list \(max-width: 559px\) \{\s*:host \{\s*--cometchat-batch-width: min\(\s*var\(--cometchat-multi-attachment-width, 400px\),\s*var\(--cometchat-file-bubble-min-width, 240px\)\s*\);\s*\}\s*\}/
    );
  });
});
