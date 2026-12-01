/**
 * CometChatActionBubble — the text reads in the UI language's direction (RTL QA bug 3).
 *
 * An action message is the kit's own sentence with names in it. In an English UI with a
 * right-to-left layout, "Alice added ليلى عبد الرحمن" read "ليلى عبد الرحمن Alice added" when the
 * text took the layout's direction; an Arabic sentence with Latin names reads right to left even in
 * a left-to-right layout. The bubble itself stays centred.
 */
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { CometChatActionBubbleComponent } from './cometchat-action-bubble.component';
import { CometChatLocalize } from '../../resources/CometChatLocalize/cometchat-localize';
import { setGlobalLayoutDirection } from '../../utils/layout-direction';

function render(text: string, layoutDirection?: 'ltr' | 'rtl'): HTMLElement {
  TestBed.configureTestingModule({ imports: [CometChatActionBubbleComponent] });
  const fixture = TestBed.createComponent(CometChatActionBubbleComponent);
  fixture.componentRef.setInput('messageText', text);
  if (layoutDirection) fixture.componentRef.setInput('layoutDirection', layoutDirection);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const text = (el: HTMLElement) => el.querySelector('.cometchat-action-bubble__text') as HTMLElement;

describe('CometChatActionBubbleComponent — text direction', () => {
  afterEach(() => {
    CometChatLocalize.setCurrentLanguage('en-US');
    setGlobalLayoutDirection('auto');
    TestBed.resetTestingModule();
  });

  it('reads an English sentence with an Arabic name left to right in an RTL layout', () => {
    setGlobalLayoutDirection('rtl');
    const el = render('Alice qartl1 added ليلى عبد الرحمن');
    expect(el.getAttribute('dir')).toBe('rtl');
    expect(text(el).getAttribute('dir')).toBe('ltr');
    expect(text(el).textContent?.trim()).toBe('Alice qartl1 added ليلى عبد الرحمن');
  });

  it('reads an Arabic sentence with Latin names right to left in an Arabic UI, whatever the layout', () => {
    CometChatLocalize.setCurrentLanguage('ar');
    expect(text(render('Alice qartl1 أضاف Bob qartl1', 'ltr')).getAttribute('dir')).toBe('rtl');
  });
});
