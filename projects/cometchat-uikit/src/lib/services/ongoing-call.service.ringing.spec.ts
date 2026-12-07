/**
 * OngoingCallService's direct join and the ringing flow: a session prepared while a call rang is
 * in the way (`SESSION_ALREADY_PREPARED`), and the connection closing ends the call only once the
 * join went through. The Calls SDK has one event bus, so a connection that closes while a prepared
 * session is left to make way is not this call's.
 */
import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { OngoingCallService } from './ongoing-call.service';
import { IncomingCallService } from './incoming-call.service';
import { CallStoreService } from './call-store.service';
import { RingingCallService, currentRingingContext, ringingSessionSettings } from './ringing-call.service';
import { isAlreadyPrepared, makeWayForJoin, SESSION_ALREADY_PREPARED } from './ringing-prepared-session';
import { CallWorkflow } from '../Enums/Enums';
import { CometChatCallEvents } from '../events/CometChatCallEvents';
import { _setCallsSDKForTesting } from '../CometChatCalls';
import { CometChatSoundManager } from '../resources/CometChatSoundManager/CometChatSoundManager';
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

type Listener = Record<string, (call?: CometChat.Call) => void>;
type Handler = (...args: unknown[]) => void;

const ALREADY_PREPARED = { data: null, error: { name: SESSION_ALREADY_PREPARED, message: 'A session is prepared' } };

/** The Calls SDK's one event bus, which every session's events and the kit's listeners share. */
function createBus() {
  const handlers = new Map<string, Set<Handler>>();
  return {
    addEventListener: vi.fn((event: string, handler: Handler) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(handler);
      return () => handlers.get(event)?.delete(handler);
    }),
    emit(event: string, ...args: unknown[]) {
      [...(handlers.get(event) ?? [])].forEach(handler => handler(...args));
    },
    count: (event: string) => handlers.get(event)?.size ?? 0,
  };
}

describe('isAlreadyPrepared', () => {
  it('reads the error name or code of a join result', () => {
    expect(isAlreadyPrepared(ALREADY_PREPARED)).toBe(true);
    expect(isAlreadyPrepared({ error: { code: SESSION_ALREADY_PREPARED } })).toBe(true);
    expect(isAlreadyPrepared({ error: { name: 'OTHER' } })).toBe(false);
    expect(isAlreadyPrepared({ error: null })).toBe(false);
    expect(isAlreadyPrepared(undefined)).toBe(false);
    expect(isAlreadyPrepared(null)).toBe(false);
  });
});

