/**
 * RingingCalleeService tests: the callee's side of the Calls SDK 5.1 ringing flow (handover steps
 * 1-7, 9 and 10). The Calls SDK, its prepared sessions and the call-status endpoint are fakes.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import {
  ANSWER_PREPARE_WAIT_MS,
  ANSWER_STATUS_WAIT_MS,
  CALLEE_RING_TIMEOUT_MS,
  CALLER_JOIN_WAIT_MS,
  RingingCalleeService,
} from './ringing-callee.service';
import { STATUS_POLL_MS } from './ringing-call.service';
import { CallStoreService } from './call-store.service';
import { trackRingingSessionId } from './ringing-sessions';
import { onRingingCallEnded, resetCallEndAnnouncements } from './ringing-call-end';
import {
  createChatCall,
  createFakeSession,
  installFakeCallsSdk,
  installRingingApp,
  removeFakeCallsSdk,
  removeRingingApp,
  stubCallStatus,
  type FakeSession,
} from '../testing/ringing-fakes';

describe('RingingCalleeService', () => {
  let service: RingingCalleeService;
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;
  let status: ReturnType<typeof stubCallStatus>;
  let prepared: FakeSession;
  let onClosed: ReturnType<typeof vi.fn>;

  const watch = (call = createChatCall(), callSettings?: unknown) =>
    service.watch(call, { callSettings, onClosed: onClosed as never });
  /** Lets the prepare (connect) settle. */
  const settle = () => vi.advanceTimersByTimeAsync(0);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    TestBed.resetTestingModule();
    installRingingApp();
    prepared = createFakeSession();
    fake = installFakeCallsSdk({ sessions: [prepared] });
    status = stubCallStatus('initiated');
    store = TestBed.inject(CallStoreService);
    service = TestBed.inject(RingingCalleeService);
    onClosed = vi.fn();
  });

  afterEach(() => {
    service.stopWatching();
    store.reset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();
  });

  describe('which calls ring', () => {
    it('is on only while the Calls SDK has the ringing methods (5.1 or later)', () => {
      expect(service.isEnabled()).toBe(true);
      removeFakeCallsSdk();
      expect(service.isEnabled()).toBe(false);
      installFakeCallsSdk({ sessions: [prepared] });
      expect(service.isEnabled()).toBe(true);
    });

    it('rings for somebody else\'s fresh 1:1 call', () => {
      expect(service.decide(createChatCall(), false)).toBe('ring');
    });

    it('ignores the user\'s own call, which the Chat SDK also reports as incoming', () => {
      expect(service.decide(createChatCall({ from: 'me' }), false)).toBe('ignore');
    });

    it('ignores an initiated that is older than the ring time (it can arrive late after a reconnect)', () => {
      const now = Date.now();
      const old = createChatCall({ initiatedAt: Math.floor(now / 1000) - 61 });
      const edge = createChatCall({ initiatedAt: Math.floor(now / 1000) - 60 });
      const fresh = createChatCall({ initiatedAt: Math.floor(now / 1000) - 59 });
      expect(service.decide(old, false, now)).toBe('ignore');
      expect(service.decide(edge, false, now)).toBe('ignore');
      expect(service.decide(fresh, false, now)).toBe('ring');
    });

    it('rings for a call with no initiatedAt', () => {
      const call = createChatCall();
      call.setInitiatedAt(0);
      expect(service.decide(call, false)).toBe('ring');
    });

    it('answers a 1:1 call busy while another card rings, or a call is in progress', () => {
      expect(service.decide(createChatCall(), true)).toBe('busy');
      store.groupCallStarted({ sessionId: 'g', isGroupAudioCall: false, owner: 'x', screenOptions: {} });
      expect(service.decide(createChatCall(), false)).toBe('busy');
    });

    it('also answers busy during a ringing-flow call that is still being placed', () => {
      store.ringingCallPlacing('b1', {});
      expect(service.decide(createChatCall(), false)).toBe('busy');
    });

    it('does nothing for a group ring while busy: no card, no busy reply', () => {
      store.groupCallStarted({ sessionId: 'g', isGroupAudioCall: false, owner: 'x', screenOptions: {} });
      expect(service.decide(createChatCall({ receiverType: 'group' }), false)).toBe('ignore');
      expect(service.decide(createChatCall({ receiverType: 'group' }), true)).toBe('ignore');
    });

    it('rings for a group call from another app when idle', () => {
      expect(service.decide(createChatCall({ receiverType: 'group' }), false)).toBe('ring');
    });

    describe('a session the Calls SDK joined directly', () => {
      const live = (sessionId: string, active = true) => {
        const session = createFakeSession({ sessionId, active }).session;
        (fake.sdk as unknown as { getActiveSession: () => unknown }).getActiveSession = vi.fn(() => session);
        return session;
      };

      it('answers a 1:1 call busy, though nothing in the call store is in progress', () => {
        live('app-joined');
        expect(store.inProgress()).toBe(false);
        expect(service.decide(createChatCall(), false)).toBe('busy');
      });

      it('drops a group ring quietly', () => {
        live('app-joined');
        expect(service.decide(createChatCall({ receiverType: 'group' }), false)).toBe('ignore');
      });

      it('does not count a session that is no longer live', () => {
        live('app-joined', false);
        expect(service.decide(createChatCall(), false)).toBe('ring');
      });

      it('does not count a ringing-flow call\'s own session, which stays live a moment after the call ended', async () => {
        // A call that rang here, then ended.
        watch(createChatCall({ sessionId: 'earlier' }));
        await settle();
        service.stopWatching();
        live('earlier');
        expect(service.decide(createChatCall({ sessionId: 'next' }), false)).toBe('ring');
      });

      it('does not count a session the caller placed here', async () => {
        const sessions = [createFakeSession({ sessionId: 'sess-1' })];
        (fake.sdk as unknown as { getActiveSession: () => unknown }).getActiveSession = vi.fn(() => sessions[0].session);
        trackRingingSessionId('sess-1');
        expect(service.decide(createChatCall({ sessionId: 'next' }), false)).toBe('ring');
      });

      it('with no Calls SDK method to read it, the user is not busy', () => {
        expect(service.decide(createChatCall(), false)).toBe('ring');
      });
    });

    it('replies busy with the Calls SDK', async () => {
      await service.replyBusy(createChatCall({ sessionId: 'x1' }));
      expect(fake.sdk.endCall).toHaveBeenCalledWith('x1', 'busy');
    });

    it('has the lists fetch how a call answered busy went, as after a decline', async () => {
      resetCallEndAnnouncements();
      const ended: string[] = [];
      const off = onRingingCallEnded(call => ended.push(call.getSessionId()));
      try {
        await service.replyBusy(createChatCall({ sessionId: 'busy-1' }));
      } finally {
        off();
      }
      expect(ended).toEqual(['busy-1']);
    });

    describe('a call this tab already knows', () => {
      it("ignores this tab's own call when its user is out of date, instead of answering it busy", () => {
        // Another tab logged in as someone else, so the Chat SDK reports the call this tab placed
        // as the new user's, and the own-call check misses it.
        const placed = createChatCall({ sessionId: 'out-1', from: 'new-user' });
        store.outgoingCallPlaced({ call: placed, owner: 'b1', screenOptions: {}, flow: 'ringing', session: null });
        expect(service.decide(createChatCall({ sessionId: 'out-1', from: 'new-user' }), false)).toBe('ignore');
        // Any other 1:1 call still gets the busy reply.
        expect(service.decide(createChatCall({ sessionId: 'other' }), false)).toBe('busy');
      });

      it('ignores a second report of the call ringing here, instead of answering it busy', () => {
        watch(createChatCall({ sessionId: 'in-1' }));
        expect(service.decide(createChatCall({ sessionId: 'in-1' }), true)).toBe('ignore');
        expect(service.decide(createChatCall({ sessionId: 'other' }), true)).toBe('busy');
      });

      it('ignores the call this tab is in', () => {
        store.incomingCallAnswered({ call: createChatCall({ sessionId: 'in-2' }), session: null, owner: 'x', screenOptions: {} });
        expect(service.decide(createChatCall({ sessionId: 'in-2' }), false)).toBe('ignore');
        expect(service.decide(createChatCall({ sessionId: 'other' }), false)).toBe('busy');
      });

      it('ignores the call being answered while its session settles, and forgets it after', async () => {
        fake.sdk.connect.mockImplementationOnce(() => new Promise(() => undefined));
        const call = createChatCall({ sessionId: 'in-3' });
        watch(call);
        await settle();

        const answering = service.answer(call, {});
        await vi.advanceTimersByTimeAsync(ANSWER_STATUS_WAIT_MS);
        // The ring is over and the call store doesn't have the call yet.
        expect(store.getState().callSessionId).toBe('');
        expect(service.decide(createChatCall({ sessionId: 'in-3' }), false)).toBe('ignore');

        await vi.advanceTimersByTimeAsync(ANSWER_PREPARE_WAIT_MS);
        await expect(answering).resolves.toBe(true);
        store.reset();
        expect(service.decide(createChatCall({ sessionId: 'in-3' }), false)).toBe('ring');
      });
    });
  });

  describe('a new call from the caller whose call rings here', () => {
    it('ends that ring as over, so the new call rings instead of being answered busy', async () => {
      const old = createChatCall({ sessionId: 'old' });
      watch(old);
      await settle();
      const again = createChatCall({ sessionId: 'again' });

      service.endRingReplacedBy(again);
      await settle();

      expect(onClosed).toHaveBeenCalledWith(old);
      expect(prepared.session.leave).toHaveBeenCalledTimes(1);
      expect(service.decide(again, false)).toBe('ring');
    });

    it('leaves the ring alone for another caller, a group call, the same call, or an older call delivered late', async () => {
      const now = Math.floor(Date.now() / 1000);
      watch(createChatCall({ sessionId: 'old', initiatedAt: now }));
      await settle();

      service.endRingReplacedBy(createChatCall({ sessionId: 'other', from: 'someone-else' }));
      service.endRingReplacedBy(createChatCall({ sessionId: 'group', receiverType: 'group' }));
      service.endRingReplacedBy(createChatCall({ sessionId: 'old' }));
      service.endRingReplacedBy(createChatCall({ sessionId: 'older', initiatedAt: now - 10 }));

      expect(onClosed).not.toHaveBeenCalled();
      expect(service.decide(createChatCall({ sessionId: 'other', from: 'someone-else' }), true)).toBe('busy');
    });
  });

  describe('preparing while it rings', () => {
    it('connects to the call\'s session with the settings frozen now', async () => {
      watch(createChatCall({ sessionId: 'in-9', type: 'audio' }), { startAudioMuted: true });
      await settle();
      expect(fake.sdk.connect).toHaveBeenCalledTimes(1);
      const [sessionId, settings] = fake.sdk.connect.mock.calls[0] as unknown as [string, Record<string, unknown>];
      expect(sessionId).toBe('in-9');
      expect(settings).toMatchObject({ sessionType: 'VOICE', isPeerCall: true, startAudioMuted: true, layout: 'TILE' });
    });

    it('prepares a video call as VIDEO', async () => {
      watch(createChatCall({ type: 'video' }));
      await settle();
      expect((fake.sdk.connect.mock.calls[0] as unknown as [string, { sessionType: string }])[1].sessionType).toBe('VIDEO');
    });

    it('prepares a group ring from another app as not a peer call', async () => {
      watch(createChatCall({ receiverType: 'group' }));
      await settle();
      expect((fake.sdk.connect.mock.calls[0] as unknown as [string, { isPeerCall: boolean }])[1].isPeerCall).toBe(false);
    });

    it('keeps ringing when the prepare fails', async () => {
      fake.sdk.connect.mockRejectedValueOnce(new Error('token'));
      watch();
      await settle();
      expect(onClosed).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(status.fetch).toHaveBeenCalled();
    });
  });

  describe('the caller giving up', () => {
    it.each(['cancelled', 'unanswered', 'rejected', 'busy', 'ended'])(
      'closes the card, once, when the status reads %s, and leaves the prepared session',
      async finalStatus => {
        const call = createChatCall();
        watch(call);
        await settle();
        status.set(finalStatus);
        await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 2);
        expect(onClosed).toHaveBeenCalledTimes(1);
        expect(onClosed).toHaveBeenCalledWith(call);
        expect(prepared.session.leave).toHaveBeenCalledTimes(1);
      }
    );

    it('reads one status at a time on a slow network, and an answer shares the read in flight', async () => {
      const call = createChatCall();
      watch(call);
      await settle();
      const fetchMock = vi.fn(
        (_url: string, init?: { signal?: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          })
      );
      vi.stubGlobal('fetch', fetchMock);

      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 3);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const answering = service.answer(call, {});
      await vi.advanceTimersByTimeAsync(ANSWER_STATUS_WAIT_MS);
      await expect(answering).resolves.toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('keeps ringing while the status reads initiated, reading it every 3 seconds', async () => {
      watch();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 5);
      expect(status.fetch).toHaveBeenCalledTimes(5);
      expect(onClosed).not.toHaveBeenCalled();
    });

    it('closes the card within 3 seconds of a cancel', async () => {
      watch();
      await settle();
      status.set('cancelled');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(onClosed).toHaveBeenCalledTimes(1);
    });

    it('closes the card when the prepared session closes', async () => {
      watch();
      await settle();
      prepared.emit('onConnectionClosed');
      expect(onClosed).toHaveBeenCalledTimes(1);
      await settle();
      expect(prepared.session.leave).toHaveBeenCalled();
    });

    it('stops polling after it closes', async () => {
      watch();
      await settle();
      prepared.emit('onConnectionClosed');
      status.fetch.mockClear();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 3);
      expect(status.fetch).not.toHaveBeenCalled();
    });

    it('leaves the session that lands after the card closed', async () => {
      let land!: (session: unknown) => void;
      fake.sdk.connect.mockImplementationOnce(() => new Promise(resolve => (land = resolve)));
      watch();
      await settle();
      status.set('cancelled');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(onClosed).toHaveBeenCalledTimes(1);
      land(prepared.session);
      await settle();
      expect(prepared.session.leave).toHaveBeenCalled();
    });
  });

  describe('the 60 second timer', () => {
    it('closes the card locally after 60 seconds', async () => {
      watch();
      await vi.advanceTimersByTimeAsync(CALLEE_RING_TIMEOUT_MS - 1);
      expect(onClosed).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(onClosed).toHaveBeenCalledTimes(1);
      expect(prepared.session.leave).toHaveBeenCalled();
      // Local only: nothing is sent.
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
    });

    it('counts from when the call was initiated', async () => {
      const call = createChatCall({ initiatedAt: Math.floor(Date.now() / 1000) - 20 });
      watch(call);
      await vi.advanceTimersByTimeAsync(CALLEE_RING_TIMEOUT_MS - 20_000);
      expect(onClosed).toHaveBeenCalledTimes(1);
    });
  });

  describe('answering', () => {
    it('answers without the prepared session when it never settles, and leaves it if it lands late', async () => {
      let land: (value: unknown) => void = () => undefined;
      fake.sdk.connect.mockImplementationOnce(() => new Promise(resolve => (land = resolve)));
      const call = createChatCall({ sessionId: 'in-9' });
      watch(call);
      await settle();

      const answering = service.answer(call, {});
      await vi.advanceTimersByTimeAsync(ANSWER_STATUS_WAIT_MS + ANSWER_PREPARE_WAIT_MS);

      // The ongoing screen joins directly, and this tab isn't left waiting.
      await expect(answering).resolves.toBe(true);
      const state = store.getState();
      expect(state.showOngoingCall).toBe(true);
      expect(state.callSessionId).toBe('in-9');
      expect(state.session).toBeNull();

      land(prepared.session);
      await settle();
      expect(prepared.session.leave).not.toHaveBeenCalled();

      store.reset();
      await settle();
      expect(prepared.session.leave).toHaveBeenCalled();
    });

    it('hands the prepared session to the call store, which draws the ongoing screen', async () => {
      const call = createChatCall({ sessionId: 'in-5' });
      watch(call);
      await settle();
      const onError = vi.fn();
      await service.answer(call, { onError });

      const state = store.getState();
      expect(state.flow).toBe('ringing');
      expect(state.direction).toBe('incoming');
      expect(state.showOngoingCall).toBe(true);
      expect(state.callSessionId).toBe('in-5');
      expect(state.session).toBe(prepared.session);
      expect(state.activeCall).toBe(call);
      expect(state.screenOptions.onError).toBe(onError);
      // The session is the answer's now: not left.
      await settle();
      expect(prepared.session.leave).not.toHaveBeenCalled();
    });

    it('stops watching the ring', async () => {
      const call = createChatCall();
      watch(call);
      await settle();
      await service.answer(call, {});
      status.set('cancelled');
      status.fetch.mockClear();
      await vi.advanceTimersByTimeAsync(CALLEE_RING_TIMEOUT_MS);
      expect(status.fetch).not.toHaveBeenCalled();
      expect(onClosed).not.toHaveBeenCalled();
    });

    it('waits for a prepare that is still in flight, and does not leave its session', async () => {
      let land!: (session: unknown) => void;
      fake.sdk.connect.mockImplementationOnce(() => new Promise(resolve => (land = resolve)));
      const call = createChatCall();
      watch(call);
      await settle();
      const answering = service.answer(call, {});
      land(prepared.session);
      await answering;
      expect(store.getState().session).toBe(prepared.session);
      await settle();
      expect(prepared.session.leave).not.toHaveBeenCalled();
    });

    it('prepares at answer time when the ring-time prepare failed', async () => {
      fake.sdk.connect.mockRejectedValueOnce(new Error('token'));
      const call = createChatCall();
      watch(call);
      await settle();
      await service.answer(call, {});
      expect(fake.sdk.connect).toHaveBeenCalledTimes(2);
      expect(store.getState().session).toBe(prepared.session);
    });

    it("doesn't join a call the caller gave up on a moment ago, which only the status shows", async () => {
      const call = createChatCall();
      watch(call);
      await settle();
      status.set('cancelled');
      await expect(service.answer(call, {})).resolves.toBe(false);
      expect(onClosed).toHaveBeenCalledWith(call);
      expect(store.getState().showOngoingCall).toBe(false);
      expect(prepared.session.leave).toHaveBeenCalledTimes(1);
    });

    it("doesn't join a 1:1 call answered on another device, and leaves its session alone", async () => {
      const call = createChatCall();
      watch(call);
      await settle();
      status.set('ongoing');
      await expect(service.answer(call, {})).resolves.toBe(false);
      expect(onClosed).toHaveBeenCalledWith(call);
      expect(store.getState().showOngoingCall).toBe(false);
      await settle();
      expect(prepared.session.leave).not.toHaveBeenCalled();
    });

    it("answers anyway when the status doesn't come back in time", async () => {
      const call = createChatCall();
      watch(call);
      await settle();
      status.fetch.mockImplementationOnce(() => new Promise(() => undefined));
      const answering = service.answer(call, {});
      await vi.advanceTimersByTimeAsync(ANSWER_STATUS_WAIT_MS);
      await expect(answering).resolves.toBe(true);
      expect(store.getState().showOngoingCall).toBe(true);
    });

    it('reports a prepare that fails again, and goes on with no session', async () => {
      fake.sdk.connect.mockRejectedValue(new Error('token'));
      const call = createChatCall();
      watch(call);
      await settle();
      const onError = vi.fn();
      await service.answer(call, { onError });
      expect(onError).toHaveBeenCalledTimes(1);
      expect(store.getState().session).toBeNull();
    });
  });

  describe('waiting for the caller to join, once answered', () => {
    /** Give the fake SDK its static event listeners, and return a way to fire them. */
    const withSdkEvents = () => {
      const listeners = new Map<string, Set<() => void>>();
      (fake.sdk as unknown as { addEventListener: unknown }).addEventListener = vi.fn(
        (event: string, listener: () => void) => {
          if (!listeners.has(event)) listeners.set(event, new Set());
          listeners.get(event)!.add(listener);
          return () => {
            listeners.get(event)?.delete(listener);
          };
        }
      );
      return {
        emit: (event: string) => [...(listeners.get(event) ?? [])].forEach(listener => listener()),
        count: (event: string) => listeners.get(event)?.size ?? 0,
      };
    };
    const answered = async (call = createChatCall()) => {
      watch(call);
      await settle();
      await service.answer(call, {});
      return call;
    };

    it('ends the call here when the status shows the caller gave up as it was answered', async () => {
      withSdkEvents();
      await answered();
      expect(store.getState().showOngoingCall).toBe(true);

      // The cancel crossed the answer: only the next status read shows it.
      status.set('cancelled');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);

      expect(store.getState().showOngoingCall).toBe(false);
      expect(prepared.session.leave).toHaveBeenCalled();
    });

    it("ends the call here when the caller still hasn't joined, so a new call rings", async () => {
      withSdkEvents();
      await answered();
      status.set('ongoing');

      await vi.advanceTimersByTimeAsync(CALLER_JOIN_WAIT_MS - 1);
      expect(store.getState().showOngoingCall).toBe(true);
      await vi.advanceTimersByTimeAsync(1);

      expect(store.getState().showOngoingCall).toBe(false);
      expect(prepared.session.leave).toHaveBeenCalled();
      expect(service.decide(createChatCall({ sessionId: 'next' }), false)).toBe('ring');
    });

    it('leaves the session it joined directly when there was no prepared one', async () => {
      withSdkEvents();
      fake.sdk.connect.mockRejectedValue(new Error('no prepare'));
      const direct = createFakeSession({ sessionId: 'in-direct' });
      (fake.sdk as unknown as { getActiveSession: unknown }).getActiveSession = vi.fn(() => direct.session);
      await answered(createChatCall({ sessionId: 'in-direct' }));
      expect(store.getState().session).toBeNull();

      await vi.advanceTimersByTimeAsync(CALLER_JOIN_WAIT_MS);

      expect(store.getState().showOngoingCall).toBe(false);
      expect(direct.session.leave).toHaveBeenCalled();
    });

    it('stops waiting, and reading the status, once the caller joins', async () => {
      const events = withSdkEvents();
      await answered();
      status.fetch.mockClear();

      events.emit('onParticipantJoined');
      await vi.advanceTimersByTimeAsync(CALLER_JOIN_WAIT_MS * 2);

      expect(store.getState().showOngoingCall).toBe(true);
      expect(status.fetch).not.toHaveBeenCalled();
      expect(events.count('onParticipantJoined')).toBe(0);
    });

    it('stops waiting when the call ends first', async () => {
      const events = withSdkEvents();
      await answered();
      status.fetch.mockClear();

      store.reset();
      await vi.advanceTimersByTimeAsync(CALLER_JOIN_WAIT_MS);

      expect(status.fetch).not.toHaveBeenCalled();
      expect(events.count('onParticipantJoined')).toBe(0);
    });

    it("doesn't wait on a group call, which goes on with whoever is in it", async () => {
      withSdkEvents();
      await answered(createChatCall({ receiverType: 'group' }));
      status.set('ended');

      await vi.advanceTimersByTimeAsync(CALLER_JOIN_WAIT_MS);

      expect(store.getState().showOngoingCall).toBe(true);
    });
  });

  describe('declining', () => {
    it('ends a 1:1 call as rejected, which also tears down the prepared session', async () => {
      const call = createChatCall({ sessionId: 'in-3' });
      watch(call);
      await settle();
      const result = await service.decline(call);
      expect(fake.sdk.endCall).toHaveBeenCalledWith('in-3', 'rejected');
      expect(result?.error).toBeNull();
      // Teardown by endCall is the SDK's; a session that landed later is left by the kit.
      await settle();
      expect(onClosed).not.toHaveBeenCalled();
    });

    it('stops watching the ring', async () => {
      const call = createChatCall();
      watch(call);
      await settle();
      await service.decline(call);
      status.fetch.mockClear();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 3);
      expect(status.fetch).not.toHaveBeenCalled();
    });

    it('leaves a session that lands after the decline', async () => {
      let land!: (session: unknown) => void;
      fake.sdk.connect.mockImplementationOnce(() => new Promise(resolve => (land = resolve)));
      const call = createChatCall();
      watch(call);
      await settle();
      const declining = service.decline(call);
      land(prepared.session);
      await declining;
      await settle();
      expect(prepared.session.leave).toHaveBeenCalled();
    });

    it('returns the SDK\'s error', async () => {
      const call = createChatCall();
      watch(call);
      fake.sdk.endCall.mockResolvedValueOnce({ data: null, error: { name: 'NETWORK', message: 'offline' } } as never);
      const result = await service.decline(call);
      expect(result?.error).toMatchObject({ name: 'NETWORK' });
    });

    it('declines a group ring from another app locally: leaves the session and sends nothing', async () => {
      const call = createChatCall({ receiverType: 'group' });
      watch(call);
      await settle();
      const result = await service.decline(call);
      expect(result).toBeUndefined();
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      expect(prepared.session.leave).toHaveBeenCalledTimes(1);
    });
  });

  describe('an app\'s own accept and decline handlers', () => {
    it('release leaves the prepared session and stops watching, sending nothing', async () => {
      const call = createChatCall();
      watch(call);
      await settle();
      await service.release(call);
      expect(prepared.session.leave).toHaveBeenCalledTimes(1);
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      status.fetch.mockClear();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 2);
      expect(status.fetch).not.toHaveBeenCalled();
    });

    it('handOver stops watching but keeps the prepared session for the app to join', async () => {
      const call = createChatCall();
      watch(call);
      await settle();
      await service.handOver(call);
      await settle();
      expect(prepared.session.leave).not.toHaveBeenCalled();
      status.fetch.mockClear();
      await vi.advanceTimersByTimeAsync(CALLEE_RING_TIMEOUT_MS);
      expect(status.fetch).not.toHaveBeenCalled();
      expect(onClosed).not.toHaveBeenCalled();
    });

    it('handOver keeps a session that lands after it', async () => {
      let land!: (session: unknown) => void;
      fake.sdk.connect.mockImplementationOnce(() => new Promise(resolve => (land = resolve)));
      const call = createChatCall();
      watch(call);
      await settle();
      const handing = service.handOver(call);
      land(prepared.session);
      await handing;
      await settle();
      expect(prepared.session.leave).not.toHaveBeenCalled();
    });

    it('do nothing for a call that is not the one ringing', async () => {
      watch(createChatCall({ sessionId: 'a' }));
      await settle();
      await service.release(createChatCall({ sessionId: 'b' }));
      await service.handOver(createChatCall({ sessionId: 'b' }));
      expect(prepared.session.leave).not.toHaveBeenCalled();
    });
  });

  describe('one ring at a time', () => {
    it('stops watching the earlier ring when a new one is watched', async () => {
      const first = createChatCall({ sessionId: 'a' });
      watch(first);
      await settle();
      const second = createFakeSession();
      fake.sdk.connect.mockResolvedValueOnce(second.session as never);
      watch(createChatCall({ sessionId: 'b' }));
      // The earlier ring was nobody's to answer, so the session it prepared is left.
      await settle();
      expect(prepared.session.leave).toHaveBeenCalledTimes(1);
      // The new ring prepares once the earlier session has closed.
      prepared.emit('onConnectionClosed');
      await settle();
      expect(onClosed).not.toHaveBeenCalled();
      second.emit('onConnectionClosed');
      expect(onClosed).toHaveBeenCalledTimes(1);
    });

    it('stopWatching of another call changes nothing, and of the ringing one stops it', async () => {
      const call = createChatCall({ sessionId: 'a' });
      watch(call);
      service.stopWatching(createChatCall({ sessionId: 'z' }));
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(status.fetch).toHaveBeenCalledTimes(1);
      service.stopWatching(call);
      status.fetch.mockClear();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 2);
      expect(status.fetch).not.toHaveBeenCalled();
    });
  });

  it('is not tied to the Chat SDK: no Chat SDK call is made', async () => {
    const reject = vi.spyOn(CometChat, 'rejectCall');
    const accept = vi.spyOn(CometChat, 'acceptCall');
    const call = createChatCall();
    watch(call);
    await settle();
    await service.decline(call);
    expect(reject).not.toHaveBeenCalled();
    expect(accept).not.toHaveBeenCalled();
  });
});
