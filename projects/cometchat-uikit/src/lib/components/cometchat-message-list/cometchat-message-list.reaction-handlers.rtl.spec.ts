/**
 * The message list's reaction picker opens beside the bubble, towards the middle
 * of the list, mirrored in a right-to-left layout (RTL NG1.2).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { signal } from '@angular/core';
import type { CometChat } from '@cometchat/chat-sdk-javascript';
import { MessageBubbleAlignment } from '../../Enums/Enums';
import {
  calculateEmojiKeyboardPositionImpl,
  type ReactionHandlerContext,
} from './cometchat-message-list.reaction-handlers';

function rect(left: number, right: number, top: number, bottom: number): DOMRect {
  return {
    left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

type Position = { top: number; left: number; side: 'left' | 'right' } | null;

/** A 1000px-wide list holding one bubble at [bubbleLeft, bubbleRight]. */
function place(alignment: MessageBubbleAlignment, bubble: [number, number], rtl: boolean): Position {
  const root = document.createElement('div');
  root.className = 'cometchat-message-list';
  if (rtl) {
    root.setAttribute('dir', 'rtl');
    root.style.direction = 'rtl';
  }
  const container = document.createElement('div');
  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-message-id', '7');
  const bubbleEl = document.createElement('div');
  bubbleEl.className = 'cometchat-message-bubble';
  wrapper.appendChild(bubbleEl);
  container.appendChild(wrapper);
  root.appendChild(container);
  document.body.appendChild(root);
  root.getBoundingClientRect = () => rect(0, 1000, 0, 800);
  bubbleEl.getBoundingClientRect = () => rect(bubble[0], bubble[1], 380, 420);

  const position = signal<Position>(null);
  const ctx = {
    listContainer: { nativeElement: container },
    emojiKeyboardPosition: position,
    getMessageAlignment: () => alignment,
  } as unknown as ReactionHandlerContext;
  const message = { getId: () => 7, getMuid: () => '' } as unknown as CometChat.BaseMessage;
  calculateEmojiKeyboardPositionImpl(ctx, message);
  return position();
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('reaction picker placement', () => {
  it('LTR: incoming opens to the right of the bubble, outgoing to the left', () => {
    expect(place(MessageBubbleAlignment.left, [20, 300], false)).toMatchObject({ left: 308, side: 'right' });
    expect(place(MessageBubbleAlignment.right, [700, 980], false)).toMatchObject({ left: 352, side: 'left' });
  });

  it('RTL: an incoming bubble (on the right) opens the picker to its left', () => {
    // Bubble at 700–980: the 340px picker ends 8px before it.
    expect(place(MessageBubbleAlignment.left, [700, 980], true)).toMatchObject({ left: 352, side: 'left' });
  });

  it('RTL: an outgoing bubble (on the left) opens the picker to its right', () => {
    expect(place(MessageBubbleAlignment.right, [20, 300], true)).toMatchObject({ left: 308, side: 'right' });
  });
});
