/**
 * A side-placed menu stays inside the window (RTL QA, 150% zoom).
 *
 * The message options menu opens beside its ⋮ button (useParentContainer, left/right placement).
 * When neither the room above nor below the button can hold it — a 386px menu, a button at
 * y 249 in a 600px window — it kept its top at the button's, so it ended at 635 and the last
 * item (Info) was cut off by the window's bottom edge. It now moves up just enough to fit.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Placement } from '../../../Enums/Enums';
import { calculateContextMenuPosition } from './cometchat-context-menu.utils';

const rect = (top: number, bottom: number, left = 600, right = 624): DOMRect =>
  ({ top, bottom, left, right, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
const parent = rect(60, 520, 300, 960);
const menu = { width: 205, height: 386 };

let originalHeight: number;
beforeEach(() => {
  originalHeight = window.innerHeight;
  Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true });
});
afterEach(() => Object.defineProperty(window, 'innerHeight', { value: originalHeight, configurable: true }));

const topOf = (trigger: DOMRect, placement = Placement.left) =>
  parseFloat(calculateContextMenuPosition(trigger, menu, parent, placement, 'parent', false, false)['top']);

describe('calculateContextMenuPosition — side placement inside the window', () => {
  it('moves the menu up so its bottom stays 10px inside the window', () => {
    // The reported case: button at 249–273, a 386px menu in a 600px window.
    expect(topOf(rect(249, 273))).toBe(600 - 386 - 10);
    expect(topOf(rect(249, 273), Placement.right)).toBe(204);
  });

  it('keeps the menu level with its button when it fits below', () => {
    expect(topOf(rect(150, 174))).toBe(150);
  });

  it('never moves it above the top of the window', () => {
    Object.defineProperty(window, 'innerHeight', { value: 300, configurable: true });
    expect(topOf(rect(100, 124))).toBe(10);
  });
});
