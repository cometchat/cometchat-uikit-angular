/**
 * The PR #673 review fixes (Prajwal and Raj, 2026-11-30), one test each.
 */
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  CometChatBaseLayoutDirectionDirective,
  CometChatLayoutDirectionDirective,
} from './layout-direction.directive';
import {
  firstStrongDirection,
  LANGUAGE_DIRECTION_ATTRIBUTE,
  setGlobalLayoutDirection,
  writeLanguageDirection,
} from './layout-direction';
import { getNavigationDirection } from './keyboard-utils';
import { BadgeCountPipe } from '../components/cometchat-notification-feed/cometchat-notification-feed.pipes';
import { CometChatReactionListComponent } from '../components/cometchat-reaction-list/cometchat-reaction-list.component';
import { isolateEmailsInHtml } from './bidi-text';
import { CometChatLocalize } from '../resources/CometChatLocalize/cometchat-localize';
import { calculateContextMenuPosition } from '../components/base-elements/cometchat-context-menu/cometchat-context-menu.utils';
import { calculateParentPosition } from '../components/base-elements/cometchat-popover/cometchat-popover.utils';
import { CometChatEmojiKeyboardComponent } from '../components/base-elements/cometchat-emoji-keyboard/cometchat-emoji-keyboard.component';
import { RichTextEditor } from '../services/rich-text-editor.class';
import { CometChatAttachmentTileComponent } from '../components/cometchat-attachment-tile/cometchat-attachment-tile.component';
import { Placement } from '../Enums/Enums';
import { growthOnFourTimesTheInput } from '../testing/test-helpers';

@Component({
  selector: 'cometchat-review-kit',
  standalone: true,
  hostDirectives: [{ directive: CometChatLayoutDirectionDirective, inputs: ['layoutDirection'] }],
  template: '<ng-content />',
})
class KitComponent {}

@Component({
  selector: 'cometchat-review-base',
  standalone: true,
  hostDirectives: [CometChatBaseLayoutDirectionDirective],
  template: '',
})
class BaseComponent {}

