/**
 * The conversation list when a ringing-flow call ends: the call's later messages reach no tab, so
 * the list fetches the conversation, again after 1.5 s, 4 s, 8 s and 25 s, until its last message
 * says how the call went, and shows that preview, placed by its time.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { ConversationsService } from './conversations.service';
import { CALL_END_FETCH_DELAYS_MS, announceRingingCallEnded, resetCallEndAnnouncements } from './ringing-call-end';
import { createMockConversation, createMockUser } from '../testing/mock-sdk';
import { CometChatUIKit } from '../cometchat-uikit';
import { installRingingApp, removeRingingApp } from '../testing/ringing-fakes';

function conversationWithOutcome(uid: string, sessionId: string, status: string, sentAt = 0): CometChat.Conversation {
  const user = createMockUser({ uid, name: uid });
  const lastMessage = {
    getCategory: () => 'call',
    getSessionId: () => sessionId,
    getStatus: () => status,
    getId: () => 900,
    getSentAt: () => sentAt,
    getConversationId: () => `me_user_${uid}`,
  } as unknown as CometChat.BaseMessage;
  return createMockConversation({ type: 'user', conversationWith: user, lastMessage });
}

function chatAt(uid: string, sentAt: number): CometChat.Conversation {
  const lastMessage = { getSentAt: () => sentAt, getCategory: () => 'message' } as unknown as CometChat.BaseMessage;
  return createMockConversation({ type: 'user', conversationWith: createMockUser({ uid, name: uid }), lastMessage });
}

function callTo(uid: string, sessionId: string, from = 'me'): CometChat.Call {
  const user = createMockUser({ uid, name: uid });
  const me = createMockUser({ uid: 'me', name: 'Me' });
  return {
    getCategory: () => 'call',
    getType: () => 'audio',
    getParentMessageId: () => 0,
    getSessionId: () => sessionId,
    getReceiverType: () => 'user',
    getReceiverId: () => (from === 'me' ? uid : 'me'),
    getSender: () => (from === 'me' ? me : user),
    getReceiver: () => (from === 'me' ? user : me),
  } as unknown as CometChat.Call;
}

describe('ConversationsService and the end of a ringing-flow call', () => {
  let service: ConversationsService;
  let getConversation: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    resetCallEndAnnouncements();
    TestBed.resetTestingModule();
    installRingingApp();
    getConversation = vi.spyOn(CometChat, 'getConversation');
    // The Chat SDK's statics are shared by every test: start from no recorded calls.
    getConversation.mockReset();
    service = TestBed.inject(ConversationsService);
  });

  afterEach(() => {
    service.cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
    removeRingingApp();
  });

  it('fetches the conversation with the other person and shows the call\'s outcome at the top', async () => {
    const fetched = conversationWithOutcome('you', 's-1', 'cancelled');
    getConversation.mockResolvedValue(fetched);
    announceRingingCallEnded(callTo('you', 's-1'));
    expect(getConversation).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[0]);

    expect(getConversation).toHaveBeenCalledWith('you', 'user');
    expect(service.getConversations()[0]).toBe(fetched);
  });

  it("places the outcome by its time: below a chat whose newer message came in meanwhile", async () => {
    service.insertConversationAt(chatAt('older', 50), 0);
    service.insertConversationAt(chatAt('you', 100), 0);
    service.insertConversationAt(chatAt('newer', 900), 0);
    const fetched = conversationWithOutcome('you', 's-late', 'ended', 500);
    getConversation.mockResolvedValue(fetched);

    announceRingingCallEnded(callTo('you', 's-late'));
    await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[0]);

    const order = service.getConversations().map(c => (c.getConversationWith() as CometChat.User).getUid());
    expect(order).toEqual(['newer', 'you', 'older']);
    expect(service.getConversations()[1]).toBe(fetched);
  });

  it("fetches nothing when call activities don't update conversations", async () => {
    const before = CometChatUIKit.conversationUpdateSettings;
    CometChatUIKit.conversationUpdateSettings = {
      shouldUpdateOnCallActivities: () => false,
      shouldUpdateOnMessageReplies: () => true,
    } as unknown as CometChat.ConversationUpdateSettings;
    try {
      announceRingingCallEnded(callTo('you', 's-off'));
      await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
      expect(getConversation).not.toHaveBeenCalled();
    } finally {
      CometChatUIKit.conversationUpdateSettings = before;
    }
  });

  it('is the caller\'s side for a call the logged-in user placed, and the callee\'s for one placed to them', async () => {
    getConversation.mockResolvedValue(conversationWithOutcome('caller', 's-2', 'ended'));
    announceRingingCallEnded(callTo('caller', 's-2', 'caller'));
    await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[0]);
    expect(getConversation).toHaveBeenCalledWith('caller', 'user');
  });

  it('fetches a group\'s conversation by its guid', async () => {
    const group = { getGuid: () => 'g-1' };
    const groupCall = {
      getSessionId: () => 's-3',
      getReceiverType: () => 'group',
      getReceiverId: () => 'g-1',
      getSender: () => createMockUser({ uid: 'me' }),
      getReceiver: () => group,
    } as unknown as CometChat.Call;
    getConversation.mockResolvedValue(conversationWithOutcome('g-1', 's-3', 'ended'));
    announceRingingCallEnded(groupCall);
    await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[0]);
    expect(getConversation).toHaveBeenCalledWith('g-1', 'group');
  });

  it('tries again while the last message is not the call\'s outcome yet, then stops', async () => {
    const stale = conversationWithOutcome('you', 's-1', 'initiated');
    const done = conversationWithOutcome('you', 's-1', 'ended');
    getConversation.mockResolvedValueOnce(stale).mockResolvedValue(done);
    announceRingingCallEnded(callTo('you', 's-1'));

    await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[0]);
    expect(service.getConversations()).not.toContain(stale);
    await vi.advanceTimersByTimeAsync(CALL_END_FETCH_DELAYS_MS[1] - CALL_END_FETCH_DELAYS_MS[0]);
    expect(getConversation).toHaveBeenCalledTimes(2);
    expect(service.getConversations()[0]).toBe(done);
    await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
    expect(getConversation).toHaveBeenCalledTimes(2);
  });

  it('survives a fetch that fails', async () => {
    getConversation.mockRejectedValue(new Error('offline'));
    announceRingingCallEnded(callTo('you', 's-1'));
    await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
    expect(getConversation).toHaveBeenCalledTimes(CALL_END_FETCH_DELAYS_MS.length);
  });

  it('stops listening, and fetching, on cleanup', async () => {
    announceRingingCallEnded(callTo('you', 's-1'));
    service.cleanup();
    announceRingingCallEnded(callTo('you', 's-2'));
    await vi.advanceTimersByTimeAsync(Math.max(...CALL_END_FETCH_DELAYS_MS));
    expect(getConversation).not.toHaveBeenCalled();
  });
});
