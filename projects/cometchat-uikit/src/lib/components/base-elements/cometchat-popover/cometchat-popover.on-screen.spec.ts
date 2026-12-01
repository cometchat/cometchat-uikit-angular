/**
 * ENG-41607: the composer's attachment menu (a `constrainHorizontal` popover) stays on screen and
 * never covers its button, in LTR and RTL, however short the window.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Placement } from '../../../Enums/Enums';
import { CometChatPopoverComponent } from './cometchat-popover.component';

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left, top, width, height, right: left + width, bottom: top + height, x: left, y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function el(r: DOMRect, size?: { scrollHeight: number; scrollWidth: number }): HTMLElement {
  const node = document.createElement('div');
  node.getBoundingClientRect = () => r;
  if (size) {
    Object.defineProperty(node, 'scrollHeight', { value: size.scrollHeight });
    Object.defineProperty(node, 'scrollWidth', { value: size.scrollWidth });
  }
  document.body.appendChild(node);
  return node;
}

let originalWidth: number;
let originalHeight: number;

function setWindowSize(width: number, height: number): void {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: height, configurable: true });
}

beforeEach(async () => {
  originalWidth = window.innerWidth;
  originalHeight = window.innerHeight;
  await TestBed.configureTestingModule({ imports: [CometChatPopoverComponent] }).compileComponents();
});

afterEach(() => {
  setWindowSize(originalWidth, originalHeight);
  document.body.innerHTML = '';
});

/** Positions a 245×392 attachment menu for a 24px button at `button`, inside `container`. */
function positionMenu(button: DOMRect, container: DOMRect, rtl = false) {
  const component = TestBed.createComponent(CometChatPopoverComponent).componentInstance;
  component.placement = Placement.top;
  component.constrainHorizontal = true;
  const trigger = el(button);
  if (rtl) trigger.style.direction = 'rtl';
  component.childRef = { nativeElement: trigger } as typeof component.childRef;
  component.popoverRef = {
    nativeElement: el(rect(0, 0, 245, 392), { scrollHeight: 392, scrollWidth: 245 }),
  } as typeof component.popoverRef;
  (component as unknown as { parentViewRef: HTMLElement }).parentViewRef = el(container);
  component.getPopoverPositionStyle();
  return component;
}

describe('the attachment menu in a constrained container (ENG-41607)', () => {
  it('opens above in full when the window has room', () => {
    setWindowSize(1440, 900);
    const c = positionMenu(rect(457, 855, 24, 24), rect(444, 0, 996, 900));
    expect(c.availablePlacement).toBe(Placement.top);
    expect(parseFloat(c.positionStyle['top'])).toBe(855 - 392 - 10);
  });

  it('opens above and scrolls instead of covering a button at the container edge (LTR)', () => {
    setWindowSize(1440, 420);
    const c = positionMenu(rect(457, 375, 24, 24), rect(444, 0, 996, 420));
    expect(c.availablePlacement).toBe(Placement.top);
    expect(c.positionStyle['maxHeight']).toContain('355px');
    expect(parseFloat(c.positionStyle['top'])).toBe(10);
  });

  it('opens beside the button when the container has room on that side (RTL, button at the end)', () => {
    setWindowSize(1440, 420);
    const c = positionMenu(rect(1395, 375, 24, 24), rect(444, 0, 996, 420), true);
    expect(c.availablePlacement).toBe(Placement.left);
    expect(parseFloat(c.positionStyle['left']) + 245).toBeLessThanOrEqual(1395);
  });
});
