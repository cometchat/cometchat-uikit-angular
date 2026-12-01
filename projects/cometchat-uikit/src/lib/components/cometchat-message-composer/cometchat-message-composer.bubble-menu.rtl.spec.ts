/**
 * The formatting (bubble) menu and the attachment-tile error tooltip are centred
 * and clamped at both edges; when wider than the composer they start at its start
 * edge, which is its right in a right-to-left layout (RTL NG1.2).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { signal } from '@angular/core';
import {
  calculateAndSetPositionImpl,
  type ToolbarHandlerContext,
} from './cometchat-message-composer.toolbar-handler';
import { CometChatAttachmentTileComponent } from '../cometchat-attachment-tile/cometchat-attachment-tile.component';

function rect(left: number, right: number, top = 500, bottom = 520): DOMRect {
  return {
    left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

/** A composer root [100, 400] holding an editor; RTL when asked. */
function composer(rtl: boolean): { root: HTMLElement; editor: HTMLElement } {
  const root = document.createElement('div');
  root.className = 'cometchat-message-composer';
  if (rtl) {
    root.setAttribute('dir', 'rtl');
    root.style.direction = 'rtl';
  }
  const editor = document.createElement('div');
  root.appendChild(editor);
  document.body.appendChild(root);
  root.getBoundingClientRect = () => rect(100, 400, 450, 600);
  return { root, editor };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('bubble menu position', () => {
  function place(rtl: boolean, menuWidth: number, selection: DOMRect): { top: number; left: number } | null {
    const { root, editor } = composer(rtl);
    const position = signal<{ top: number; left: number } | null>(null);
    const ctx = {
      customRichTextEditor: { getElement: () => editor },
      bubbleMenuPosition: position,
      cdr: { markForCheck: vi.fn() },
    } as unknown as ToolbarHandlerContext;
    const composerRect = root.getBoundingClientRect();
    calculateAndSetPositionImpl(ctx, selection, composerRect, composerRect, menuWidth);
    return position();
  }

  it('centres over the selection in both directions when it fits', () => {
    expect(place(false, 100, rect(200, 300))?.left).toBe(200);
    expect(place(true, 100, rect(200, 300))?.left).toBe(200);
  });

  it('when wider than the composer, starts at its left edge in LTR', () => {
    expect(place(false, 500, rect(200, 300))?.left).toBe(108);
  });

  it('when wider than the composer, starts at its right edge in RTL', () => {
    // Right edge at 400 - 8.
    expect(place(true, 500, rect(200, 300))?.left).toBe(400 - 8 - 500);
  });
});

describe('attachment tile error tooltip', () => {
  function place(rtl: boolean, width: number): number {
    const { root } = composer(rtl);
    const tile = document.createElement('div');
    root.appendChild(tile);
    // jsdom does not inherit `direction`; a browser does.
    if (rtl) tile.style.direction = 'rtl';
    tile.getBoundingClientRect = () => rect(150, 200);
    const bubble = document.createElement('span');
    Object.defineProperty(bubble, 'offsetWidth', { value: width });
    const fake = {
      tooltipVisible: true,
      tooltipAnchor: tile,
      tooltipRef: { nativeElement: bubble },
      cdr: { detectChanges: vi.fn() },
      tooltipLeft: 0,
    };
    (CometChatAttachmentTileComponent.prototype as unknown as { positionTooltip(): void })
      .positionTooltip.call(fake);
    return fake.tooltipLeft;
  }

  it('is centred over the tile and clamped inside the composer', () => {
    // Centre 175, width 100 → 125, inside [108, 392].
    expect(place(false, 100)).toBe(125);
    expect(place(true, 100)).toBe(125);
  });

  it('when wider than the composer, pins to the start edge: left in LTR, right in RTL', () => {
    expect(place(false, 400)).toBe(108);
    expect(place(true, 400)).toBe(392 - 400);
  });
});
