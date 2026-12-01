/**
 * ArrowLeft/ArrowRight follow the layout direction where they move between items
 * in a row (RTL NG1.2, ENG-41591): in a right-to-left layout ArrowLeft is "next".
 * Up/down are unaffected.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { getNavigationDirection } from './keyboard-utils';
import { GridNavigationService } from '../services/grid-navigation.service';

function rtlElement(): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('dir', 'rtl');
  el.style.direction = 'rtl';
  document.body.appendChild(el);
  return el;
}

function ltrElement(): HTMLElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}

/** A keydown dispatched on `el`, so the handler sees it as currentTarget. */
function keyOn(el: HTMLElement, key: string, handle: (e: KeyboardEvent) => void): void {
  el.addEventListener('keydown', handle as EventListener, { once: true });
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('getNavigationDirection with a layout element', () => {
  const ev = (key: string): KeyboardEvent => new KeyboardEvent('keydown', { key });

  it('keeps physical directions without one (unchanged default)', () => {
    expect(getNavigationDirection(ev('ArrowLeft'))).toBe('left');
    expect(getNavigationDirection(ev('ArrowRight'))).toBe('right');
  });

  it('keeps physical directions for an LTR element', () => {
    expect(getNavigationDirection(ev('ArrowRight'), ltrElement())).toBe('right');
  });

  it('swaps left and right for an RTL element, leaves up and down', () => {
    const el = rtlElement();
    expect(getNavigationDirection(ev('ArrowLeft'), el)).toBe('right');
    expect(getNavigationDirection(ev('ArrowRight'), el)).toBe('left');
    expect(getNavigationDirection(ev('ArrowDown'), el)).toBe('down');
    expect(getNavigationDirection(ev('ArrowUp'), el)).toBe('up');
  });
});

describe('GridNavigationService in RTL', () => {
  const service = new GridNavigationService();
  const config = { rowCount: 2, columnCount: 4, totalItems: 8, wrap: true };

  function move(el: HTMLElement, key: string, from: number): number {
    let result = -2;
    keyOn(el, key, e => {
      result = service.handleKeyNavigation(e, from, config);
    });
    return result;
  }

  it('ArrowLeft moves to the next column in RTL', () => {
    const el = rtlElement();
    expect(move(el, 'ArrowLeft', 1)).toBe(2);
    expect(move(el, 'ArrowRight', 1)).toBe(0);
  });

  it('is unchanged in LTR', () => {
    const el = ltrElement();
    expect(move(el, 'ArrowRight', 1)).toBe(2);
    expect(move(el, 'ArrowLeft', 1)).toBe(0);
  });

  it('rows are unaffected', () => {
    expect(move(rtlElement(), 'ArrowDown', 1)).toBe(5);
  });

  it('works for an event with no element target', () => {
    const e = new KeyboardEvent('keydown', { key: 'ArrowRight' });
    expect(service.handleKeyNavigation(e, 1, config)).toBe(2);
  });
});

describe('row handlers in RTL', () => {
  it('smart replies: ArrowLeft focuses the next reply', async () => {
    const { TestBed } = await import('@angular/core/testing');
    const { CometChatSmartRepliesComponent } = await import(
      '../components/base-elements/cometchat-smart-replies/cometchat-smart-replies.component'
    );
    await TestBed.configureTestingModule({ imports: [CometChatSmartRepliesComponent] }).compileComponents();
    const component = TestBed.createComponent(CometChatSmartRepliesComponent).componentInstance;
    component.replies.set(['a', 'b', 'c']);
    const focused: number[] = [];
    (component as unknown as { focusReply(i: number): void }).focusReply = (i: number) => {
      focused.push(i);
    };

    const rtl = rtlElement();
    keyOn(rtl, 'ArrowLeft', e => component.onReplyKeydown(e, 'b', 1));
    keyOn(rtl, 'ArrowRight', e => component.onReplyKeydown(e, 'b', 1));
    const ltr = ltrElement();
    keyOn(ltr, 'ArrowRight', e => component.onReplyKeydown(e, 'b', 1));

    expect(focused).toEqual([2, 0, 2]);
  });

  it('emoji keyboard tabs: ArrowLeft focuses the next tab', async () => {
    const { TestBed } = await import('@angular/core/testing');
    const { CometChatEmojiKeyboardComponent } = await import(
      '../components/base-elements/cometchat-emoji-keyboard/cometchat-emoji-keyboard.component'
    );
    await TestBed.configureTestingModule({ imports: [CometChatEmojiKeyboardComponent] }).compileComponents();
    const component = TestBed.createComponent(CometChatEmojiKeyboardComponent).componentInstance;
    const calls: string[] = [];
    component.focusNextTab = () => { calls.push('next'); };
    component.focusPreviousTab = () => { calls.push('prev'); };

    const rtl = rtlElement();
    keyOn(rtl, 'ArrowLeft', e => component.onTabKeydown(e, 'people', 1));
    keyOn(rtl, 'ArrowRight', e => component.onTabKeydown(e, 'people', 1));
    keyOn(ltrElement(), 'ArrowLeft', e => component.onTabKeydown(e, 'people', 1));

    expect(calls).toEqual(['next', 'prev', 'prev']);
  });
});

/**
 * The other row handlers that map left/right through the layout direction. Each case calls the
 * real handler on a bare instance (no template needed) and records where focus would go.
 */
describe('more row handlers in RTL', () => {
  /** A bare instance of a component class, with its fields set by hand. */
  function bare<T>(type: { prototype: T }, fields: Record<string, unknown>): T {
    return Object.assign(Object.create(type.prototype as object) as object, fields) as T;
  }

  it('radio button: ArrowLeft moves to the next radio in RTL', async () => {
    const { CometChatRadioButtonComponent } = await import(
      '../components/base-elements/cometchat-radio-button/cometchat-radio-button.component'
    );
    const moves: string[] = [];
    const radio = bare(CometChatRadioButtonComponent, {
      disabled: false,
      navigateToNextRadio: (_target: HTMLInputElement, direction: string) => moves.push(direction),
    });
    // The radio's own input is the layout element (jsdom doesn't inherit `direction`, so it is set
    // on the input itself).
    for (const [direction, key] of [['rtl', 'ArrowLeft'], ['rtl', 'ArrowRight'], ['ltr', 'ArrowLeft']] as const) {
      const input = document.createElement('input');
      input.style.direction = direction;
      document.body.appendChild(input);
      keyOn(input, key, e => radio.onKeyDown(e));
    }
    expect(moves).toEqual(['right', 'left', 'left']);
  });

  it('conversation starters: ArrowLeft focuses the next starter in RTL', async () => {
    const { signal } = await import('@angular/core');
    const { CometChatConversationStarterComponent } = await import(
      '../components/base-elements/cometchat-conversation-starter/cometchat-conversation-starter.component'
    );
    const focused: number[] = [];
    const starters = bare(CometChatConversationStarterComponent, {
      starters: signal(['a', 'b', 'c']),
      focusStarter: (i: number) => focused.push(i),
    });
    const rtl = rtlElement();
    keyOn(rtl, 'ArrowLeft', e => starters.onStarterKeydown(e, 'b', 1));
    keyOn(rtl, 'ArrowRight', e => starters.onStarterKeydown(e, 'b', 1));
    keyOn(ltrElement(), 'ArrowLeft', e => starters.onStarterKeydown(e, 'b', 1));
    expect(focused).toEqual([2, 0, 0]);
  });

  it('fullscreen viewer gallery: ArrowLeft shows the next item in RTL', async () => {
    const { CometChatFullScreenViewerComponent } = await import(
      '../components/base-elements/cometchat-fullscreen-viewer/cometchat-fullscreen-viewer.component'
    );
    const moves: string[] = [];
    const viewerIn = (container: HTMLElement) =>
      bare(CometChatFullScreenViewerComponent, {
        isOpen: true,
        mediaType: 'image',
        attachments: [{ type: 'image' }, { type: 'image' }, { type: 'image' }],
        currentIndex: 1,
        viewerContainer: { nativeElement: container },
        navigateNext: () => moves.push('next'),
        navigatePrev: () => moves.push('prev'),
      });
    const key = (key: string) => new KeyboardEvent('keydown', { key, cancelable: true });
    const rtl = viewerIn(rtlElement());
    rtl.handleDocumentKeydown(key('ArrowLeft'));
    rtl.handleDocumentKeydown(key('ArrowRight'));
    viewerIn(ltrElement()).handleDocumentKeydown(key('ArrowLeft'));
    expect(moves).toEqual(['next', 'prev', 'prev']);
  });

  it('stickers keyboard tabs: ArrowLeft focuses the next tab in RTL', async () => {
    const { CometChatStickersKeyboardComponent } = await import(
      '../components/cometchat-stickers-keyboard/cometchat-stickers-keyboard.component'
    );
    const focused: number[] = [];
    const keyboard = bare(CometChatStickersKeyboardComponent, {
      categoryNames: () => ['a', 'b', 'c'],
      focusTab: (i: number) => focused.push(i),
    });
    const rtl = rtlElement();
    keyOn(rtl, 'ArrowLeft', e => keyboard.onTabKeydown(e, 'b', 1));
    keyOn(rtl, 'ArrowRight', e => keyboard.onTabKeydown(e, 'b', 1));
    keyOn(ltrElement(), 'ArrowLeft', e => keyboard.onTabKeydown(e, 'b', 1));
    expect(focused).toEqual([2, 0, 0]);
  });

  it("context menu with no submenu element yet: the arrows follow the menu's own direction", async () => {
    const { CometChatContextMenuComponent } = await import(
      '../components/base-elements/cometchat-context-menu/cometchat-context-menu.component'
    );
    const closed: string[] = [];
    const menu = bare(CometChatContextMenuComponent, {
      showSubMenu: true,
      subMenuRef: undefined,
      groupFlyoutItems: () => [],
      focusedMenuItemIndex: () => -1,
      closeGroup: () => closed.push('closeGroup'),
    });
    // The key lands on an element inside the menu that has its own left-to-right direction (a
    // name, an input). The menu's direction, the element the handler is on, decides.
    const menuHost = rtlElement();
    const inner = document.createElement('span');
    inner.style.direction = 'ltr';
    menuHost.appendChild(inner);
    menuHost.addEventListener('keydown', e => menu.handleKeydown(e as KeyboardEvent), { once: true });
    inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    // ArrowRight in RTL is "back", which closes an open group.
    expect(closed).toEqual(['closeGroup']);
  });
});
