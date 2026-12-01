/**
 * Right-to-left placement of the context menu (RTL NG1.2).
 *
 * The dropdown, the bubble's host-anchored menu and the Organise flyout read the
 * direction from the element (its computed `direction`) and mirror; LTR is
 * unchanged (covered by the other specs in this folder).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Placement } from '../../../Enums/Enums';
import { CometChatActionsIcon } from '../../../modals';
import { CometChatContextMenuComponent } from './cometchat-context-menu.component';
import {
  calculateContextMenuPosition,
  resolveContextMenuPlacement,
} from './cometchat-context-menu.utils';

function rect(left: number, right: number, top = 100, bottom = 120): DOMRect {
  return {
    left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function pinRect(el: Element, r: DOMRect): void {
  (el as HTMLElement).getBoundingClientRect = () => r;
}

/** Makes `el` lay out right-to-left. jsdom has no UA stylesheet, so set both. */
function makeRtl(el: HTMLElement): void {
  el.setAttribute('dir', 'rtl');
  el.style.direction = 'rtl';
}

const px = (v: string | undefined): number => parseFloat(v ?? 'NaN');

let originalWidth: number;
let originalHeight: number;

function setWindowSize(width: number, height = 768): void {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: height, configurable: true });
}

beforeEach(() => {
  originalWidth = window.innerWidth;
  originalHeight = window.innerHeight;
});

afterEach(() => {
  setWindowSize(originalWidth, originalHeight);
  document.body.innerHTML = '';
});

describe('resolveContextMenuPlacement', () => {
  it('keeps every placement in LTR', () => {
    for (const p of [Placement.left, Placement.right, Placement.top, Placement.bottom]) {
      expect(resolveContextMenuPlacement(p, false)).toBe(p);
    }
  });

  it('swaps left and right in RTL, keeps top and bottom', () => {
    expect(resolveContextMenuPlacement(Placement.left, true)).toBe(Placement.right);
    expect(resolveContextMenuPlacement(Placement.right, true)).toBe(Placement.left);
    expect(resolveContextMenuPlacement(Placement.top, true)).toBe(Placement.top);
    expect(resolveContextMenuPlacement(Placement.bottom, true)).toBe(Placement.bottom);
  });
});

describe('calculateContextMenuPosition in RTL: above/below aligns with the trigger start (right) edge', () => {
  const dims = { width: 200, height: 100 };

  it('viewport strategy: mirrors the LTR rule', () => {
    setWindowSize(1000);
    const trigger = rect(500, 540);
    const ltr = calculateContextMenuPosition(trigger, dims, null, Placement.bottom, 'viewport', false, false);
    const rtl = calculateContextMenuPosition(trigger, dims, null, Placement.bottom, 'viewport', false, false, true);
    // LTR: left edge 10px before the trigger's left. RTL: right edge 10px past its right.
    expect(px(ltr['left'])).toBe(490);
    expect(px(rtl['left']) + dims.width).toBe(550);
    expect(rtl['top']).toBe(ltr['top']);
  });

  it('viewport strategy: stays on screen near the left edge', () => {
    setWindowSize(1000);
    const rtl = calculateContextMenuPosition(rect(20, 60), dims, null, Placement.bottom, 'viewport', false, false, true);
    expect(px(rtl['left'])).toBe(10);
  });

  it('parent strategy: right-aligned and kept inside the parent left edge', () => {
    const parent = rect(100, 900, 0, 800);
    const aligned = calculateContextMenuPosition(rect(500, 540), dims, parent, Placement.top, 'parent', false, false, true);
    expect(px(aligned['left']) + dims.width).toBe(540);
    const clamped = calculateContextMenuPosition(rect(120, 160), dims, parent, Placement.top, 'parent', false, false, true);
    expect(px(clamped['left'])).toBe(110);
  });

  it('static placement: right-aligned with the trigger', () => {
    setWindowSize(1000);
    const pos = calculateContextMenuPosition(rect(500, 540), dims, null, Placement.bottom, 'viewport', true, false, true);
    expect(px(pos['left']) + dims.width).toBe(540);
  });
});