function render(template: string): HTMLElement {
  @Component({ standalone: true, imports: [KitComponent, BaseComponent], template })
  class Host {}
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe("an app's own dir on a kit element (Prajwal: the attribute was stripped)", () => {
  afterEach(() => {
    setGlobalLayoutDirection('auto');
    TestBed.resetTestingModule();
  });

  it("keeps it with the default 'auto', on a kit component and on a base component inside it", () => {
    const root = render(
      '<cometchat-review-kit dir="rtl"><cometchat-review-base dir="ltr" /></cometchat-review-kit>'
    );
    expect(root.querySelector('cometchat-review-kit')?.getAttribute('dir')).toBe('rtl');
    expect(root.querySelector('cometchat-review-base')?.getAttribute('dir')).toBe('ltr');
  });

  it('passes it on to a kit component inside, which has no setting of its own', () => {
    const root = render(
      '<cometchat-review-kit dir="rtl"><cometchat-review-kit class="inner" /></cometchat-review-kit>'
    );
    expect(root.querySelector('.inner')?.getAttribute('dir')).toBe('rtl');
  });

  it('still gives way to the kit setting, as the DD says for a wrapper', () => {
    setGlobalLayoutDirection('ltr');
    const root = render('<cometchat-review-kit dir="rtl" />');
    expect(root.querySelector('cometchat-review-kit')?.getAttribute('dir')).toBe('ltr');
  });
});

/** Renders `template` with a `dir` signal the template can bind. */
function renderBound(template: string, initial: string | null) {
  @Component({ standalone: true, imports: [KitComponent, BaseComponent], template })
  class Host {
    dir = signal<string | null>(initial);
  }
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return {
    dirOf: (sel: string) => root.querySelector(sel)?.getAttribute('dir') ?? null,
    set(value: string | null) {
      fixture.componentInstance.dir.set(value);
      fixture.detectChanges();
    },
  };
}

describe("an app's bound dir on a kit element (Prajwal: only a static dir was kept)", () => {
  afterEach(() => {
    setGlobalLayoutDirection('auto');
    TestBed.resetTestingModule();
  });

  it.each([
    ['[attr.dir]', '<cometchat-review-kit [attr.dir]="dir()" />'],
    ['[dir]', '<cometchat-review-kit [dir]="dir()" />'],
  ])('keeps %s on a kit component through every change', (_, template) => {
    const view = renderBound(template, 'rtl');
    expect(view.dirOf('cometchat-review-kit')).toBe('rtl');
    view.set('ltr');
    expect(view.dirOf('cometchat-review-kit')).toBe('ltr');
    view.set('rtl');
    expect(view.dirOf('cometchat-review-kit')).toBe('rtl');
  });

  it('removes it when the app unbinds it, and keeps a value bound later', () => {
    const view = renderBound('<cometchat-review-kit [attr.dir]="dir()" />', null);
    expect(view.dirOf('cometchat-review-kit')).toBeNull();
    view.set('rtl');
    expect(view.dirOf('cometchat-review-kit')).toBe('rtl');
    view.set(null);
    expect(view.dirOf('cometchat-review-kit')).toBeNull();
  });

  it('keeps it on a base component', () => {
    const view = renderBound('<cometchat-review-base [attr.dir]="dir()" />', 'rtl');
    expect(view.dirOf('cometchat-review-base')).toBe('rtl');
    view.set('ltr');
    expect(view.dirOf('cometchat-review-base')).toBe('ltr');
  });

  it('passes it on to a kit component inside, and follows its changes', () => {
    const view = renderBound(
      '<cometchat-review-kit [attr.dir]="dir()"><cometchat-review-kit class="inner" /></cometchat-review-kit>',
      'rtl'
    );
    expect(view.dirOf('.inner')).toBe('rtl');
    view.set('ltr');
    expect(view.dirOf('.inner')).toBe('ltr');
  });

  it("gives way to an explicit kit setting, also after the app changes its value, as React's root does", () => {
    setGlobalLayoutDirection('ltr');
    const view = renderBound('<cometchat-review-kit [attr.dir]="dir()" />', 'rtl');
    expect(view.dirOf('cometchat-review-kit')).toBe('ltr');
    view.set('auto');
    expect(view.dirOf('cometchat-review-kit')).toBe('ltr');
  });

  it("comes back when the component's own input is cleared", () => {
    @Component({
      standalone: true,
      imports: [KitComponent],
      template: '<cometchat-review-kit [attr.dir]="dir()" [layoutDirection]="own()" />',
    })
    class Host {
      dir = signal<string | null>('rtl');
      own = signal<'ltr' | 'rtl' | undefined>('ltr');
    }
    TestBed.configureTestingModule({ imports: [Host] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const kit = (fixture.nativeElement as HTMLElement).querySelector('cometchat-review-kit');
    expect(kit?.getAttribute('dir')).toBe('ltr');
    fixture.componentInstance.own.set(undefined);
    fixture.detectChanges();
    expect(kit?.getAttribute('dir')).toBe('rtl');
  });
});

describe("the labels' direction (Prajwal: English labels went right to left)", () => {
  afterEach(() => CometChatLocalize.init({ language: 'en-US', disableAutoDetection: true }));

  it('follows the language the strings are in, not the browser tag', () => {
    CometChatLocalize.init({ language: 'he-IL', disableAutoDetection: true });
    expect(document.body.getAttribute(LANGUAGE_DIRECTION_ATTRIBUTE)).toBe('ltr');
    CometChatLocalize.init({ language: 'ar', disableAutoDetection: true });
    expect(document.body.getAttribute(LANGUAGE_DIRECTION_ATTRIBUTE)).toBe('rtl');
  });
});

describe('email isolation (Prajwal: quadratic regex)', () => {
  it('stays linear on a long run of letters before an "@"', () => {
    // Linear work grows about 4x on 4x the input; the old expression grew about 16x.
    expect(growthOnFourTimesTheInput(n => 'a'.repeat(n) + '@', isolateEmailsInHtml, 10_000) ?? 0).toBeLessThan(10);
  });

  it('still isolates an address', () => {
    expect(isolateEmailsInHtml('mail qa.test@example.com now')).toContain('qa.test@example.com</bdi>');
  });
});

describe("a text's direction (Raj: Arabic digits and comma counted as letters)", () => {
  it('skips Arabic-Indic digits and the Arabic comma, which are weak', () => {
    expect(firstStrongDirection('١٢ Hello')).toBe('ltr');
    expect(firstStrongDirection('، Hello')).toBe('ltr');
    expect(firstStrongDirection('١٢٣')).toBeUndefined();
  });

  it('still reads Arabic letters and the right-to-left mark as right to left', () => {
    expect(firstStrongDirection('١٢ مرحبا Hello')).toBe('rtl');
    expect(firstStrongDirection('‏ Hello')).toBe('rtl');
  });
});

describe('a right-to-left menu above or below its trigger (Raj: only the left edge was kept)', () => {
  it('stays off the right edge too', () => {
    const trigger = { top: 100, bottom: 124, left: window.innerWidth - 28, right: window.innerWidth - 4, width: 24, height: 24 } as DOMRect;
    const style = calculateContextMenuPosition(
      trigger, { width: 200, height: 100 }, null, Placement.bottom, 'viewport', false, false, true
    );
    expect(parseFloat(style['left'] ?? '0') + 200).toBeLessThanOrEqual(window.innerWidth);
  });
});

describe("the popover's align input (Raj: ignored on the parent-container paths)", () => {
  const trigger = { top: 300, bottom: 324, left: 400, right: 440, width: 40, height: 24 } as DOMRect;
  const parent = { top: 0, bottom: 800, left: 0, right: 1000, width: 1000, height: 800 } as DOMRect;
  const left = (align: 'center' | 'start', rtl: boolean) =>
    parseFloat(
      calculateParentPosition(trigger, 100, 200, parent, Placement.top, false, null, false, false, false, align, rtl)['left'] ?? '0'
    );

  it('centres by default, as before', () => {
    expect(left('center', false)).toBe(320);
  });

  it("lines up with the trigger's start edge: its left in LTR, its right in RTL", () => {
    expect(left('start', false)).toBe(400);
    expect(left('start', true)).toBe(240);
  });
});

describe("the editor's lists (Raj: getHTML stripped every list's dir)", () => {
  it('keeps a dir that an app (a custom formatter, or its own DOM code) gave a list', () => {
    const editor = new RichTextEditor({ placeholder: '', editable: true });
    document.body.appendChild(editor.getElement());
    try {
      // setHTML() sanitizes dir away, so the app's list arrives through the DOM.
      editor.getContentEditable().innerHTML = '<ul dir="rtl"><li>one</li></ul>';
      editor.getContentEditable().dispatchEvent(new Event('input'));
      expect(editor.getHTML()).toContain('<ul dir="rtl">');
    } finally {
      editor.destroy();
      editor.getElement().remove();
    }
  });
});

describe("the emoji keyboard's category tabs (Prajwal: wheel scrolling broken in RTL)", () => {
  function wheel(direction: 'ltr' | 'rtl'): number {
    const container = document.createElement('div');
    container.style.direction = direction;
    document.body.appendChild(container);
    const scrollTo = vi.fn();
    container.scrollTo = scrollTo as unknown as typeof container.scrollTo;
    const keyboard = Object.create(CometChatEmojiKeyboardComponent.prototype) as CometChatEmojiKeyboardComponent;
    keyboard.scrollRef = { nativeElement: container };
    keyboard.onWheel({ deltaY: 40, deltaMode: 0 } as WheelEvent);
    container.remove();
    return (scrollTo.mock.calls[0]?.[0] as ScrollToOptions).left ?? 0;
  }

  it('scrolls towards the last tab: rightwards in LTR, leftwards in RTL', () => {
    expect(wheel('ltr')).toBe(20);
    expect(wheel('rtl')).toBe(-20);
  });
});

describe("a rejected attachment's tooltip in a narrow composer (Raj: RTL branch untested)", () => {
  /** A bubble wider than the composer: it pins to the composer's start edge. */
  function tooltipLeft(direction: 'ltr' | 'rtl'): number {
    const composer = document.createElement('div');
    composer.className = 'cometchat-message-composer';
    composer.style.direction = direction;
    composer.getBoundingClientRect = () => ({ left: 100, right: 300, top: 0, bottom: 60 }) as DOMRect;
    const tile = document.createElement('div');
    tile.getBoundingClientRect = () => ({ left: 180, right: 220, width: 40, top: 10, bottom: 50, height: 40 }) as DOMRect;
    // jsdom doesn't inherit `direction`; a browser gives the tile its composer's.
    tile.style.direction = direction;
    composer.appendChild(tile);
    document.body.appendChild(composer);
    const state = Object.create(CometChatAttachmentTileComponent.prototype) as Record<string, unknown>;
    Object.assign(state, {
      tooltipVisible: true,
      tooltipAnchor: tile,
      tooltipRef: { nativeElement: { offsetWidth: 300 } },
      cdr: { detectChanges: () => undefined },
    });
    (state['positionTooltip'] as () => void).call(state);
    composer.remove();
    return state['tooltipLeft'] as number;
  }

  it('pins to the left edge in LTR and to the right edge in RTL', () => {
    const gap = 8; // TOOLTIP_EDGE_GAP
    expect(tooltipLeft('ltr')).toBe(100 + gap);
    expect(tooltipLeft('rtl')).toBe(300 - gap - 300);
  });
});

describe("mentions in a text's direction (Raj F21: cubic mention regex)", () => {
  it('skips mentions, including several, and nothing else', () => {
    expect(
      firstStrongDirection(
        '<span class="cometchat-mentions">@John</span> <SPAN class="x cometchat-mentions">@Dan</SPAN> שלום'
      )
    ).toBe('rtl');
    expect(firstStrongDirection('<span class="other">hi</span> שלום')).toBe('ltr');
    expect(firstStrongDirection('<span class="cometchat-mentions">@John</span>')).toBeUndefined();
  });

  it('stays linear on hostile mention markup', () => {
    const inputs: ((n: number) => string)[] = [
      n => '<span class="cometchat-mention'.repeat(n),
      n => '<span class="cometchat-mention">'.repeat(n),
      n => `${'<span class="cometchat-mention">@a</span>'.repeat(n)}<span`,
      n => `<span class="${'cometchat-mention '.repeat(2 * n)}`,
    ];
    // Linear work grows about 4x on 4x the input; the old expression grew about 64x.
    for (const makeInput of inputs) {
      expect(growthOnFourTimesTheInput(makeInput, firstStrongDirection, 500) ?? 0).toBeLessThan(10);
    }
  });
});

describe("the notification feed badge after a language switch (Raj F28: pure pipe)", () => {
  afterEach(() => CometChatLocalize.setCurrentLanguage('en-US'));

  it('shows the new language\'s digits for an unchanged count', () => {
    const pipe = new BadgeCountPipe();
    CometChatLocalize.setCurrentLanguage('ar');
    expect(pipe.transform(120)).toBe('٩٩+');
    CometChatLocalize.setCurrentLanguage('en-US');
    expect(pipe.transform(120)).toBe('99+');
  });
});

describe('the language direction before the body exists (Raj F33: silently skipped)', () => {
  it('is written once the document is parsed, with the latest direction', () => {
    const body = document.body;
    const getter = vi.spyOn(document, 'body', 'get').mockReturnValue(null as unknown as HTMLElement);
    writeLanguageDirection('ltr');
    writeLanguageDirection('rtl');
    getter.mockRestore();
    body.removeAttribute(LANGUAGE_DIRECTION_ATTRIBUTE);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(body.getAttribute(LANGUAGE_DIRECTION_ATTRIBUTE)).toBe('rtl');
    body.removeAttribute(LANGUAGE_DIRECTION_ATTRIBUTE);
  });
});

describe('arrow keys with no layout element given (Raj F18: kept physical keys)', () => {
  function keyFrom(direction: 'ltr' | 'rtl', key: string): string | null {
    const el = document.createElement('div');
    el.style.direction = direction;
    document.body.appendChild(el);
    let result: string | null = null;
    el.addEventListener('keydown', event => (result = getNavigationDirection(event)));
    el.dispatchEvent(new KeyboardEvent('keydown', { key }));
    el.remove();
    return result;
  }

  it("follow the event target's direction", () => {
    expect(keyFrom('ltr', 'ArrowRight')).toBe('right');
    expect(keyFrom('rtl', 'ArrowRight')).toBe('left');
    expect(keyFrom('rtl', 'ArrowDown')).toBe('down');
  });
});

describe('arrow keys on the reaction and emoji tabs (Raj F39: wiring untested)', () => {
  function tabKey(direction: 'ltr' | 'rtl', key: string, handle: (event: KeyboardEvent) => void): void {
    const tab = document.createElement('button');
    tab.style.direction = direction;
    document.body.appendChild(tab);
    tab.addEventListener('keydown', handle);
    tab.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
    tab.remove();
  }

  it('the reaction list moves to the next tab with ArrowLeft in RTL', () => {
    const list = Object.create(CometChatReactionListComponent.prototype) as CometChatReactionListComponent;
    const priv = list as unknown as Record<string, unknown>;
    priv['emojiTabs'] = () => [{}, {}];
    const next = vi.fn();
    const previous = vi.fn();
    priv['focusNextTab'] = next;
    priv['focusPreviousTab'] = previous;
    tabKey('rtl', 'ArrowLeft', event => list.onTabKeyDown(event, null, 0));
    tabKey('ltr', 'ArrowLeft', event => list.onTabKeyDown(event, null, 0));
    expect(next).toHaveBeenCalledTimes(1);
    expect(previous).toHaveBeenCalledTimes(1);
  });

  it("the emoji keyboard's category tabs do the same", () => {
    const keyboard = Object.create(CometChatEmojiKeyboardComponent.prototype) as CometChatEmojiKeyboardComponent;
    const next = vi.spyOn(keyboard, 'focusNextTab').mockImplementation(() => undefined);
    const previous = vi.spyOn(keyboard, 'focusPreviousTab').mockImplementation(() => undefined);
    tabKey('rtl', 'ArrowLeft', event => keyboard.onTabKeydown(event, 'smileys', 0));
    tabKey('ltr', 'ArrowLeft', event => keyboard.onTabKeydown(event, 'smileys', 0));
    expect(next).toHaveBeenCalledTimes(1);
    expect(previous).toHaveBeenCalledTimes(1);
  });
});

describe('call log icons (Raj F39: the missed/incoming swap untested)', () => {
  const css = fs.readFileSync(
    path.resolve(__dirname, '../components/cometchat-call-logs/cometchat-call-logs.component.css'),
    'utf8'
  );
  const iconOf = (modifier: string): string | undefined =>
    new RegExp(`\\.cometchat-call-logs__list-item-subtitle-icon-${modifier}\\s*\\{[^}]*?\\smask: url\\('([^']+)'\\)`).exec(css)?.[1];

  it('shows the missed-call icon for a missed call and the received icon for an incoming one', () => {
    expect(iconOf('missed-call')).toBe('../../assets/missedCallIcon.svg');
    expect(iconOf('incoming-call')).toBe('../../assets/call_received.svg');
  });
});
