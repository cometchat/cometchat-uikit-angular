/**
 * Right-to-left placement of the popover (RTL NG1.2): `left`/`right` mirror, the
 * fallback sides try the start side first, and side placements stay on screen.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Placement } from '../../../Enums/Enums';
import { CometChatPopoverComponent } from './cometchat-popover.component';
import {
  calculateViewportPosition,
  getAvailablePlacement,
  resolvePopoverPlacement,
} from './cometchat-popover.utils';

function rect(left: number, right: number, top: number, bottom: number): DOMRect {
  return {
    left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

let originalWidth: number;
let originalHeight: number;

function setWindowSize(width: number, height: number): void {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: height, configurable: true });
}

beforeEach(() => {
  originalWidth = window.innerWidth;
  originalHeight = window.innerHeight;
  setWindowSize(1000, 800);
});

afterEach(() => {
  setWindowSize(originalWidth, originalHeight);
  document.body.innerHTML = '';
});

describe('resolvePopoverPlacement', () => {
  it('keeps every placement in LTR', () => {
    for (const p of [Placement.left, Placement.right, Placement.top, Placement.bottom]) {
      expect(resolvePopoverPlacement(p, false)).toBe(p);
    }
  });

  it('swaps left and right in RTL', () => {
    expect(resolvePopoverPlacement(Placement.left, true)).toBe(Placement.right);
    expect(resolvePopoverPlacement(Placement.right, true)).toBe(Placement.left);
    expect(resolvePopoverPlacement(Placement.top, true)).toBe(Placement.top);
  });
});

describe('getAvailablePlacement fallbacks', () => {
  // A trigger with no room above or below: only the sides are left.
  const trigger = rect(450, 550, 0, 800);

  it('falls back to the left side first in LTR', () => {
    expect(getAvailablePlacement(trigger, 100, Placement.top, false, undefined)).toBe(Placement.left);
  });

  it('falls back to the start side, the right, first in RTL', () => {
    expect(getAvailablePlacement(trigger, 100, Placement.top, false, undefined, true)).toBe(Placement.right);
  });
});

describe('calculateViewportPosition keeps side placements on screen', () => {
  it('pulls a left placement back inside the left edge', () => {
    const pos = calculateViewportPosition(rect(50, 90, 300, 320), 100, 200, Placement.left);
    expect(parseFloat(pos['left'])).toBe(10);
  });

  it('pulls a right placement back inside the right edge', () => {
    const pos = calculateViewportPosition(rect(900, 950, 300, 320), 100, 200, Placement.right);
    expect(parseFloat(pos['left'])).toBe(1000 - 200 - 10);
  });

  it('leaves a placement that fits where it was', () => {
    const pos = calculateViewportPosition(rect(500, 540, 300, 320), 100, 200, Placement.right);
    expect(parseFloat(pos['left'])).toBe(550);
  });
});

describe('CometChatPopoverComponent in RTL', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CometChatPopoverComponent] }).compileComponents();
  });

  function placementFor(placement: Placement, rtl: boolean): Placement {
    const component = TestBed.createComponent(CometChatPopoverComponent).componentInstance;
    component.placement = placement;
    const trigger = document.createElement('div');
    if (rtl) {
      trigger.setAttribute('dir', 'rtl');
      trigger.style.direction = 'rtl';
    }
    document.body.appendChild(trigger);
    component.childRef = { nativeElement: trigger } as typeof component.childRef;
    return component.getAvailablePlacement(rect(450, 550, 300, 320), 100);
  }

  it('opens a "right" popover (inline end) to the left of its trigger', () => {
    expect(placementFor(Placement.right, true)).toBe(Placement.left);
    expect(placementFor(Placement.left, true)).toBe(Placement.right);
  });

  it('is unchanged in LTR', () => {
    expect(placementFor(Placement.right, false)).toBe(Placement.right);
    expect(placementFor(Placement.left, false)).toBe(Placement.left);
  });
});
