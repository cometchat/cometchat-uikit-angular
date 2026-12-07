/**
 * The message list when a ringing-flow call ends: its later call messages reach no tab, so the list
 * fetches the messages after the last one shown, again after 1.5 s, 4 s and 8 s, until the call's
 * outcome is there.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal, type ChangeDetectorRef, type DestroyRef } from '@angular/core';
import type { CometChat } from '@cometchat/chat-sdk-javascript';
import {
  subscribeToCallEventsImpl,
  type CallEventContext,
} from './cometchat-message-list.event-handlers';
import { CALL_END_FETCH_DELAYS_MS, announceRingingCallEnded, resetCallEndAnnouncements } from '../../services/ringing-call-end';

function call(sessionId = 's-1'): CometChat.Call {
  return { getSessionId: () => sessionId } as unknown as CometChat.Call;
}

function message(sessionId: string, status: string, category = 'call'): CometChat.BaseMessage {
  return {
    getCategory: () => category,
    getSessionId: () => sessionId,
    getStatus: () => status,
  } as unknown as CometChat.BaseMessage;
}

describe('the message list and the end of a ringing-flow call', () => {
  let destroyCallbacks: (() => void)[];
  let messages: ReturnType<typeof signal<CometChat.BaseMessage[]>>;
  let handleReconnection: ReturnType<typeof vi.fn>;
  let markForCheck: ReturnType<typeof vi.fn>;

  function wire(
    options: { parentMessageId?: number | null; forThisChat?: boolean; hasMoreNext?: boolean } = {}
  ): CallEventContext {
    destroyCallbacks = [];
    markForCheck = vi.fn();
    const ctx = {
      destroyRef: {
        destroyed: false,
        onDestroy: (cb: () => void) => {
          destroyCallbacks.push(cb);
          return () => undefined;
        },
      } as unknown as DestroyRef,
      cdr: { markForCheck } as unknown as ChangeDetectorRef,
      parentMessageId: options.parentMessageId ?? null,
      messageListService: { addMessage: vi.fn(), handleReconnection, messages },
      hasMoreNext: () => options.hasMoreNext ?? false,
      isCallForCurrentConversation: vi.fn(() => options.forThisChat ?? true),
      scrollToBottom: vi.fn(),
      showCallScreen: { set: vi.fn() },
      ongoingCallView: { set: vi.fn() },
    };
    subscribeToCallEventsImpl(ctx as unknown as CallEventContext);
    return ctx as unknown as CallEventContext;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    resetCallEndAnnouncements();
    messages = signal<CometChat.BaseMessage[]>([message('s-1', 'initiated')]);
    handleReconnection = vi.fn().mockResolvedValue(undefined);
  });

  afterEach(() => {
    destroyCallbacks.forEach(cb => cb());
    vi.useRealTimers();
  });

  it('fetches the messages after the last one shown once the call in this chat ends', async () => {
    wire();
    announceRingingCallEnded(call());
    expect(handleReconnection).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[0]);
    expect(handleReconnection).toHaveBeenCalledTimes(1);
    expect(markForCheck).toHaveBeenCalled();
  });

  it('tries again until the call\'s outcome is in the list, then stops', async () => {
    wire();
    announceRingingCallEnded(call());
    await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[0]);
    expect(handleReconnection).toHaveBeenCalledTimes(1);

    // The outcome message lands before the second try.
    handleReconnection.mockImplementation(async () => {
      messages.update(list => [...list, message('s-1', 'cancelled')]);
    });
    await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[1] - CALL_END_FETCH_DELAYS_MS[0]);
    expect(handleReconnection).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
    expect(handleReconnection).toHaveBeenCalledTimes(2);
  });

  it('does not take another call\'s outcome for this one', async () => {
    messages.set([message('other', 'ended')]);
    wire();
    announceRingingCallEnded(call('s-1'));
    await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
    expect(handleReconnection).toHaveBeenCalledTimes(CALL_END_FETCH_DELAYS_MS.length);
  });

  it('ignores a call in another chat, and a thread\'s list', async () => {
    wire({ forThisChat: false });
    wire({ parentMessageId: 5 });
    announceRingingCallEnded(call());
    await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
    expect(handleReconnection).not.toHaveBeenCalled();
  });

  it('leaves the newest messages to load on scrolling down when older ones are shown', async () => {
    wire({ hasMoreNext: true });
    announceRingingCallEnded(call());
    await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
    expect(handleReconnection).not.toHaveBeenCalled();
  });

  it('keeps going when a fetch fails', async () => {
    handleReconnection.mockRejectedValue(new Error('offline'));
    wire();
    announceRingingCallEnded(call());
    await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
    expect(handleReconnection).toHaveBeenCalledTimes(CALL_END_FETCH_DELAYS_MS.length);
  });

  it('stops listening, and stops the fetches still waiting, when the list is destroyed', async () => {
    wire();
    announceRingingCallEnded(call('s-1'));
    destroyCallbacks.forEach(cb => cb());
    announceRingingCallEnded(call('s-2'));
    await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
    expect(handleReconnection).not.toHaveBeenCalled();
  });
});