describe('OngoingCallService with the ringing flow', () => {
  let service: OngoingCallService;
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;
  let bus: ReturnType<typeof createBus>;
  let sdk: Record<string, ReturnType<typeof vi.fn>> & Record<string, unknown>;
  let ended: Mock<(call: CometChat.Call) => void>;
  let endedSub: { unsubscribe(): void } | undefined;
  let frame: HTMLElement;
  const settle = () => vi.advanceTimersByTimeAsync(0);

  /** A prepared session whose leaving closes its connection, as the real one does. */
  function preparedSession(sessionId: string): FakeSession {
    const prepared = createFakeSession({ sessionId });
    prepared.session.leave.mockImplementation(async () => {
      prepared.setActive(false);
      prepared.emit('onConnectionClosed');
      bus.emit('onConnectionClosed');
    });
    return prepared;
  }

  async function setUp(sessions: FakeSession[] = []) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    TestBed.resetTestingModule();
    installRingingApp();
    bus = createBus();
    fake = installFakeCallsSdk({ sessions: sessions.length ? sessions : [createFakeSession()] });
    sdk = Object.assign(fake.sdk, {
      generateToken: vi.fn(async () => ({ token: 'call-token' })),
      joinSession: vi.fn(async () => ({ data: null, error: null })),
      leaveSession: vi.fn(),
      addEventListener: bus.addEventListener,
      getActiveSession: vi.fn(() => null),
    }) as never;
    _setCallsSDKForTesting(fake.sdk);
    stubCallStatus('initiated');
    vi.spyOn(CometChatSoundManager, 'play').mockImplementation(() => undefined);
    vi.spyOn(CometChatSoundManager, 'pause').mockImplementation(() => undefined);
    vi.spyOn(CometChat, 'clearActiveCall').mockImplementation(() => undefined as never);
    store = TestBed.inject(CallStoreService);
    service = TestBed.inject(OngoingCallService);
    service.setSessionID('grp-1');
    service.setCallWorkflow(CallWorkflow.directCalling);
    frame = document.createElement('div');
    ended = vi.fn<(call: CometChat.Call) => void>();
    endedSub = CometChatCallEvents.ccCallEnded.subscribe(ended);
  }

  afterEach(() => {
    endedSub?.unsubscribe();
    endedSub = undefined;
    store.reset();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();
  });

  describe('a direct join', () => {
    describe('the connection closing', () => {
      beforeEach(() => setUp());

      it('ends the call once the join went through', async () => {
        await service.startCall(frame);
        expect(service.isCallActive()).toBe(true);
        bus.emit('onConnectionClosed');
        expect(ended).toHaveBeenCalledTimes(1);
        expect(service.isCallActive()).toBe(false);
      });

      it('does not end the call for a connection that closes while the join is still going through', async () => {
        let land: (value: unknown) => void = () => undefined;
        sdk['joinSession']!.mockImplementationOnce(() => new Promise(resolve => (land = resolve)));
        const starting = service.startCall(frame);
        await settle();
        // Another session's connection (a prepared one that was just left) closes first.
        bus.emit('onConnectionClosed');
        expect(ended).not.toHaveBeenCalled();
        land({ data: null, error: null });
        await starting;
        expect(ended).not.toHaveBeenCalled();
        expect(service.isCallActive()).toBe(true);
      });

      it('tells the end once when onSessionLeft follows the connection closing', async () => {
        await service.startCall(frame);
        const left = (sdk['addEventListener']!.mock.calls as unknown as [string, Handler][]).find(
          ([event]) => event === 'onSessionLeft'
        )![1];
        bus.emit('onConnectionClosed');
        left();
        expect(ended).toHaveBeenCalledTimes(1);
      });

      it('stops listening when the session ends', async () => {
        await service.startCall(frame);
        expect(bus.count('onConnectionClosed')).toBe(1);
        service.endSession();
        expect(bus.count('onConnectionClosed')).toBe(0);
        bus.emit('onConnectionClosed');
        expect(ended).not.toHaveBeenCalled();
      });

      it('reports a join that failed, and does not arm the backstop', async () => {
        sdk['joinSession']!.mockResolvedValueOnce({ data: null, error: { name: 'NOT_ALLOWED', message: 'no' } });
        const onError = vi.fn();
        await expect(service.startCall(frame, onError)).rejects.toBeTruthy();
        expect(onError).toHaveBeenCalledTimes(1);
        expect(bus.count('onConnectionClosed')).toBe(0);
        expect(service.isCallActive()).toBe(false);
      });
    });

    describe('a connection lost for good', () => {
      /** What the Calls SDK reports when it gives up on a connection; on a 1:1 session it reports nothing more. */
      const lostForGood = { name: 'connection.otherError', message: 'item-not-found', recoverable: false };
      beforeEach(() => setUp());

      it('ends the call once the join went through, and leaves the session', async () => {
        await service.startCall(frame);
        bus.emit('onConnectionFailed', lostForGood);
        bus.emit('onConnectionFailed', lostForGood);
        expect(ended).toHaveBeenCalledTimes(1);
        expect(service.isCallActive()).toBe(false);
        expect(sdk['leaveSession']).toHaveBeenCalledTimes(1);
      });

      it('tells the end once when onSessionLeft follows', async () => {
        await service.startCall(frame);
        bus.emit('onConnectionFailed', lostForGood);
        bus.emit('onSessionLeft');
        bus.emit('onConnectionClosed');
        expect(ended).toHaveBeenCalledTimes(1);
      });

      it('keeps the call through a failure the Calls SDK recovers from', async () => {
        await service.startCall(frame);
        bus.emit('onConnectionFailed', { ...lostForGood, recoverable: true });
        expect(ended).not.toHaveBeenCalled();
        expect(service.isCallActive()).toBe(true);
      });

      it('does nothing before the join went through, or after the session ended', async () => {
        let land: (value: unknown) => void = () => undefined;
        sdk['joinSession']!.mockImplementationOnce(() => new Promise(resolve => (land = resolve)));
        const starting = service.startCall(frame);
        await settle();
        bus.emit('onConnectionFailed', lostForGood);
        land({ data: null, error: null });
        await starting;
        expect(ended).not.toHaveBeenCalled();
        service.endSession();
        expect(bus.count('onConnectionFailed')).toBe(0);
      });
    });

    describe('SESSION_ALREADY_PREPARED', () => {
      it('an app\'s own accept joins the session prepared for that call, with join(container)', async () => {
        const prepared = preparedSession('in-1');
        await setUp([prepared]);
        service.setSessionID('in-1');
        service.setCallWorkflow(CallWorkflow.defaultCalling);
        sdk['getActiveSession']!.mockReturnValue(prepared.session);
        sdk['joinSession']!.mockResolvedValue(ALREADY_PREPARED);

        await service.startCall(frame);

        expect(prepared.session.join).toHaveBeenCalledWith(frame);
        expect(prepared.session.leave).not.toHaveBeenCalled();
        // Not joined a second time the direct way.
        expect(sdk['joinSession']!).toHaveBeenCalledTimes(1);
        expect(service.isCallActive()).toBe(true);
      });

      it('a group join while a 1:1 call rings makes the ring stop, then joins; nothing is sent to its caller', async () => {
        const prepared = preparedSession('in-1');
        await setUp([prepared]);
        const listener: { current: Listener | null } = { current: null };
        vi.spyOn(CometChat, 'addCallListener').mockImplementation(((_id: string, l: unknown) => {
          listener.current = l as Listener;
        }) as never);
        vi.spyOn(CometChat, 'removeCallListener').mockImplementation(() => undefined as never);
        const incoming = TestBed.inject(IncomingCallService);
        listener.current!['onIncomingCallReceived'](createChatCall({ sessionId: 'in-1' }));
        await settle();
        expect(incoming.incomingCall()?.getSessionId()).toBe('in-1');
        sdk['getActiveSession']!.mockImplementation(() => (prepared.session.isSessionActive() ? prepared.session : null));
        sdk['joinSession']!.mockImplementation(async () => (prepared.session.isSessionActive() ? ALREADY_PREPARED : { data: null, error: null }));
        (CometChatSoundManager.pause as ReturnType<typeof vi.fn>).mockClear();

        const starting = service.startCall(frame);
        await settle();
        await starting;

        // The card went away and its session was left; the caller was not told anything.
        expect(incoming.incomingCall()).toBeNull();
        expect(CometChatSoundManager.pause).toHaveBeenCalled();
        expect(prepared.session.leave).toHaveBeenCalledTimes(1);
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
        // And the group call was joined directly, the second time.
        expect(sdk['joinSession']!).toHaveBeenCalledTimes(2);
        expect(service.isCallActive()).toBe(true);
        incoming.ngOnDestroy();
      });

      it('the prepared session\'s connection closing while it is left does not end the joining call', async () => {
        const prepared = preparedSession('in-1');
        await setUp([prepared]);
        const listener: { current: Listener | null } = { current: null };
        vi.spyOn(CometChat, 'addCallListener').mockImplementation(((_id: string, l: unknown) => {
          listener.current = l as Listener;
        }) as never);
        vi.spyOn(CometChat, 'removeCallListener').mockImplementation(() => undefined as never);
        const incoming = TestBed.inject(IncomingCallService);
        listener.current!['onIncomingCallReceived'](createChatCall({ sessionId: 'in-1' }));
        await settle();
        sdk['getActiveSession']!.mockImplementation(() => (prepared.session.isSessionActive() ? prepared.session : null));
        sdk['joinSession']!.mockImplementation(async () => (prepared.session.isSessionActive() ? ALREADY_PREPARED : { data: null, error: null }));

        await Promise.all([service.startCall(frame), settle()]);

        // leave() published onConnectionClosed on the shared bus before the join went through.
        expect(ended).not.toHaveBeenCalled();
        expect(service.isCallActive()).toBe(true);
        // A close after the join is this call's.
        bus.emit('onConnectionClosed');
        expect(ended).toHaveBeenCalledTimes(1);
        incoming.ngOnDestroy();
      });

      it('a group join while the user\'s own call rings cancels that call, then joins', async () => {
        const prepared = preparedSession('sess-1');
        await setUp([prepared]);
        const ringing = TestBed.inject(RingingCallService);
        await ringing.placeRingingCall({
          receiver: new CometChat.User('you'),
          type: 'video',
          owner: 'b1',
          screenOptions: {},
          context: currentRingingContext(),
        });
        expect(store.getState().showOutgoingCallScreen).toBe(true);
        sdk['getActiveSession']!.mockImplementation(() => (prepared.session.isSessionActive() ? prepared.session : null));
        sdk['joinSession']!.mockImplementation(async () => (prepared.session.isSessionActive() ? ALREADY_PREPARED : { data: null, error: null }));

        const starting = service.startCall(frame);
        await settle();
        await starting;

        expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
        expect(store.getState().showOutgoingCallScreen).toBe(false);
        expect(prepared.session.leave).toHaveBeenCalled();
        expect(sdk['joinSession']!).toHaveBeenCalledTimes(2);
        expect(service.isCallActive()).toBe(true);
      });

      it('leaves a prepared session that nothing here knows of, then joins', async () => {
        await setUp();
        const stray = preparedSession('stray');
        sdk['getActiveSession']!.mockImplementation(() => (stray.session.isSessionActive() ? stray.session : null));
        sdk['joinSession']!.mockImplementation(async () => (stray.session.isSessionActive() ? ALREADY_PREPARED : { data: null, error: null }));

        const starting = service.startCall(frame);
        await settle();
        await starting;

        expect(stray.session.leave).toHaveBeenCalledTimes(1);
        expect(sdk['joinSession']!).toHaveBeenCalledTimes(2);
      });

      it('reports the error when the retried join fails', async () => {
        const prepared = preparedSession('in-1');
        await setUp([prepared]);
        service.setSessionID('in-1');
        sdk['getActiveSession']!.mockReturnValue(prepared.session);
        sdk['joinSession']!.mockResolvedValue(ALREADY_PREPARED);
        prepared.session.join.mockResolvedValue({ error: { name: 'JOIN_FAILED', message: 'no' } });
        const onError = vi.fn();

        await expect(service.startCall(frame, onError)).rejects.toBeTruthy();

        expect(onError).toHaveBeenCalledTimes(1);
        expect(service.isCallActive()).toBe(false);
      });
    });

    describe('makeWayForJoin', () => {
      beforeEach(() => setUp());

      it('has nothing to make way for without a live session', async () => {
        sdk['getActiveSession']!.mockReturnValue(null);
        expect(await makeWayForJoin('x', TestBed.inject(Injector))).toBeNull();
        const gone = createFakeSession({ sessionId: 'old', active: false });
        sdk['getActiveSession']!.mockReturnValue(gone.session);
        expect(await makeWayForJoin('x', TestBed.inject(Injector))).toBeNull();
        expect(gone.session.leave).not.toHaveBeenCalled();
      });

      it('hands back the live session when it is the call\'s own', async () => {
        const own = createFakeSession({ sessionId: 'x' });
        sdk['getActiveSession']!.mockReturnValue(own.session);
        expect(await makeWayForJoin('x', TestBed.inject(Injector))).toBe(own.session);
        expect(own.session.leave).not.toHaveBeenCalled();
      });
    });
  });

  describe('the settings of a call the call store holds', () => {
    beforeEach(() => setUp());

    /** The settings the direct join of `sessionId` used. */
    async function joinedWith(sessionId: string, isAudioOnly: boolean): Promise<Record<string, unknown>> {
      service.setSessionID(sessionId);
      service.setCallWorkflow(CallWorkflow.defaultCalling);
      service.setCallSettingsBuilder({ layout: 'SIDEBAR' });
      service.setIsAudioOnly(isAudioOnly);
      await service.startCall(frame);
      return sdk['joinSession']!.mock.calls[0][1] as Record<string, unknown>;
    }

    it('a 1:1 ringing call joined directly gets the settings its prepare would have used', async () => {
      const call = createChatCall({ sessionId: 'in-1', type: 'audio' });
      store.incomingCallAnswered({ call, session: null, owner: 'incoming', screenOptions: {} });
      const prepared = ringingSessionSettings('audio', { layout: 'SIDEBAR' }, true);
      expect(await joinedWith('in-1', true)).toEqual(prepared);
    });

    it('a group ring from another app joined directly is not a peer call', async () => {
      const call = createChatCall({ sessionId: 'in-2', receiverType: 'group' });
      store.incomingCallAnswered({ call, session: null, owner: 'incoming', screenOptions: {} });
      expect(await joinedWith('in-2', false)).toMatchObject({ isPeerCall: false, sessionType: 'VIDEO' });
    });

    it('another call joined while a ringing call is held gets no isPeerCall', async () => {
      const ringing = createChatCall({ sessionId: 'out-1' });
      store.outgoingCallPlaced({ call: ringing, owner: 'b1', screenOptions: {}, flow: 'ringing' });
      store.patch({ callSessionId: 'grp-1', isDirectCalling: true, showOngoingCall: true });
      const settings = await joinedWith('grp-1', true);
      expect(settings).not.toHaveProperty('isPeerCall');
      expect(settings).toMatchObject({ sessionType: 'VOICE', layout: 'SIDEBAR' });
    });
  });
});
