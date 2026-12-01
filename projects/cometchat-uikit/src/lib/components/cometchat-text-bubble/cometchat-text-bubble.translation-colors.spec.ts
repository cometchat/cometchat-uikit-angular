/**
 * A translated incoming message is readable (RTL QA). The translation's label and text were white
 * by default, which suits the outgoing (primary-colour) bubble only: on the incoming light grey
 * bubble they were almost invisible. Incoming bubbles now use the incoming text colours; the
 * --cometchat-text-bubble-translation-*-color overrides still win.
 */
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

const css = fs
  .readFileSync(path.join(__dirname, 'cometchat-text-bubble.component.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ');

describe('CometChatTextBubble translation colours', () => {
  it('keeps white on the outgoing bubble by default', () => {
    expect(css).toContain('color: var(--cometchat-text-bubble-translation-text-color, var(--cometchat-static-white));');
  });

  it('uses the incoming text colours on an incoming bubble', () => {
    expect(css).toContain(
      '.cometchat-text-bubble-incoming .cometchat-text-bubble__translation-label { color: var(--cometchat-text-bubble-translation-label-color, var(--cometchat-text-color-secondary)); }'
    );
    expect(css).toContain(
      '.cometchat-text-bubble-incoming .cometchat-text-bubble__translation-text { color: var(--cometchat-text-bubble-translation-text-color, var(--cometchat-neutral-color-900)); }'
    );
  });
});
