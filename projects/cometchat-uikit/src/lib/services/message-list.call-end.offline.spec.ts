/**
 * The open chat when a ringing-flow call ends, through the real list service, with offline support
 * on and off. The call's outcome reaches no tab live, so the list reads the messages after the
 * newest one. With offline on the reconnect path reads nothing, so the offline code's own read does.
 */
vi.mock('@cometchat/calls-sdk-javascript', () => ({ default: {} }));

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import type { ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { installOfflineSdk, OfflineSdkFake, offlineMessage, textMessage } from '../testing/offline-sdk-fake';
import { OfflineHub } from '../utils/offline/offline-hub';
import { MessageListService } from './message-list.service';
import { upsertOffline } from './message-list.offline';
import { CometChatUIKit } from '../cometchat-uikit';
import {
  subscribeToCallEventsImpl,
  type CallEventContext,
} from '../components/cometchat-message-list/cometchat-message-list.event-handlers';
import { CALL_END_FETCH_DELAYS_MS, announceRingingCallEnded, resetCallEndAnnouncements } from './ringing-call-end';

function callRow(id: number, sessionId: string, status: string): CometChat.Call {
  const c = new CometChat.Call('bea', 'audio', 'user') as any;
  c.setId(id);
  c.setSentAt(id);
  c.getSessionId = () => sessionId;
  c.getStatus = () => status;
  c.getCategory = () => 'call';
  c.getLocalMessageId = () => '';
  c.getSource = () => '';
  c.getFailureReason = () => '';
  return c as CometChat.Call;
}

interface Reads {
  /** Reads without a listener (the path with offline off). */
  plain: number;
  /** Two-phase reads, with a listener (the offline path). */
  listener: number;
  /** The message id each newer-messages request was built after. */
  anchors: (number | undefined)[];
  /** The read (counting from 1) from which the server has the call's outcome. */
  outcomeFromRead: number;
  /** When set, every newer-messages read fails with it. */
  fail?: unknown;
}

/** One request for the chat: a text and the call's `initiated` message, then the outcome once it is written. */
function fakeRequest(reads: Reads) {
  const first = [offlineMessage(textMessage('hi', 'bea'), { id: 10, sentAt: 10 }), callRow(11, 'sess-1', 'initiated')];
  const page = () =>
    reads.plain + reads.listener >= reads.outcomeFromRead ? [callRow(12, 'sess-1', 'unanswered')] : [];
  return {
    fetchPrevious(listener?: any) {
      listener?.onCachedMessages?.([]);
      listener?.onServerMessages?.(first);
      return Promise.resolve(first);
    },
    fetchNext(listener?: any) {
      if (!listener) {
        reads.plain++;
        return Promise.resolve(page());
      }
      reads.listener++;
      listener.onCachedMessages?.([]);
      if (reads.fail) {
        listener.onError?.(reads.fail);
        return Promise.reject(reads.fail);
      }
      const rows = page();
      listener.onServerMessages?.(rows);
      return Promise.resolve(rows);
    },
  } as any;
}

describe.each([true, false])('the open chat when a ringing-flow call ends, offline support %s', enabled => {
  let fake: OfflineSdkFake;
  let service: any;
  let reads: Reads;
  let destroy: (() => void)[];
  const ids = () => service.messages().map((m: CometChat.BaseMessage) => m.getId());

  beforeEach(async () => {
    vi.useFakeTimers();
    resetCallEndAnnouncements();
    OfflineHub.resetForTests();
    fake = installOfflineSdk({ enabled });
    OfflineHub.getInstance().start();
    vi.spyOn(CometChatUIKit, 'getLoggedInUser').mockReturnValue(new CometChat.User('me'));
    TestBed.configureTestingModule({ providers: [MessageListService] });
    service = TestBed.inject(MessageListService);
    reads = { plain: 0, listener: 0, anchors: [], outcomeFromRead: 1 };
    const request = fakeRequest(reads);
    service.setUser(new CometChat.User('bea'));
    service.buildMessagesRequest = () => request;
    service.buildNextMessagesRequest = (messageId?: number) => {
      reads.anchors.push(messageId);
      return request;
    };
    service.messagesRequest = request;
    service.nextMessagesRequest = request;
    await service.fetchPreviousMessages();
    reads.anchors = [];
    destroy = [];
    const ctx = {
      destroyRef: {
        destroyed: false,
        onDestroy: (cb: () => void) => {
          destroy.push(cb);
          return () => undefined;
        },
      } as unknown as DestroyRef,
      cdr: { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
      parentMessageId: null,
      messageListService: service,
      hasMoreNext: () => false,
      isCallForCurrentConversation: () => true,
      scrollToBottom: vi.fn(),
      showCallScreen: { set: vi.fn() },
      ongoingCallView: { set: vi.fn() },
    };
    subscribeToCallEventsImpl(ctx as unknown as CallEventContext);
  });

  afterEach(() => {
    destroy.forEach(cb => cb());
    fake.restore();
    OfflineHub.resetForTests();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('shows how the call ended', async () => {
    announceRingingCallEnded(callRow(11, 'sess-1', 'initiated'));
    await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[0] + 10);
    expect(ids()).toEqual([10, 11, 12]);
    // Offline on reads through the offline code; offline off keeps the reconnect path's read.
    expect(enabled ? reads.listener : reads.plain).toBe(1);
    expect(enabled ? reads.plain : reads.listener).toBe(0);
  });

  it('tries again until the outcome is written, then stops', async () => {
    reads.outcomeFromRead = 2;
    announceRingingCallEnded(callRow(11, 'sess-1', 'initiated'));
    await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS) + 10);
    expect(ids()).toEqual([10, 11, 12]);
    expect(reads.plain + reads.listener).toBe(2);
  });
});

describe('the open chat when a ringing-flow call ends, offline support on', () => {
  let fake: OfflineSdkFake;
  let service: any;
  let reads: Reads;
  let destroy: (() => void)[];
  const ids = () => service.messages().map((m: CometChat.BaseMessage) => m.getId());

  beforeEach(async () => {
    vi.useFakeTimers();
    resetCallEndAnnouncements();
    OfflineHub.resetForTests();
    fake = installOfflineSdk({ enabled: true });
    OfflineHub.getInstance().start();
    vi.spyOn(CometChatUIKit, 'getLoggedInUser').mockReturnValue(new CometChat.User('me'));
    TestBed.configureTestingModule({ providers: [MessageListService] });
    service = TestBed.inject(MessageListService);
    reads = { plain: 0, listener: 0, anchors: [], outcomeFromRead: 1 };
    const request = fakeRequest(reads);
    service.setUser(new CometChat.User('bea'));
    service.buildMessagesRequest = () => request;
    service.buildNextMessagesRequest = (messageId?: number) => {
      reads.anchors.push(messageId);
      return request;
    };
    service.messagesRequest = request;
    service.nextMessagesRequest = request;
    await service.fetchPreviousMessages();
    reads.anchors = [];
    destroy = [];
    subscribeToCallEventsImpl({
      destroyRef: {
        destroyed: false,
        onDestroy: (cb: () => void) => {
          destroy.push(cb);
          return () => undefined;
        },
      } as unknown as DestroyRef,
      cdr: { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
      parentMessageId: null,
      messageListService: service,
      hasMoreNext: () => false,
      isCallForCurrentConversation: () => true,
      scrollToBottom: vi.fn(),
      showCallScreen: { set: vi.fn() },
      ongoingCallView: { set: vi.fn() },
    } as unknown as CallEventContext);
  });

  afterEach(() => {
    destroy.forEach(cb => cb());
    fake.restore();
    OfflineHub.resetForTests();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('reads after the newest message the server has, and puts the outcome above one not sent yet', async () => {
    const unsent = offlineMessage(textMessage('later', 'bea'), {
      id: 0,
      muid: 'm-1',
      localMessageId: 'local-1',
      status: 'PENDING',
      sentAt: 13,
    });
    upsertOffline(service, [unsent]);
    expect(ids()).toEqual([10, 11, 0]);

    announceRingingCallEnded(callRow(11, 'sess-1', 'initiated'));
    await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[0] + 10);

    expect(reads.anchors).toEqual([11]);
    expect(ids()).toEqual([10, 11, 12, 0]);
  });

  it('stays quiet when a read fails with the device offline, and tries again', async () => {
    reads.fail = { code: 'FAILED_TO_FETCH', message: 'not connected' };
    const errorCallback = vi.fn();
    service.errorCallback = errorCallback;

    announceRingingCallEnded(callRow(11, 'sess-1', 'initiated'));
    await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS) + 10);

    expect(reads.listener).toBe(CALL_END_FETCH_DELAYS_MS.length);
    expect(service.offlineFooter()).toBe('none');
    expect(errorCallback).not.toHaveBeenCalled();
    expect(ids()).toEqual([10, 11]);
  });
});
