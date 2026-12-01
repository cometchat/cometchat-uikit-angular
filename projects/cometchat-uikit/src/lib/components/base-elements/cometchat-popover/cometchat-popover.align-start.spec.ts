/**
 * A popover opened above or below its trigger can line up with the trigger's start edge (its left
 * in LTR, its right in RTL) instead of centring on it, as the React kit's popover does. The
 * composer's emoji picker uses it, so it opens over the chat beside the emoji button rather than
 * spilling over the conversation list. Centring stays the default.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { Placement } from '../../../Enums/Enums';
import { TestBed } from '@angular/core/testing';
import { calculateViewportPosition } from './cometchat-popover.utils';
import { CometChatPopoverComponent } from './cometchat-popover.component';

const rect = (left: number, right: number, top = 855, bottom = 879): DOMRect =>
  ({ left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
const left = (s: Record<string, string>) => parseFloat(s['left']);

let w: number, h: number;
beforeEach(() => {
  w = window.innerWidth; h = window.innerHeight;
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
});
afterEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
});

describe('calculateViewportPosition — start alignment', () => {
  it('centres on the trigger by default', () => {
    // Emoji button at 529–553: a 320px popover centred on it starts at 381.
    expect(left(calculateViewportPosition(rect(529, 553), 380, 320, Placement.top))).toBe(381);
  });

  it("lines up with the trigger's left edge in LTR", () => {
    expect(left(calculateViewportPosition(rect(529, 553), 380, 320, Placement.top, 10, 'start', false))).toBe(529);
  });

  it("lines up with the trigger's right edge in RTL", () => {
    expect(left(calculateViewportPosition(rect(900, 924), 380, 320, Placement.top, 10, 'start', true))).toBe(924 - 320);
  });

  it('stays 10px inside the window near either edge', () => {
    expect(left(calculateViewportPosition(rect(1300, 1324), 380, 320, Placement.top, 10, 'start', false))).toBe(1440 - 320 - 10);
    expect(left(calculateViewportPosition(rect(20, 44), 380, 320, Placement.top, 10, 'start', true))).toBe(10);
  });
});

describe('the composer emoji popovers', () => {
  const composer = (ext: string) =>
    fs.readFileSync(path.join(__dirname, `../../cometchat-message-composer/cometchat-message-composer.component.${ext}`), 'utf8').replace(/\s+/g, ' ');

  it('open start-aligned, as in React', () => {
    const popovers = composer('html').match(/<cometchat-popover [^>]*\[content\]="emojiKeyboardContent"[^>]*>/g) ?? [];
    expect(popovers.length).toBe(2);
    for (const p of popovers) expect(p).toContain('align="start"');
  });
});

describe('the composer emoji popover box', () => {
  it("is transparent with the keyboard's own corners, so only the keyboard surface shows (no second corner)", () => {
    const css = fs.readFileSync(path.join(__dirname, '../../cometchat-message-composer/cometchat-message-composer.component.css'), 'utf8').replace(/\s+/g, ' ');
    // The box carries the keyboard's shadow (its scrolling box clips the keyboard's own), so its
    // corners are the keyboard's: a square box would cast a square shadow.
    expect(css).toMatch(
      /\.cometchat-message-composer__emoji-popover \{[^}]*--cometchat-popover-content-background: transparent;[^}]*--cometchat-popover-content-border-radius: var\(--cometchat-emoji-keyboard-border-radius, var\(--cometchat-radius-3, 12px\)\);/
    );
  });
});

describe('the emoji keyboard surface', () => {
  const css = fs.readFileSync(path.join(__dirname, '../cometchat-emoji-keyboard/cometchat-emoji-keyboard.component.css'), 'utf8').replace(/\s+/g, ' ');

  it("has the React kit's raised shadow and light border", () => {
    expect(css).toContain('box-shadow: var(--cometchat-emoji-keyboard-box-shadow, 0 12px 16px -4px rgba(16, 24, 40, 0.08), 0 4px 6px -2px rgba(16, 24, 40, 0.03));');
    expect(css).toContain('border: var(--cometchat-emoji-keyboard-border, 1px solid var(--cometchat-border-color-light));');
  });
});

describe('CometChatPopoverComponent align input', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CometChatPopoverComponent] }).compileComponents();
  });

  function leftFor(align: 'center' | 'start', rtl: boolean): number {
    const fixture = TestBed.createComponent(CometChatPopoverComponent);
    const component = fixture.componentInstance;
    component.placement = Placement.top;
    component.align = align;
    const trigger = document.createElement('div');
    if (rtl) { trigger.setAttribute('dir', 'rtl'); trigger.style.direction = 'rtl'; }
    trigger.getBoundingClientRect = () => rect(529, 553);
    document.body.appendChild(trigger);
    const popover = document.createElement('div');
    Object.defineProperty(popover, 'scrollWidth', { value: 320 });
    Object.defineProperty(popover, 'scrollHeight', { value: 380 });
    component.childRef = { nativeElement: trigger } as typeof component.childRef;
    component.popoverRef = { nativeElement: popover } as typeof component.popoverRef;
    component.getPopoverPositionStyle();
    trigger.remove();
    return parseFloat(component.positionStyle['left']);
  }

  it('centres on the trigger by default', () => {
    expect(leftFor('center', false)).toBe(381);
  });

  it("with align='start', lines up with the trigger's start edge, mirrored in RTL", () => {
    expect(leftFor('start', false)).toBe(529);
    expect(leftFor('start', true)).toBe(553 - 320);
  });
});
