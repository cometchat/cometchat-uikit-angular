/**
 * When the ringing flow tells the lists that a call ended (so they fetch its messages): after the
 * SDK has answered an endCall, when the session is left or its connection closes, and when the
 * call's status reads final.
 */
import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { IncomingCallService } from './incoming-call.service';
import { CallStoreService } from './call-store.service';
import { RingingCallService, STATUS_POLL_MS, currentRingingContext } from './ringing-call.service';
import { CALLEE_RING_TIMEOUT_MS } from './ringing-callee.service';
import { onRingingCallEnded, resetCallEndAnnouncements } from './ringing-call-end';
import { endRingingCallsForLogout } from './ringing-lifecycle';
import { CometChatSoundManager } from '../resources/CometChatSoundManager/CometChatSoundManager';
import {
  createChatCall,
  installFakeCallsSdk,
  installRingingApp,
  removeFakeCallsSdk,
  removeRingingApp,
  stubCallStatus,
} from '../testing/ringing-fakes';

type Listener = Record<string, (call?: CometChat.Call) => void>;

function receiver(uid = 'you'): CometChat.User {
  const user = new CometChat.User(uid);
  user.setName(uid);
  return user;
}

describe('telling the lists that a ringing-flow call ended', () => {
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;
  let status: ReturnType<typeof stubCallStatus>;
  let ended: Mock<(call: CometChat.Call) => void>;
  let off: () => void;
  const settle = () => vi.advanceTimersByTimeAsync(0);

  async function setUp() {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    TestBed.resetTestingModule();
    resetCallEndAnnouncements();
    installRingingApp();
    fake = installFakeCallsSdk();
    status = stubCallStatus('initiated');
    vi.spyOn(CometChatSoundManager, 'play').mockImplementation(() => undefined);
    vi.spyOn(CometChatSoundManager, 'pause').mockImplementation(() => undefined);
    store = TestBed.inject(CallStoreService);
    ended = vi.fn<(call: CometChat.Call) => void>();
    off = onRingingCallEnded(ended);
  }

  afterEach(() => {
    off();
    store.reset();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();
  });

  describe('the caller', () => {
    let service: RingingCallService;
    const place = () =>
      service.placeRingingCall({
        receiver: receiver(),
        type: 'video',
        owner: 'b1',
        screenOptions: {},
        context: currentRingingContext(),
      });

    beforeEach(async () => {
      await setUp();
      service = TestBed.inject(RingingCallService);
    });

    it('tells once the SDK has answered a cancel, not before', async () => {
      await place();
      let answer: () => void = () => undefined;
      fake.sdk.endCall.mockImplementationOnce(
        () => new Promise(resolve => (answer = () => resolve({ data: undefined, error: null })))
      );
      const cancelling = service.endRingingCall('cancelled');
      await settle();
      // The screen is closed, the SDK has not answered.
      expect(store.inProgress()).toBe(false);
      expect(ended).not.toHaveBeenCalled();
      answer();
      await cancelling;
      expect(ended).toHaveBeenCalledTimes(1);
      expect(ended.mock.calls[0][0].getSessionId()).toBe('sess-1');
    });

    it('tells when the SDK refused the cancel, too: the call may still have been written', async () => {
      await place();
      fake.sdk.endCall.mockResolvedValueOnce({ data: null, error: { name: 'NETWORK', message: 'offline' } } as never);
      await service.endRingingCall('cancelled');
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it('tells when the ring out ends it as unanswered', async () => {
      await place();
      await vi.advanceTimersByTimeAsync(45_000);
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'unanswered');
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it.each(['rejected', 'busy', 'cancelled', 'unanswered', 'ended'])(
      'tells when the call\'s status reads the final %s',
      async finalStatus => {
        await place();
        status.set(finalStatus);
        await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
        expect(ended).toHaveBeenCalledTimes(1);
      }
    );

    it('tells when the prepared session closes before anyone joined, once the call is ended', async () => {
      await place();
      fake.sessions[0].emit('onConnectionClosed');
      expect(ended).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(0);
      expect(fake.sdk.endCall).toHaveBeenCalledWith(expect.any(String), 'unanswered');
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it('tells when the answered call is over: its session left or closed', async () => {
      await place();
      fake.sessions[0].emit('onParticipantJoined', { uid: 'you' });
      expect(store.getState().showOngoingCall).toBe(true);
      expect(ended).not.toHaveBeenCalled();
      store.reset();
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it('tells an answered call that was joined without a prepared session, too', async () => {
      fake.sdk.initiateCall.mockImplementationOnce(async (receiverUid: string) => ({
        data: {
          sessionId: 'sess-1',
          messageId: '77',
          conversationId: `me_user_${receiverUid}`,
          type: 'video',
          status: 'initiated',
          initiatedAt: Math.floor(Date.now() / 1000),
        },
        error: null,
      }));
      await place();
      store.outgoingCallAccepted('sess-1');
      store.reset();
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it('tells a call once, however many ways it is heard ending', async () => {
      await place();
      status.set('cancelled');
      fake.sessions[0].emit('onConnectionClosed');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(ended).toHaveBeenCalledTimes(1);
    });
  });

  describe('the callee', () => {
    let incoming: IncomingCallService;
    let listener: Listener;

    beforeEach(async () => {
      await setUp();
      vi.spyOn(CometChat, 'addCallListener').mockImplementation(((_id: string, l: unknown) => {
        listener = l as Listener;
      }) as never);
      vi.spyOn(CometChat, 'removeCallListener').mockImplementation(() => undefined as never);
      incoming = TestBed.inject(IncomingCallService);
    });

    afterEach(() => incoming.ngOnDestroy());

    async function ring(sessionId = 'in-1', receiverType = 'user') {
      listener['onIncomingCallReceived'](createChatCall({ sessionId, receiverType }));
      await settle();
    }

    it('tells once the SDK has answered a decline', async () => {
      await ring();
      let answer: () => void = () => undefined;
      fake.sdk.endCall.mockImplementationOnce(
        () => new Promise(resolve => (answer = () => resolve({ data: undefined, error: null })))
      );
      const declining = incoming.declineCall('in-1');
      await settle();
      expect(ended).not.toHaveBeenCalled();
      answer();
      await declining;
      expect(ended).toHaveBeenCalledTimes(1);
      expect(ended.mock.calls[0][0].getSessionId()).toBe('in-1');
    });

    it.each(['cancelled', 'unanswered', 'rejected'])('tells when the caller gave up (status %s)', async finalStatus => {
      await ring();
      status.set(finalStatus);
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(incoming.incomingCall()).toBeNull();
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it('tells when the prepared session closes while it rings', async () => {
      await ring();
      fake.sessions[0].emit('onConnectionClosed');
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it('tells when the ring times out', async () => {
      await ring();
      await vi.advanceTimersByTimeAsync(CALLEE_RING_TIMEOUT_MS);
      expect(incoming.incomingCall()).toBeNull();
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it('tells when the answered call is over', async () => {
      await ring();
      await incoming.acceptCall('in-1');
      expect(ended).not.toHaveBeenCalled();
      store.reset();
      expect(ended).toHaveBeenCalledTimes(1);
      expect(ended.mock.calls[0][0].getSessionId()).toBe('in-1');
    });

    it('tells nothing when it was answered on another tab, which owns the call now', async () => {
      await ring();
      status.set('ongoing');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(incoming.incomingCall()).toBeNull();
      expect(ended).not.toHaveBeenCalled();
    });

    it('tells nothing for a group ring declined here: no call message is written for it', async () => {
      await ring('g-1', 'group');
      await incoming.declineCall('g-1');
      expect(ended).not.toHaveBeenCalled();
    });

    it('tells nothing when a logout stops the ring', async () => {
      await ring();
      await endRingingCallsForLogout();
      expect(ended).not.toHaveBeenCalled();
    });
  });
});
