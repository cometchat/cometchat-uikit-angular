import { describe, it, expect, vi } from 'vitest';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { hasMessageId, toCall, type InitiatedCallData } from './to-call';

function user(uid: string): CometChat.User {
  const u = new CometChat.User(uid);
  u.setName(`Name ${uid}`);
  return u;
}

const initiated: InitiatedCallData = {
  sessionId: 'sess-1',
  messageId: '4242',
  conversationId: 'me_user_you',
  type: 'video',
  status: 'initiated',
  initiatedAt: 1_700_000_000,
};

describe('toCall', () => {
  it('builds the Chat SDK call the kit\'s screens and events take, from an InitiatedCall', () => {
    const receiver = user('you');
    const sender = user('me');
    const call = toCall(initiated, receiver, sender);

    expect(call).toBeInstanceOf(CometChat.Call);
    expect(call.getSessionId()).toBe('sess-1');
    expect(call.getType()).toBe('video');
    expect(call.getReceiverType()).toBe('user');
    expect(call.getReceiverId()).toBe('you');
    expect(call.getStatus?.() ?? call.getAction()).toBe('initiated');
    expect(call.getAction()).toBe('initiated');
    expect(call.getInitiatedAt()).toBe(1_700_000_000);
    expect(call.getSentAt()).toBe(1_700_000_000);
    expect(call.getConversationId()).toBe('me_user_you');
    expect(call.getReceiver()).toBe(receiver);
    expect(call.getCallReceiver()).toBe(receiver);
    expect(call.getSender()).toBe(sender);
    expect(call.getCallInitiator()).toBe(sender);
  });

  it('has call data, so the message bubble can read its metadata', () => {
    // getMetadata() reads call.data.metadata; a call without data throws, which broke the list
    // and the calling screen the moment the call was added to the chat.
    const call = toCall(initiated, user('you'), user('me'));
    expect(() => call.getMetadata()).not.toThrow();
    expect(call.getMetadata()).toBeUndefined();
  });

  it('is a call the Chat SDK can find the conversation for, as the conversation list asks', async () => {
    const me = user('me');
    // vitest.setup.mjs mocks the Chat SDK with a copy of CometChat; the helper asks the real class.
    const sdk = await vi.importActual<typeof import('@cometchat/chat-sdk-javascript')>('@cometchat/chat-sdk-javascript');
    const loggedIn = vi.spyOn(sdk.CometChat, 'getLoggedinUser').mockResolvedValue(me);
    try {
      const conversation = await CometChat.CometChatHelper.getConversationFromMessage(toCall(initiated, user('you'), me));
      expect(conversation.getConversationId()).toBe('me_user_you');
      expect((conversation.getConversationWith() as CometChat.User).getUid()).toBe('you');
      expect((conversation.getLastMessage() as CometChat.Call).getSessionId()).toBe('sess-1');
    } finally {
      loggedIn.mockRestore();
    }
  });

  it('carries the "call initiated" message\'s id, so the bubble the list fetches later replaces it', () => {
    const call = toCall(initiated, user('you'), user('me'));
    expect(call.getId()).toBe(4242);
    expect(hasMessageId(call)).toBe(true);
  });

  it('has no message id when the backend sent none usable', () => {
    for (const messageId of ['', 'abc', '0', '-3', '1.5']) {
      const call = toCall({ ...initiated, messageId }, user('you'), user('me'));
      expect(hasMessageId(call)).toBe(false);
    }
  });

  it('builds without a sender', () => {
    const call = toCall(initiated, user('you'), null);
    expect(call.getSessionId()).toBe('sess-1');
    expect(call.getCallInitiator()?.getUid?.()).toBeUndefined();
  });

  it('handles an audio call', () => {
    expect(toCall({ ...initiated, type: 'audio' }, user('you'), user('me')).getType()).toBe('audio');
  });
});