describe('CometChatContextMenuComponent in RTL', () => {
  let fixture: ComponentFixture<CometChatContextMenuComponent>;
  let component: CometChatContextMenuComponent;
  const priv = (c: CometChatContextMenuComponent): any => c;

  function build(inputs: Partial<CometChatContextMenuComponent>, rtl: boolean): HTMLElement {
    fixture = TestBed.createComponent(CometChatContextMenuComponent);
    component = fixture.componentInstance;
    Object.assign(component, inputs);
    const host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    if (rtl) makeRtl(host);
    fixture.detectChanges();
    if (rtl) {
      // Each element reads its own computed direction; jsdom does not inherit it.
      host.querySelectorAll<HTMLElement>('*').forEach(makeRtl);
    }
    return host;
  }

  const actions = (n: number): CometChatActionsIcon[] =>
    Array.from({ length: n }, (_, i) => new CometChatActionsIcon({ id: `a${i}`, title: `Action ${i}`, iconURL: '', onClick: () => undefined }));

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CometChatContextMenuComponent] }).compileComponents();
  });

  describe('host-anchored menu (message bubble options)', () => {
    it('an incoming bubble menu (placement right) opens leftwards from the column right edge', () => {
      setWindowSize(1000);
      const host = build({ data: actions(5), anchorToHost: true, placement: Placement.right }, true);
      pinRect(host, rect(380, 430));
      const style: Record<string, string> = {};

      priv(component).applyHostAnchor(style, 205, null);

      // Its right edge meets the bubble, at the column's right edge (430).
      expect(px(style['left']) + 205).toBe(430);
    });

    it('an outgoing bubble menu (placement left) opens rightwards from the column left edge', () => {
      setWindowSize(1000);
      const host = build({ data: actions(5), anchorToHost: true, placement: Placement.left }, true);
      pinRect(host, rect(380, 430));
      const style: Record<string, string> = {};

      priv(component).applyHostAnchor(style, 205, null);

      expect(px(style['left'])).toBe(380);
    });

    it('LTR is unchanged: placement right opens from the column left edge', () => {
      setWindowSize(1000);
      const host = build({ data: actions(5), anchorToHost: true, placement: Placement.right }, false);
      pinRect(host, rect(380, 430));
      const style: Record<string, string> = {};

      priv(component).applyHostAnchor(style, 205, null);

      expect(px(style['left'])).toBe(380);
    });
  });

  describe('Organise flyout', () => {
    const FLYOUT_WIDTH = 205;

    /** Runs the alignment openGroup() does, for an anchor row at [left, right]. */
    function align(
      left: number,
      right: number,
      { rtl = true, measured = FLYOUT_WIDTH }: { rtl?: boolean; measured?: number } = {}
    ): { flipped: boolean; shift: number | null } {
      const flyout = document.createElement('div');
      const anchor = document.createElement('div');
      anchor.appendChild(flyout);
      document.body.appendChild(anchor);
      if (rtl) makeRtl(anchor);
      Object.defineProperty(flyout, 'offsetWidth', { value: measured, configurable: true });
      pinRect(anchor, rect(left, right));
      priv(component).groupFlyoutRef = { nativeElement: flyout };
      priv(component).alignGroupFlyout();
      return { flipped: component.groupFlyoutFlipped, shift: component.groupFlyoutShift };
    }

    beforeEach(() => {
      build({ data: actions(5) }, false);
    });

    it('opens towards the inline end (left) when there is room', () => {
      setWindowSize(1280);
      expect(align(900, 1100)).toEqual({ flipped: false, shift: null });
    });

    it('flips to the start side (right) when the left edge has no room', () => {
      setWindowSize(1280);
      expect(align(20, 220)).toEqual({ flipped: true, shift: null });
    });

    it('pulls the flyout back on screen when neither side can hold it', () => {
      setWindowSize(435);
      const { flipped, shift } = align(117, 320);
      expect(flipped).toBe(false);
      // Shift is from the anchor's start (right) edge towards the end (left): the flyout's right
      // edge sits at 320 - shift and its left edge must stay inside the window.
      const flyoutLeft = 320 - (shift as number) - FLYOUT_WIDTH;
      expect(flyoutLeft).toBeGreaterThanOrEqual(8);
      expect(320 - (shift as number)).toBeLessThanOrEqual(435 - 8);
    });

    it('in LTR the same menu still opens right and flips left', () => {
      setWindowSize(1280);
      expect(align(20, 220, { rtl: false })).toEqual({ flipped: false, shift: null });
      expect(align(900, 1100, { rtl: false })).toEqual({ flipped: true, shift: null });
    });

    it('with useParentContainer, stays inside the menu container as well as the window', () => {
      setWindowSize(1280);
      component.useParentContainer = true;
      const container = document.createElement('div');
      pinRect(container, rect(600, 1280, 0, 800));
      priv(component).parentViewRef = container;
      // The window has room to the left (700px), but the container ends at 600: flip right.
      expect(align(700, 900)).toEqual({ flipped: true, shift: null });
    });

    it('with useParentContainer, falls back to the window when the container fits neither side', () => {
      // A container barely wider than the menu: holding the flyout inside it would pull it back
      // over the menu itself. The window has room, so it opens beside the menu, as before.
      setWindowSize(1280);
      component.useParentContainer = true;
      const container = document.createElement('div');
      pinRect(container, rect(480, 720, 0, 800));
      priv(component).parentViewRef = container;
      expect(align(500, 700)).toEqual({ flipped: false, shift: null });
      expect(align(500, 700, { rtl: false })).toEqual({ flipped: false, shift: null });
    });
  });

  it('carries the opener direction when the menu opens and moves to the body', async () => {
    build({ data: actions(5), topMenuSize: 2 }, true);
    component.handleMenuClick();
    fixture.detectChanges();
    const subMenu = priv(component).subMenuRef.nativeElement as HTMLElement;
    // Only its opener is right to left (the helper marks every element); the body is not.
    subMenu.removeAttribute('dir');
    subMenu.style.direction = '';
    await new Promise(resolve => requestAnimationFrame(() => resolve(undefined)));
    expect(subMenu.parentElement).toBe(document.body);
    expect(subMenu.getAttribute('dir')).toBe('rtl');
  });

  it('carries the opener direction to the portaled dropdown', () => {
    const host = build({ data: actions(5), topMenuSize: 2 }, true);
    const subMenu = priv(component).subMenuRef.nativeElement as HTMLElement;
    priv(component).carryOpenerDirection(subMenu, host);
    expect(subMenu.getAttribute('dir')).toBe('rtl');
  });
});
