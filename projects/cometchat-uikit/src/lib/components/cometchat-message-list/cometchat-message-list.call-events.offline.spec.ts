/**
 * Call events in the message list with offline support on: the call's message goes into its sorted
 * place, as live messages do, so it lands above an own message that is not sent yet.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DestroyRef } from '@angular/core';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatCallEvents } from '../../events/CometChatCallEvents';
import { subscribeToCallEventsImpl, type CallEventContext } from './cometchat-message-list.event-handlers';
import { isOfflineOn } from '../../utils/offline/offline-gate';
import { upsertOffline } from '../../services/message-list.offline';

vi.mock('../../utils/offline/offline-gate', async importOriginal => ({
  ...(await importOriginal<typeof import('../../utils/offline/offline-gate')>()),
  isOfflineOn: vi.fn(() => false),
}));
vi.mock('../../services/message-list.offline', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/message-list.offline')>()),
  upsertOffline: vi.fn(() => true),
}));

function makeCtx() {
  const destroyRef = { onDestroy: vi.fn() } as unknown as DestroyRef;
  const ctx = {
    destroyRef,
    cdr: { markForCheck: vi.fn() },
    parentMessageId: null,
    messageListService: { addMessage: vi.fn() },
    isCallForCurrentConversation: vi.fn(() => true),
    scrollToBottom: vi.fn(),
    showCallScreen: { set: vi.fn() },
    ongoingCallView: { set: vi.fn() },
  };
  subscribeToCallEventsImpl(ctx as unknown as CallEventContext);
  return ctx;
}

const call = { getSessionId: () => 's1', getCategory: () => 'call' } as unknown as CometChat.Call;

describe('call events in the message list', () => {
  beforeEach(() => {
    vi.mocked(isOfflineOn).mockReturnValue(false);
    vi.mocked(upsertOffline).mockClear();
  });

  it.each([
    ['ccOutgoingCall', CometChatCallEvents.ccOutgoingCall],
    ['ccCallAccepted', CometChatCallEvents.ccCallAccepted],
    ['ccCallRejected', CometChatCallEvents.ccCallRejected],
    ['ccCallEnded', CometChatCallEvents.ccCallEnded],
  ])('with offline on, %s puts the call into its sorted place', (_name, subject) => {
    vi.mocked(isOfflineOn).mockReturnValue(true);
    const ctx = makeCtx();

    subject.next(call);

    expect(upsertOffline).toHaveBeenCalledWith(ctx.messageListService, [call]);
    expect(ctx.messageListService.addMessage).not.toHaveBeenCalled();
  });

  it('with offline off, a call event appends the call as before', () => {
    const ctx = makeCtx();

    CometChatCallEvents.ccOutgoingCall.next(call);

    expect(ctx.messageListService.addMessage).toHaveBeenCalledWith(call);
    expect(upsertOffline).not.toHaveBeenCalled();
  });
});
