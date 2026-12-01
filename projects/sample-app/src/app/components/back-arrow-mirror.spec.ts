/**
 * The sample app's back arrows point towards the inline start: mirrored (→) in the Arabic app (RTL
 * QA). New Chat, Add Members, Banned Members and Call Log Details mirrored `.cometchat--icon`, a
 * class none of their icons has, so the arrow kept pointing left. Each rule now targets the
 * component's own back icon.
 */
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

describe('sample-app back arrows mirror in a right-to-left page', () => {
  it.each(['new-chat', 'add-members', 'banned-members', 'call-log-details'])('%s', (name) => {
    const dir = path.join(__dirname, `cometchat-${name}`);
    const css = fs.readFileSync(path.join(dir, `cometchat-${name}.component.css`), 'utf8').replace(/\s+/g, ' ');
    const html = fs.readFileSync(path.join(dir, `cometchat-${name}.component.html`), 'utf8');
    const icon = `cometchat-${name}__back-icon`;
    expect(html).toContain(`class="${icon}"`);
    expect(css).toContain(`.${icon}:dir(rtl) { transform: scaleX(-1); }`);
  });
});
