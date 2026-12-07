/**
 * Which flow a call was placed on: Chat API stamps a ringing-flow call `ringingFlow: 'v2'` in the
 * call's data, and the callee tells it apart from a call placed through today's Chat SDK flow by
 * that stamp (the same discriminator the React kit uses).
 */
import { describe, it, expect } from 'vitest';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { RINGING_FLOW_STAMP, isRingingFlowCall } from './ringing-call.service';
import { createChatCall } from '../testing/ringing-fakes';

/** An `initiated` call message as Chat API sends it, its call entity's data as given. */
function callMessage(callData: Record<string, unknown>) {
  return {
    id: '101',
    conversationId: 'alice_user_me',
    sender: 'alice',
    receiverType: 'user',
    receiver: 'me',
    category: 'call',
    type: 'audio',
    sentAt: 1_700_000_000,
    updatedAt: 1_700_000_000,
    data: {
      action: 'initiated',
      entities: {
        by: { entity: { uid: 'alice', name: 'Alice' }, entityType: 'user' },
        for: { entity: { uid: 'me', name: 'Me' }, entityType: 'user' },
        on: {
          entity: {
            sessionid: 'v1-or-v2',
            status: 'initiated',
            type: 'audio',
            initiatedAt: 1_700_000_000,
            data: {
              entities: {
                sender: { entity: { uid: 'alice', name: 'Alice' }, entityType: 'user' },
                receiver: { entity: { uid: 'me', name: 'Me' }, entityType: 'user' },
              },
              ...callData,
            },
          },
          entityType: 'call',
        },
      },
    },
  };
}

describe('isRingingFlowCall', () => {
  it('reads the stamp off a call the Chat SDK built from the call message', async () => {
    const stamped = await CometChat.CometChatHelper.processMessage(callMessage({ ringingFlow: RINGING_FLOW_STAMP }));
    const unstamped = await CometChat.CometChatHelper.processMessage(callMessage({}));

    expect(stamped).toBeInstanceOf(CometChat.Call);
    expect(isRingingFlowCall(stamped as CometChat.Call)).toBe(true);
    expect(isRingingFlowCall(unstamped as CometChat.Call)).toBe(false);
  });

  it('falls back to the raw message, and takes nothing but v2', () => {
    const fromRaw = createChatCall({ ringingFlow: false });
    fromRaw.setRawMessage(callMessage({ ringingFlow: 'v2' }));
    expect(isRingingFlowCall(fromRaw)).toBe(true);

    // What the call's own data says wins over the raw message.
    const other = createChatCall({ ringingFlow: false });
    (other as unknown as { setData(data: object): void }).setData(callMessage({ ringingFlow: 'v1' }).data);
    other.setRawMessage(callMessage({ ringingFlow: 'v2' }));
    expect(isRingingFlowCall(other)).toBe(false);

    expect(isRingingFlowCall(createChatCall({ ringingFlow: false }))).toBe(false);
    expect(isRingingFlowCall(null)).toBe(false);
    expect(isRingingFlowCall(undefined)).toBe(false);
  });
});
