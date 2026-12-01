/**
 * CometChatFlagMessageDialog — the remark label and counter read in the UI language's order
 * (RTL QA bug 6): in an English UI with a right-to-left layout, "Reason (Optional)" read
 * "(Optional) Reason" and "499 / 500" read "500 / 499". They carry the UI language's dir and stay
 * on the layout's start (label) and end (counter) sides.
 */
import { TestBed } from '@angular/core/testing';
import * as fs from 'fs';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { CometChatFlagMessageDialogComponent } from './cometchat-flag-message-dialog.component';
import { CometChatLocalize } from '../../../resources/CometChatLocalize/cometchat-localize';

function render(): HTMLElement {
  TestBed.configureTestingModule({ imports: [CometChatFlagMessageDialogComponent] });
  const fixture = TestBed.createComponent(CometChatFlagMessageDialogComponent);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const q = (el: HTMLElement, sel: string) => el.querySelector(sel) as HTMLElement;

describe('CometChatFlagMessageDialogComponent — remark label and counter direction', () => {
  afterEach(() => {
    CometChatLocalize.setCurrentLanguage('en-US');
    TestBed.resetTestingModule();
  });

  it('reads the label and the counter left to right in English, label before "(Optional)"', () => {
    const el = render();
    const header = q(el, '.cometchat-flag-message-dialog__remark-header');
    expect(header.getAttribute('dir')).toBe('ltr');
    expect(header.textContent?.replace(/\s+/g, ' ').trim()).toBe('Reason (Optional)');
    expect(q(el, '.cometchat-flag-message-dialog__remark-counter').getAttribute('dir')).toBe('ltr');
  });

  it('reads them right to left in Arabic', () => {
    CometChatLocalize.setCurrentLanguage('ar');
    const el = render();
    expect(q(el, '.cometchat-flag-message-dialog__remark-header').getAttribute('dir')).toBe('rtl');
    expect(q(el, '.cometchat-flag-message-dialog__remark-counter').getAttribute('dir')).toBe('rtl');
  });

  it("keeps them on the layout's sides: the label at its start, the counter at its end", () => {
    const css = fs
      .readFileSync(path.join(__dirname, 'cometchat-flag-message-dialog.component.css'), 'utf8')
      .replace(/\s+/g, ' ');
    const remark = '.cometchat-flag-message-dialog__remark';
    expect(css).toContain(
      `${remark}:dir(ltr) > ${remark}-header:dir(rtl), ${remark}:dir(rtl) > ${remark}-header:dir(ltr) { justify-content: flex-end; }`
    );
    expect(css).toContain(`${remark}:dir(ltr) > ${remark}-counter { text-align: right; }`);
    expect(css).toContain(`${remark}:dir(rtl) > ${remark}-counter { text-align: left; }`);
  });
});
