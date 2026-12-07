/**
 * CallButtonsService and the ringing flow: a 1:1 call goes through the Calls SDK, never the Chat
 * SDK, and the Chat SDK's listener events can't disturb it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CallButtonsService } from './call-buttons.service';
import { CallStoreService } from './call-store.service';
import { CometChatCallEvents } from '../events/CometChatCallEvents';
import { RingingCalleeService } from './ringing-callee.service';
import {
  createChatCall,
  createFakeSession,
  installFakeCallsSdk,
  installRingingApp,
  removeFakeCallsSdk,
  removeRingingApp,
  stubCallStatus,
} from '../testing/ringing-fakes';

type Listener = Record<string, (call?: CometChat.Call) => void>;

function user(uid: string): CometChat.User {
  const u = new CometChat.User(uid);
  u.setName(uid);
  return u;
}

describe('CallButtonsService and the ringing flow', () => {
  let service: CallButtonsService;
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;
  let listener: Listener;
  const events: { outgoing: CometChat.Call[]; rejected: CometChat.Call[] } = { outgoing: [], rejected: [] };
  const subs: { unsubscribe(): void }[] = [];

  async function setUp() {
    TestBed.resetTestingModule();
    installRingingApp();
    fake = installFakeCallsSdk();
    stubCallStatus('initiated');
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(
      (await import('../cometchat-uikit')).CometChatUIKit.getLoggedInUser()
    );
    vi.spyOn(CometChat, 'addCallListener').mockImplementation(((_id: string, l: unknown) => {
      listener = l as Listener;
    }) as never);
    vi.spyOn(CometChat, 'removeCallListener').mockImplementation(() => undefined as never);
    store = TestBed.inject(CallStoreService);
    service = TestBed.inject(CallButtonsService);
    service.initialize();
    service.setActiveUser(user('you'));
    service.setScreenOptions({}, 'b1');
    // The logged-in user arrives asynchronously in initialize().
    await Promise.resolve();
    await Promise.resolve();
  }

  beforeEach(() => {
    events.outgoing = [];
    events.rejected = [];
    subs.push(CometChatCallEvents.ccOutgoingCall.subscribe(c => events.outgoing.push(c)));
    subs.push(CometChatCallEvents.ccCallRejected.subscribe(c => events.rejected.push(c)));
  });

  afterEach(() => {
    subs.splice(0).forEach(s => s.unsubscribe());
    store.reset();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();
  });

  describe('a 1:1 call', () => {
    beforeEach(() => setUp());

    it('places a 1:1 audio call with the Calls SDK, not the Chat SDK', async () => {
      const chatInitiate = vi.spyOn(CometChat, 'initiateCall');
      await service.initiateAudioCall();
      expect(fake.sdk.initiateCall).toHaveBeenCalledTimes(1);
      expect((fake.sdk.initiateCall.mock.calls[0] as unknown as [string, { type: string }])[1].type).toBe('audio');
      expect(chatInitiate).not.toHaveBeenCalled();
      expect(store.flow()).toBe('ringing');
      expect(store.getState().owner).toBe('b1');
      expect(service.showOutgoingCallScreen()).toBe(true);
    });

    it('places a video call', async () => {
      await service.initiateVideoCall();
      expect((fake.sdk.initiateCall.mock.calls[0] as unknown as [string, { type: string }])[1].type).toBe('video');
    });

    it('publishes ccOutgoingCall for the placed call, which has the message\'s id', async () => {
      await service.initiateAudioCall();
      expect(events.outgoing).toHaveLength(1);
      expect(events.outgoing[0].getId()).toBe(77);
      expect(events.outgoing[0]).toBe(service.activeCall());
    });

    it('does not publish ccOutgoingCall for a call the backend gave no message id', async () => {
      fake.sdk.initiateCall.mockImplementationOnce(async () => ({
        data: {
          sessionId: 's', messageId: '', conversationId: 'c', type: 'audio', status: 'initiated', initiatedAt: 1,
          session: fake.sessions[0].session, sender: 'me', receiver: 'you', receiverType: 'user',
        },
        error: null,
      }) as never);
      await service.initiateAudioCall();
      expect(events.outgoing).toHaveLength(0);
      expect(service.showOutgoingCallScreen()).toBe(true);
    });

    it('fails with CALLS_SDK_UNAVAILABLE on a Calls SDK without the ringing methods, with no Chat SDK fallback', async () => {
      const chatInitiate = vi.spyOn(CometChat, 'initiateCall');
      removeFakeCallsSdk();
      await expect(service.initiateAudioCall()).rejects.toMatchObject({ code: 'CALLS_SDK_UNAVAILABLE' });
      expect(chatInitiate).not.toHaveBeenCalled();
      expect(store.inProgress()).toBe(false);
      expect(service.buttonsDisabled()).toBe(false);
    });

    it('rejects with the Calls SDK\'s error so the button can report it, and frees the buttons', async () => {
      fake.sdk.initiateCall.mockResolvedValueOnce({
        data: null,
        error: { name: 'USER_NOT_LOGGED_IN', message: 'Nobody is logged in', timestamp: 1 },
      } as never);
      await expect(service.initiateAudioCall()).rejects.toMatchObject({ code: 'USER_NOT_LOGGED_IN' });
      expect(service.buttonsDisabled()).toBe(false);
    });

    it('disables the buttons while the call lasts and enables them when the ring ends', async () => {
      await service.initiateAudioCall();
      expect(service.buttonsDisabled()).toBe(true);
      fake.sessions[0].emit('onConnectionClosed');
      expect(service.buttonsDisabled()).toBe(false);
    });

    it('cancels through the Calls SDK, publishes ccCallRejected, and never touches the Chat SDK', async () => {
      const rejectCall = vi.spyOn(CometChat, 'rejectCall');
      await service.initiateAudioCall();
      const placed = service.activeCall()!;
      await service.cancelOutgoingCall();
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
      expect(rejectCall).not.toHaveBeenCalled();
      expect(events.rejected).toEqual([placed]);
      expect(service.buttonsDisabled()).toBe(false);
      expect(store.inProgress()).toBe(false);
    });

    it('a cancel still in flight does not wipe a call placed meanwhile', async () => {
      const first = fake.sessions[0];
      await service.initiateAudioCall();
      let finish: (value: unknown) => void = () => undefined;
      fake.sdk.endCall.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      const cancelling = service.cancelOutgoingCall();
      await Promise.resolve();
      await Promise.resolve();

      const second = createFakeSession();
      fake.sdk.initiateCall.mockImplementationOnce(async () => ({
        data: {
          sessionId: 'sess-2', messageId: '78', conversationId: 'c', type: 'audio', status: 'initiated',
          initiatedAt: 1, session: second.session, sender: 'me', receiver: 'you', receiverType: 'user',
        },
        error: null,
      }) as never);
      const placing = service.initiateAudioCall();
      first.emit('onConnectionClosed');
      await placing;
      finish({ data: undefined, error: null });
      await cancelling;

      expect(store.getState().activeCall?.getSessionId()).toBe('sess-2');
      expect(service.showOutgoingCallScreen()).toBe(true);
      expect(second.session.leave).not.toHaveBeenCalled();
    });

    it('ignores a rejection of another call while a ringing call is on, and resets for its own', async () => {
      await service.initiateAudioCall();
      CometChatCallEvents.ccCallRejected.next(createChatCall({ sessionId: 'someone-else' }));
      expect(store.inProgress()).toBe(true);
      CometChatCallEvents.ccCallRejected.next(service.activeCall()!);
      expect(store.inProgress()).toBe(false);
    });

    it('resets for a rejection while a call is still being placed only when it has no call yet', async () => {
      store.ringingCallPlacing('b1', {});
      CometChatCallEvents.ccCallRejected.next(createChatCall({ sessionId: 'earlier' }));
      expect(store.inProgress()).toBe(true);
    });

    it('keeps cancelOutgoingCall\'s public signature: the error callback is an internal method\'s', async () => {
      // A parameter of the public method would be new public API.
      expect(service.cancelOutgoingCall.length).toBe(0);
      await service.initiateAudioCall();
      fake.sdk.endCall.mockResolvedValueOnce({ data: null, error: { name: 'NETWORK', message: 'offline' } } as never);
      const onError = vi.fn();
      await (service.cancelOutgoingCall as unknown as (cb: unknown) => Promise<void>)(onError);
      expect(onError).not.toHaveBeenCalled();
    });

    it('passes a cancel error to the callback it is given', async () => {
      await service.initiateAudioCall();
      fake.sdk.endCall.mockResolvedValueOnce({ data: null, error: { name: 'NETWORK', message: 'offline' } } as never);
      const onError = vi.fn();
      await service.cancelPlacedCall(onError);
      expect(onError).toHaveBeenCalledTimes(1);
    });

    it('ignores the Chat SDK reporting the user\'s own call as incoming, so the buttons are not stuck', async () => {
      await service.initiateAudioCall();
      listener['onIncomingCallReceived'](createChatCall({ from: 'me', sessionId: 'sess-1' }));
      fake.sessions[0].emit('onConnectionClosed');
      expect(service.buttonsDisabled()).toBe(false);
    });

    it('knows the user\'s own call even before its own copy of the logged-in user is set', async () => {
      (service as any)._loggedInUser.set(null);
      listener['onIncomingCallReceived'](createChatCall({ from: 'me', sessionId: 'sess-1' }));
      expect(service.buttonsDisabled()).toBe(false);
    });

    it('ignores the user\'s own call placed from an older app, which only the own-call check catches', () => {
      // Not on the ringing flow, so the check for ringing-flow calls doesn't skip it.
      listener['onIncomingCallReceived'](createChatCall({ from: 'me', ringingFlow: false }));
      expect(service.buttonsDisabled()).toBe(false);
    });

    it('names the store\'s owner "call-buttons" when the placing component gave no name', async () => {
      service.setScreenOptions({});
      await service.initiateAudioCall();
      expect(store.getState().owner).toBe('call-buttons');
    });

    it('still disables the buttons for an older app\'s incoming call, until its cancel', () => {
      listener['onIncomingCallReceived'](createChatCall({ from: 'someone', ringingFlow: false }));
      expect(service.buttonsDisabled()).toBe(true);
      listener['onIncomingCallCancelled'](createChatCall({ from: 'someone', ringingFlow: false }));
      expect(service.buttonsDisabled()).toBe(false);
    });

    it('is disabled while a ringing-flow call rings here, and enabled once its ring ends', async () => {
      const call = createChatCall({ from: 'someone', sessionId: 'in-9' });
      // The Chat SDK's report alone doesn't disable them: no cancel would follow to undo it.
      listener['onIncomingCallReceived'](call);
      expect(service.buttonsDisabled()).toBe(false);

      const callee = TestBed.inject(RingingCalleeService);
      callee.watch(call, { onClosed: () => undefined });
      expect(service.buttonsDisabled()).toBe(true);

      await callee.dismiss(call);
      expect(service.buttonsDisabled()).toBe(false);
    });

    it('cancels a ringing call whose screens are gone', async () => {
      await service.initiateAudioCall();
      await service.endCallWithoutScreens();
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
      expect(store.inProgress()).toBe(false);
    });

    it('leaves an answered call whose screens are gone, and says it ended', async () => {
      const ended: CometChat.Call[] = [];
      subs.push(CometChatCallEvents.ccCallEnded.subscribe(c => ended.push(c)));
      await service.initiateAudioCall();
      listener['onOutgoingCallAccepted'](createChatCall({ sessionId: 'sess-1', from: 'you' }));
      expect(store.showOngoingCall()).toBe(true);

      await service.endCallWithoutScreens();

      expect(fake.sessions[0].session.leave).toHaveBeenCalled();
      expect(store.inProgress()).toBe(false);
      expect(ended.map(c => c.getSessionId())).toEqual(['sess-1']);
    });

    it('ignores a rejection of another call (a busy reply reaches every tab)', async () => {
      await service.initiateAudioCall();
      listener['onOutgoingCallRejected'](createChatCall({ sessionId: 'someone-elses' }));
      expect(store.showOutgoingCallScreen()).toBe(true);
    });

    it('closes on the rejection of this call (Connect legacy ringing on)', async () => {
      await service.initiateAudioCall();
      listener['onOutgoingCallRejected'](createChatCall({ sessionId: 'sess-1' }));
      expect(store.inProgress()).toBe(false);
    });

    it('moves to the ongoing screen on the Chat SDK\'s acceptance of this call, but not of another', async () => {
      await service.initiateAudioCall();
      listener['onOutgoingCallAccepted'](createChatCall({ sessionId: 'someone-elses', from: 'you' }));
      expect(store.showOutgoingCallScreen()).toBe(true);
      listener['onOutgoingCallAccepted'](createChatCall({ sessionId: 'sess-1', from: 'you' }));
      expect(store.showOngoingCall()).toBe(true);
      expect(store.flow()).toBe('ringing');
    });

    it('ignores the acceptance heard from the user\'s own tab', async () => {
      await service.initiateAudioCall();
      listener['onOutgoingCallAccepted'](createChatCall({ sessionId: 'sess-1', from: 'me' }));
      expect(store.showOutgoingCallScreen()).toBe(true);
    });

    it('does not let a ccOutgoingCall event disable the buttons for good', async () => {
      await service.initiateAudioCall();
      CometChatCallEvents.ccOutgoingCall.next(service.activeCall()!);
      fake.sessions[0].emit('onConnectionClosed');
      expect(service.buttonsDisabled()).toBe(false);
    });

    it('leaves a group meeting alone when the Chat SDK reports another call accepted or rejected', () => {
      service.joinMeeting('guid-1');
      listener['onOutgoingCallAccepted'](createChatCall({ sessionId: 'other', from: 'you' }));
      listener['onOutgoingCallRejected'](createChatCall({ sessionId: 'other' }));
      expect(store.showOngoingCall()).toBe(true);
      expect(store.callSessionId()).toBe('guid-1');
    });
  });
});
