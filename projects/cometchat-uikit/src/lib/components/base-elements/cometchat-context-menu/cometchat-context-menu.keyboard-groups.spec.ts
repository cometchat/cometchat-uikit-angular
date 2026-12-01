/**
 * Reaching a group's flyout (Organise → Pin / Save) with the keyboard (RTL QA).
 *
 * ← and → did nothing in the menu, Enter opened the flyout but left focus on the group, and ↓ then
 * moved on through the main menu, so Pin and Save could not be reached without a pointer. Now, as
 * in the WAI-ARIA menu pattern, the forward arrow (→ in LTR, ← in RTL), Enter or Space on a group
 * opens its flyout and focuses its first item; ↑ / ↓ move within the flyout; the back arrow or
 * Escape closes it and returns focus to the group.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CometChatActionsIcon } from '../../../modals';
import { CometChatContextMenuComponent } from './cometchat-context-menu.component';

let fixture: ComponentFixture<CometChatContextMenuComponent>;
let component: CometChatContextMenuComponent;
const pin = vi.fn();

function render(rtl = false): void {
  fixture = TestBed.createComponent(CometChatContextMenuComponent);
  component = fixture.componentInstance;
  component.topMenuSize = 0; // everything in the submenu
  component.data = [
    new CometChatActionsIcon({ id: 'reply', title: 'Reply', iconURL: '', onClick: vi.fn() }),
    new CometChatActionsIcon({
      id: 'organise', title: 'Organise', iconURL: '', onClick: vi.fn(),
      children: [
        new CometChatActionsIcon({ id: 'pin', title: 'Pin', iconURL: '', onClick: pin }),
        new CometChatActionsIcon({ id: 'save', title: 'Save', iconURL: '', onClick: vi.fn() }),
      ],
    }),
    new CometChatActionsIcon({ id: 'translate', title: 'Translate', iconURL: '', onClick: vi.fn() }),
  ];
  document.body.appendChild(fixture.nativeElement);
  component.showSubMenu = true;
  fixture.detectChanges();
  if (rtl) {
    // jsdom has no UA stylesheet: set both, as the RTL spec does.
    const menu = fixture.nativeElement.querySelector('.cometchat-menu-list__sub-menu-list') as HTMLElement;
    menu.setAttribute('dir', 'rtl');
    menu.style.direction = 'rtl';
  }
}

const item = (id: string) => document.getElementById(id) as HTMLElement;
const flyout = () => fixture.nativeElement.querySelector('.cometchat-menu-list__group-flyout') as HTMLElement | null;
function press(key: string): void {
  (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  fixture.detectChanges();
}

beforeEach(async () => {
  pin.mockClear();
  await TestBed.configureTestingModule({ imports: [CometChatContextMenuComponent] }).compileComponents();
});

afterEach(() => {
  fixture?.destroy();
  document.body.innerHTML = '';
});

describe('CometChatContextMenu — keyboard access to a group flyout', () => {
  it('opens the flyout with → in LTR and focuses its first item; ← closes it back to the group', () => {
    render();
    item('organise').focus();
    press('ArrowRight');
    expect(flyout()).not.toBeNull();
    expect(document.activeElement).toBe(item('pin'));

    press('ArrowLeft');
    expect(flyout()).toBeNull();
    expect(document.activeElement).toBe(item('organise'));
  });

  it('mirrors the arrows in RTL: ← opens, → closes', () => {
    render(true);
    item('organise').focus();
    press('ArrowRight');
    expect(flyout()).toBeNull();

    press('ArrowLeft');
    expect(document.activeElement).toBe(item('pin'));
    press('ArrowRight');
    expect(flyout()).toBeNull();
    expect(document.activeElement).toBe(item('organise'));
  });

  it('opens the flyout with Enter and moves focus into it', () => {
    render();
    item('organise').focus();
    press('Enter');
    expect(document.activeElement).toBe(item('pin'));
  });

  it('moves ↓ / ↑ within the flyout, not through the main menu, and Enter picks the item', () => {
    render();
    item('organise').focus();
    press('ArrowRight');
    press('ArrowDown');
    expect(document.activeElement).toBe(item('save'));
    press('ArrowDown');
    expect(document.activeElement).toBe(item('pin')); // wraps within the flyout
    press('ArrowUp');
    expect(document.activeElement).toBe(item('save'));
    press('ArrowUp');
    press('Enter');
    expect(pin).toHaveBeenCalledTimes(1);
  });

  it('returns focus to the group when Escape closes the flyout', () => {
    render();
    item('organise').focus();
    press('ArrowRight');
    press('Escape');
    expect(flyout()).toBeNull();
    expect(document.activeElement).toBe(item('organise'));
    expect(component.showSubMenu).toBe(true);
  });

  it('does nothing with → on an item that is not a group', () => {
    render();
    item('reply').focus();
    press('ArrowRight');
    expect(flyout()).toBeNull();
    expect(document.activeElement).toBe(item('reply'));
  });
});
