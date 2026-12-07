import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  CALL_END_FETCH_DELAYS_MS,
  announceRingingCallEnded,
  fetchAfterCallEnd,
  isCallOutcome,
  onRingingCallEnded,
  resetCallEndAnnouncements,
} from './ringing-call-end';
import { createChatCall } from '../testing/ringing-fakes';
import type { CometChat } from '@cometchat/chat-sdk-javascript';

describe('ringing call end sync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    resetCallEndAnnouncements();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('announceRingingCallEnded', () => {
    it('tells every listener, and stops telling one that unsubscribed', () => {
      const first = vi.fn();
      const second = vi.fn();
      const off = onRingingCallEnded(first);
      const offSecond = onRingingCallEnded(second);
      const call = createChatCall({ sessionId: 's-1' });
      announceRingingCallEnded(call);
      expect(first).toHaveBeenCalledWith(call);
      expect(second).toHaveBeenCalledWith(call);
      off();
      announceRingingCallEnded(createChatCall({ sessionId: 's-2' }));
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledTimes(2);
      offSecond();
    });

    it('tells a call heard ending twice once, and again after the window', () => {
      const listener = vi.fn();
      const off = onRingingCallEnded(listener);
      const call = createChatCall({ sessionId: 's-1' });
      announceRingingCallEnded(call);
      announceRingingCallEnded(call);
      expect(listener).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(10_000);
      announceRingingCallEnded(call);
      expect(listener).toHaveBeenCalledTimes(2);
      off();
    });

    it('ignores no call, and a call without a session', () => {
      const listener = vi.fn();
      const off = onRingingCallEnded(listener);
      announceRingingCallEnded(null);
      announceRingingCallEnded(undefined);
      announceRingingCallEnded({ getSessionId: () => '' } as unknown as CometChat.Call);
      expect(listener).not.toHaveBeenCalled();
      off();
    });
  });

  describe('fetchAfterCallEnd', () => {
    it('fetches after each delay until the fetch has what it wanted', async () => {
      const fetch = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true).mockResolvedValue(true);
      fetchAfterCallEnd(fetch);
      await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[0]);
      expect(fetch).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[1] - CALL_END_FETCH_DELAYS_MS[0]);
      expect(fetch).toHaveBeenCalledTimes(2);
      // Done: the last retry never runs.
      await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('tries every delay when it never has it, and survives a fetch that rejects', async () => {
      const fetch = vi.fn().mockRejectedValue(new Error('offline'));
      fetchAfterCallEnd(fetch);
      await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
      expect(fetch).toHaveBeenCalledTimes(CALL_END_FETCH_DELAYS_MS.length);
    });

    it('stops when asked', async () => {
      const fetch = vi.fn().mockResolvedValue(false);
      const stop = fetchAfterCallEnd(fetch);
      stop();
      await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('isCallOutcome', () => {
    const message = (category: string, sessionId: string, status: string) =>
      ({
        getCategory: () => category,
        getSessionId: () => sessionId,
        getStatus: () => status,
      }) as unknown as CometChat.BaseMessage;

    it('is the same call\'s message past initiated', () => {
      expect(isCallOutcome(message('call', 's-1', 'cancelled'), 's-1')).toBe(true);
      expect(isCallOutcome(message('call', 's-1', 'ended'), 's-1')).toBe(true);
    });

    it('is not initiated, another call, another category, or no message', () => {
      expect(isCallOutcome(message('call', 's-1', 'initiated'), 's-1')).toBe(false);
      expect(isCallOutcome(message('call', 's-2', 'ended'), 's-1')).toBe(false);
      expect(isCallOutcome(message('message', 's-1', 'ended'), 's-1')).toBe(false);
      expect(isCallOutcome(null, 's-1')).toBe(false);
      expect(isCallOutcome(undefined, 's-1')).toBe(false);
    });
  });
});
