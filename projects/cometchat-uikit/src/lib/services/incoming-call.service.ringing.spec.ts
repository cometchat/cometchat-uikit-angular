/**
 * IncomingCallService and the ringing flow (callee handover steps 1-11, minus the E2E): the Chat
 * SDK's CallListener still delivers the call; with a Calls SDK that has the ringing methods the
 * service prepares and watches it and answers through the call store; with an older Calls SDK the
 * Chat SDK answers it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { IncomingCallService } from './incoming-call.service';
import { CallStoreService } from './call-store.service';
import { CALLEE_RING_TIMEOUT_MS } from './ringing-callee.service';
import { STATUS_POLL_MS } from './ringing-call.service';
import { endRingingCallsForLogout } from './ringing-lifecycle';
import { CometChatCallEvents } from '../events/CometChatCallEvents';
import { CometChatUIEvents } from '../events/CometChatUIEvents';
import { CometChatSoundManager } from '../resources/CometChatSoundManager/CometChatSoundManager';
import {
  createChatCall,
  createFakeSession,
  installFakeCallsSdk,
  installRingingApp,
  removeFakeCallsSdk,
  removeRingingApp,
  stubCallStatus,
} from '../testing/ringing-fakes';
import { _setCallsSDKForTesting } from '../CometChatCalls';

type Listener = Record<string, (call?: CometChat.Call) => void>;

describe('IncomingCallService and the ringing flow', () => {
  let service: IncomingCallService;
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;
  let status: ReturnType<typeof stubCallStatus>;
  let listener: Listener;
  let play: ReturnType<typeof vi.spyOn>;
  let pause: ReturnType<typeof vi.spyOn>;
  const settle = () => vi.advanceTimersByTimeAsync(0);

  async function setUp(ringingSdk: boolean) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    TestBed.resetTestingModule();
    installRingingApp();
    fake = installFakeCallsSdk();
    // A Calls SDK before 5.1, which has no ringing methods.
    if (!ringingSdk) _setCallsSDKForTesting({ ...fake.sdk, initiateCall: undefined, connect: undefined });
    status = stubCallStatus('initiated');
    play = vi.spyOn(CometChatSoundManager, 'play').mockImplementation(() => undefined);
    pause = vi.spyOn(CometChatSoundManager, 'pause').mockImplementation(() => undefined);
    vi.spyOn(CometChat, 'addCallListener').mockImplementation(((_id: string, l: unknown) => {
      listener = l as Listener;
    }) as never);
    vi.spyOn(CometChat, 'removeCallListener').mockImplementation(() => undefined as never);
    store = TestBed.inject(CallStoreService);
    service = TestBed.inject(IncomingCallService);
  }

  afterEach(() => {
    service.ngOnDestroy();
    store.reset();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();
  });

  describe('with the Calls SDK\'s ringing methods', () => {
    beforeEach(() => setUp(true));

    describe('hearing the call', () => {
      it('shows the card, plays the ring tone and prepares the session while it rings', async () => {
        const call = createChatCall({ sessionId: 'in-1' });
        listener['onIncomingCallReceived'](call);
        await settle();
        expect(service.incomingCall()).toBe(call);
        expect(play).toHaveBeenCalledWith('incomingCall', null);
        expect(fake.sdk.connect).toHaveBeenCalledTimes(1);
        expect(fake.sdk.connect.mock.calls[0][0]).toBe('in-1');
      });

      it('ignores the user\'s own call', async () => {
        listener['onIncomingCallReceived'](createChatCall({ from: 'me' }));
        await settle();
        expect(service.incomingCall()).toBeNull();
        expect(fake.sdk.connect).not.toHaveBeenCalled();
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
      });

      it('ignores a call that is older than the ring time', async () => {
        listener['onIncomingCallReceived'](
          createChatCall({ initiatedAt: Math.floor(Date.now() / 1000) - 90 })
        );
        await settle();
        expect(service.incomingCall()).toBeNull();
        expect(fake.sdk.connect).not.toHaveBeenCalled();
      });

      it('uses the app\'s call settings when it prepares the session', async () => {
        TestBed.resetTestingModule();
        const { COMETCHAT_GLOBAL_CONFIG } = await import('./global-config.service');
        TestBed.configureTestingModule({
          providers: [{ provide: COMETCHAT_GLOBAL_CONFIG, useValue: { callSettingsBuilder: { startAudioMuted: true } } }],
        });
        store = TestBed.inject(CallStoreService);
        service = TestBed.inject(IncomingCallService);
        listener['onIncomingCallReceived'](createChatCall());
        await settle();
        expect((fake.sdk.connect.mock.calls[0] as unknown as [string, Record<string, unknown>])[1]).toMatchObject({
          startAudioMuted: true,
          isPeerCall: true,
        });
      });
    });

    describe('busy', () => {
      it('answers a 1:1 call that arrives during a call busy, and never shows it', async () => {
        store.groupCallStarted({ sessionId: 'g', isGroupAudioCall: false, owner: 'x', screenOptions: {} });
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'second' }));
        await settle();
        expect(fake.sdk.endCall).toHaveBeenCalledWith('second', 'busy');
        expect(service.incomingCall()).toBeNull();
        expect(fake.sdk.connect).not.toHaveBeenCalled();
        expect(play).not.toHaveBeenCalled();
      });

      it('answers busy while the Calls SDK holds a session an app joined directly', async () => {
        const direct = createFakeSession({ sessionId: 'app-joined' }).session;
        (fake.sdk as unknown as { getActiveSession: () => unknown }).getActiveSession = vi.fn(() => direct);
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'second' }));
        await settle();
        expect(fake.sdk.endCall).toHaveBeenCalledWith('second', 'busy');
        expect(service.incomingCall()).toBeNull();
        expect(fake.sdk.connect).not.toHaveBeenCalled();
      });

      it('answers busy while the user\'s own call is ringing', async () => {
        store.outgoingCallPlaced({ call: createChatCall({ sessionId: 'mine', from: 'me' }), owner: 'b', screenOptions: {} });
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'second' }));
        await settle();
        expect(fake.sdk.endCall).toHaveBeenCalledWith('second', 'busy');
      });

      it('answers a second call busy while a card rings, and the first keeps ringing', async () => {
        const first = createChatCall({ sessionId: 'first' });
        listener['onIncomingCallReceived'](first);
        await settle();
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'second', from: 'someone-else' }));
        await settle();
        expect(fake.sdk.endCall).toHaveBeenCalledWith('second', 'busy');
        expect(service.incomingCall()).toBe(first);
      });

      it('rings for a call its caller places again at once, before the cancel shows here', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'first' }));
        await settle();
        play.mockClear();
        const again = createChatCall({ sessionId: 'again' });
        listener['onIncomingCallReceived'](again);
        await settle();
        expect(fake.sdk.endCall).not.toHaveBeenCalledWith('again', 'busy');
        expect(service.incomingCall()).toBe(again);
        expect(play).toHaveBeenCalledTimes(1);
      });

      it('does nothing for a group ring while busy', async () => {
        store.groupCallStarted({ sessionId: 'g', isGroupAudioCall: false, owner: 'x', screenOptions: {} });
        listener['onIncomingCallReceived'](createChatCall({ receiverType: 'group' }));
        await settle();
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
        expect(service.incomingCall()).toBeNull();
      });
    });

    describe('events and late closes', () => {
      it('does not mark a ringing-flow outgoing call active: the call store knows when it ends', () => {
        const mine = createChatCall({ sessionId: 'mine', from: 'me' });
        store.outgoingCallPlaced({ call: mine, owner: 'b', screenOptions: {}, flow: 'ringing' });
        CometChatCallEvents.ccOutgoingCall.next(mine);
        expect(service.activeCall()).toBeNull();
      });

      it('leaves the card alone when a close arrives for a call that is not the one shown', async () => {
        const watch = vi.spyOn((service as any).callee, 'watch');
        const shown = createChatCall({ sessionId: 'shown' });
        listener['onIncomingCallReceived'](shown);
        await settle();
        const options = watch.mock.calls[0][1] as { onClosed: (call: CometChat.Call) => void };
        options.onClosed(createChatCall({ sessionId: 'an-older-call' }));
        expect(service.incomingCall()).toBe(shown);
        options.onClosed(shown);
        expect(service.incomingCall()).toBeNull();
      });
    });

    describe('logout', () => {
      it('stops the call that rings locally: leaves the prepared session and sends nothing', async () => {
        const events: CometChat.Call[] = [];
        const sub = CometChatCallEvents.ccCallRejected.subscribe(call => events.push(call));
        const call = createChatCall({ sessionId: 'in-9' });
        listener['onIncomingCallReceived'](call);
        await settle();
        pause.mockClear();

        await endRingingCallsForLogout();

        // The user's other devices may still answer: the caller is not told it was declined.
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
        expect(fake.sessions[0].session.leave).toHaveBeenCalledTimes(1);
        expect(service.incomingCall()).toBeNull();
        expect(pause).toHaveBeenCalled();
        expect(events).toEqual([]);
        sub.unsubscribe();
      });

      it('stops watching the ring it stopped', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-9' }));
        await settle();
        await endRingingCallsForLogout();
        status.fetch.mockClear();
        await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 2);
        expect(status.fetch).not.toHaveBeenCalled();
      });

      it('stops a group ring from another app locally too: nothing is sent', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'g-9', receiverType: 'group' }));
        await settle();
        await endRingingCallsForLogout();
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
        expect(fake.sessions[0].session.leave).toHaveBeenCalledTimes(1);
        expect(service.incomingCall()).toBeNull();
      });

      describe('after a call answered on the ringing flow', () => {
        async function answerThenLogOut(): Promise<void> {
          listener['onIncomingCallReceived'](createChatCall({ sessionId: 'answered-1' }));
          await settle();
          await service.acceptCall('answered-1');
          expect(service.activeCall()?.getSessionId()).toBe('answered-1');
          await endRingingCallsForLogout();
          expect(store.inProgress()).toBe(false);
        }

        it('lets go of the call, so the next user\'s 1:1 call is not answered busy', async () => {
          await answerThenLogOut();
          expect(service.activeCall()).toBeNull();

          // Logged in again.
          installRingingApp();
          fake.sdk.endCall.mockClear();
          const next = createChatCall({ sessionId: 'next-1' });
          listener['onIncomingCallReceived'](next);
          await settle();

          expect(fake.sdk.endCall).not.toHaveBeenCalled();
          expect(service.incomingCall()).toBe(next);
        });

        it('lets go of the call, so a group ring that follows is shown', async () => {
          await answerThenLogOut();
          installRingingApp();
          const group = createChatCall({ sessionId: 'next-g', receiverType: 'group' });
          listener['onIncomingCallReceived'](group);
          await settle();
          expect(service.incomingCall()).toBe(group);
        });

        it('lets go of the call when the call store drops it without a call event', async () => {
          listener['onIncomingCallReceived'](createChatCall({ sessionId: 'answered-2' }));
          await settle();
          await service.acceptCall('answered-2');
          store.reset();
          expect(service.activeCall()).toBeNull();
        });
      });

      it('does nothing when no call rings', async () => {
        await endRingingCallsForLogout();
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
      });

      it('does nothing once the service is destroyed', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-10' }));
        await settle();
        service.ngOnDestroy();
        await endRingingCallsForLogout();
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
      });
    });

    describe('the caller giving up', () => {
      it('closes the card and stops the ring tone within 3 seconds of a cancel', async () => {
        listener['onIncomingCallReceived'](createChatCall());
        await settle();
        status.set('cancelled');
        pause.mockClear();
        await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
        expect(service.incomingCall()).toBeNull();
        expect(pause).toHaveBeenCalled();
      });

      it("refuses an accept just after the cancel, which only the status shows: the card closes and nothing joins", async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'gone-1' }));
        await settle();
        status.set('cancelled');
        await expect(service.acceptCall('gone-1')).rejects.toMatchObject({ code: 'CALL_NOT_RINGING' });
        expect(service.incomingCall()).toBeNull();
        expect(service.activeCall()).toBeNull();
        expect(store.inProgress()).toBe(false);
      });

      it('closes the card when the prepared session closes', async () => {
        listener['onIncomingCallReceived'](createChatCall());
        await settle();
        fake.sessions[0].emit('onConnectionClosed');
        expect(service.incomingCall()).toBeNull();
      });

      it('closes the card after 60 seconds', async () => {
        listener['onIncomingCallReceived'](createChatCall());
        await vi.advanceTimersByTimeAsync(CALLEE_RING_TIMEOUT_MS - 1);
        expect(service.incomingCall()).not.toBeNull();
        await vi.advanceTimersByTimeAsync(1);
        expect(service.incomingCall()).toBeNull();
      });

      it('leaves a newer card alone when an older call\'s ring closes late', async () => {
        const first = createChatCall({ sessionId: 'first' });
        listener['onIncomingCallReceived'](first);
        await settle();
        status.set('cancelled');
        await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
        expect(service.incomingCall()).toBeNull();
        const second = createChatCall({ sessionId: 'second' });
        status.set('initiated');
        listener['onIncomingCallReceived'](second);
        await settle();
        expect(service.incomingCall()).toBe(second);
      });

      it('closes on the Chat SDK\'s cancel (Connect legacy ringing on) and leaves the session', async () => {
        const call = createChatCall({ sessionId: 'in-1' });
        listener['onIncomingCallReceived'](call);
        await settle();
        listener['onIncomingCallCancelled'](createChatCall({ sessionId: 'in-1' }));
        await settle();
        expect(service.incomingCall()).toBeNull();
        expect(fake.sessions[0].session.leave).toHaveBeenCalled();
      });
    });

    describe('answering', () => {
      it('moves the call to the call store with its prepared session, and publishes the ui events', async () => {
        const call = createChatCall({ sessionId: 'in-1' });
        listener['onIncomingCallReceived'](call);
        await settle();
        const accepted: CometChat.Call[] = [];
        const shown: unknown[] = [];
        const s1 = CometChatCallEvents.ccCallAccepted.subscribe(c => accepted.push(c));
        const s2 = CometChatUIEvents.ccShowOngoingCall.subscribe(e => shown.push(e));
        pause.mockClear();

        const result = await service.acceptCall('in-1');

        expect(result).toBe(call);
        expect(store.getState()).toMatchObject({ flow: 'ringing', direction: 'incoming', showOngoingCall: true, callSessionId: 'in-1' });
        expect(store.session()).toBe(fake.sessions[0].session);
        expect(accepted).toEqual([call]);
        expect(shown).toEqual([{ child: call }]);
        expect(service.incomingCall()).toBeNull();
        expect(service.activeCall()).toBe(call);
        expect(pause).toHaveBeenCalled();
        s1.unsubscribe();
        s2.unsubscribe();
      });

      it('a second click while the answer is working answers nothing twice', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-1' }));
        await settle();
        const accepted: CometChat.Call[] = [];
        const sub = CometChatCallEvents.ccCallAccepted.subscribe(c => accepted.push(c));
        const first = service.acceptCall('in-1');
        const second = service.acceptCall('in-1');
        await Promise.all([first, second]);
        expect(accepted).toHaveLength(1);
        expect(fake.sdk.connect).toHaveBeenCalledTimes(1);
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
        sub.unsubscribe();
      });

      it('a decline while the answer is working does not end the call it is answering', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-1' }));
        await settle();
        const answering = service.acceptCall('in-1');
        await service.declineCall('in-1');
        await answering;
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
        expect(store.getState()).toMatchObject({ showOngoingCall: true, callSessionId: 'in-1' });
      });

      it('answers again after a failed answer, since the guard is released', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-1' }));
        await settle();
        const answer = vi.spyOn((service as any).callee, 'answer');
        answer.mockRejectedValueOnce(new Error('network'));
        await expect(service.acceptCall('in-1')).rejects.toThrow('network');
        await expect(service.acceptCall('in-1')).resolves.toBeTruthy();
      });

      it('does not use the Chat SDK to accept', async () => {
        const chatAccept = vi.spyOn(CometChat, 'acceptCall');
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-1' }));
        await settle();
        await service.acceptCall('in-1');
        expect(chatAccept).not.toHaveBeenCalled();
      });

      it('passes the card\'s error callback to the ongoing screen\'s options', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-1' }));
        await settle();
        const onError = vi.fn();
        service.setRingingScreenOptions({ onError });
        await service.acceptCall('in-1');
        expect(store.getState().screenOptions.onError).toBe(onError);
      });

      it('refuses a call that is not ringing', async () => {
        await expect(service.acceptCall('nope')).rejects.toMatchObject({ code: 'CALL_NOT_RINGING' });
        expect(store.inProgress()).toBe(false);
      });

      it('answers a second call busy after the first was answered (it is in a call now)', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-1' }));
        await settle();
        await service.acceptCall('in-1');
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-2' }));
        await settle();
        expect(fake.sdk.endCall).toHaveBeenCalledWith('in-2', 'busy');
      });
    });

    describe('declining', () => {
      it('ends a 1:1 call as rejected with the Calls SDK, publishes ccCallRejected and closes the card', async () => {
        const call = createChatCall({ sessionId: 'in-1' });
        listener['onIncomingCallReceived'](call);
        await settle();
        const rejected: CometChat.Call[] = [];
        const sub = CometChatCallEvents.ccCallRejected.subscribe(c => rejected.push(c));
        const chatReject = vi.spyOn(CometChat, 'rejectCall');

        await service.declineCall('in-1');

        expect(fake.sdk.endCall).toHaveBeenCalledWith('in-1', 'rejected');
        expect(chatReject).not.toHaveBeenCalled();
        expect(rejected).toEqual([call]);
        expect(service.incomingCall()).toBeNull();
        sub.unsubscribe();
      });

      it('a second decline while the first is working sends one endCall', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-1' }));
        await settle();
        await Promise.all([service.declineCall('in-1'), service.declineCall('in-1')]);
        expect(fake.sdk.endCall).toHaveBeenCalledTimes(1);
      });

      it('rejects with the SDK\'s error, after closing the card', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-1' }));
        await settle();
        fake.sdk.endCall.mockResolvedValueOnce({ data: null, error: { name: 'NETWORK', message: 'offline' } } as never);
        await expect(service.declineCall('in-1')).rejects.toMatchObject({ code: 'NETWORK' });
        expect(service.incomingCall()).toBeNull();
      });

      it('declines a group ring from another app locally: nothing is sent, the session is left', async () => {
        listener['onIncomingCallReceived'](createChatCall({ sessionId: 'g-1', receiverType: 'group' }));
        await settle();
        expect(fake.sdk.connect.mock.calls[0][1]).toMatchObject({ isPeerCall: false });
        await service.declineCall('g-1');
        await settle();
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
        expect(fake.sessions[0].session.leave).toHaveBeenCalled();
        expect(service.incomingCall()).toBeNull();
      });

      it('does nothing for a call that is not ringing', async () => {
        await service.declineCall('nope');
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
      });
    });

    describe('custom handlers', () => {
      it('after a custom decline the kit leaves the prepared session and stops watching', async () => {
        const call = createChatCall({ sessionId: 'in-1' });
        listener['onIncomingCallReceived'](call);
        await settle();
        await service.releaseRingingCall(call);
        expect(fake.sessions[0].session.leave).toHaveBeenCalledTimes(1);
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
        status.fetch.mockClear();
        await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 2);
        expect(status.fetch).not.toHaveBeenCalled();
      });

      it('after a custom accept the prepared session is kept for the app to join', async () => {
        const call = createChatCall({ sessionId: 'in-1' });
        listener['onIncomingCallReceived'](call);
        await settle();
        await service.handOverRingingCall(call);
        await settle();
        expect(fake.sessions[0].session.leave).not.toHaveBeenCalled();
        expect(store.inProgress()).toBe(false);
      });
    });

    it('still reacts to the Chat SDK\'s own outgoing-call events by stopping the ring tone', () => {
      pause.mockClear();
      listener['onOutgoingCallAccepted'](createChatCall());
      expect(pause).toHaveBeenCalled();
    });

    it('stops watching when the service is destroyed', async () => {
      listener['onIncomingCallReceived'](createChatCall());
      await settle();
      service.ngOnDestroy();
      status.fetch.mockClear();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 2);
      expect(status.fetch).not.toHaveBeenCalled();
    });
  });

  describe('with a Calls SDK before 5.1, which has no ringing methods', () => {
    beforeEach(() => setUp(false));

    it('rings from the Chat SDK\'s call alone: no connect, no polling, no timer', async () => {
      const call = createChatCall({ sessionId: 'legacy-1' });
      listener['onIncomingCallReceived'](call);
      await vi.advanceTimersByTimeAsync(CALLEE_RING_TIMEOUT_MS * 2);
      expect(service.incomingCall()).toBe(call);
      expect(fake.sdk.connect).not.toHaveBeenCalled();
      expect(status.fetch).not.toHaveBeenCalled();
    });

    it('does not filter the user\'s own call', () => {
      const own = createChatCall({ from: 'me' });
      listener['onIncomingCallReceived'](own);
      expect(service.incomingCall()).toBe(own);
    });

    it('accepts and declines with the Chat SDK', async () => {
      const accepted = createChatCall({ sessionId: 'legacy-1' });
      const chatAccept = vi.spyOn(CometChat, 'acceptCall').mockResolvedValue(accepted);
      const chatReject = vi.spyOn(CometChat, 'rejectCall').mockResolvedValue(accepted);
      listener['onIncomingCallReceived'](createChatCall({ sessionId: 'legacy-1' }));
      await service.acceptCall('legacy-1');
      expect(chatAccept).toHaveBeenCalledWith('legacy-1');
      expect(store.inProgress()).toBe(false);
      await service.declineCall('legacy-1');
      expect(chatReject).toHaveBeenCalledWith('legacy-1', 'rejected');
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
    });

    it('answers busy with the Chat SDK while a call is active', () => {
      const chatReject = vi.spyOn(CometChat, 'rejectCall').mockResolvedValue(createChatCall());
      listener['onIncomingCallReceived'](createChatCall({ sessionId: 'a' }));
      listener['onIncomingCallReceived'](createChatCall({ sessionId: 'b' }));
      expect(chatReject).toHaveBeenCalledWith('b', 'busy');
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
    });

    it('the custom-handler hooks do nothing', async () => {
      const call = createChatCall();
      await service.handOverRingingCall(call);
      await service.releaseRingingCall(call);
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
    });
  });
});
