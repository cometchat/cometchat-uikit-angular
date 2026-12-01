/**
 * The Chats header ⋮ menu's Language and Kit direction items open their choices in place. ← and →
 * did nothing on them (RTL QA). The forward arrow (→ in LTR, ← in RTL) now opens an item's
 * choices, and the back arrow closes them and returns to the item, as in the kit's menus.
 */
import { describe, expect, it } from 'vitest';
import { submenuArrowAction } from './submenu-keys';

describe('sample-app header menu: arrow keys on a submenu', () => {
  it('opens with → and closes with ← in a left-to-right menu', () => {
    expect(submenuArrowAction('ArrowRight', { rtl: false, onTrigger: true, open: false })).toBe('open');
    expect(submenuArrowAction('ArrowLeft', { rtl: false, onTrigger: false, open: true })).toBe('close');
    expect(submenuArrowAction('ArrowLeft', { rtl: false, onTrigger: true, open: true })).toBe('close');
  });

  it('mirrors in a right-to-left menu: ← opens, → closes', () => {
    expect(submenuArrowAction('ArrowLeft', { rtl: true, onTrigger: true, open: false })).toBe('open');
    expect(submenuArrowAction('ArrowRight', { rtl: true, onTrigger: false, open: true })).toBe('close');
  });

  it('moves into choices that are already open with the forward arrow', () => {
    expect(submenuArrowAction('ArrowRight', { rtl: false, onTrigger: true, open: true })).toBe('open');
  });

  it('ignores the back arrow on a closed item, the forward arrow on a choice, and other keys', () => {
    expect(submenuArrowAction('ArrowLeft', { rtl: false, onTrigger: true, open: false })).toBeNull();
    expect(submenuArrowAction('ArrowRight', { rtl: false, onTrigger: false, open: true })).toBeNull();
    expect(submenuArrowAction('ArrowDown', { rtl: false, onTrigger: true, open: false })).toBeNull();
  });
});
