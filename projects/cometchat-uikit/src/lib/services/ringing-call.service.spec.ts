/**
 * RingingCallService tests: the caller's side of the Calls SDK 5.1 ringing flow.
 *
 * The Calls SDK, its prepared session and the call-status endpoint are fakes (testing/ringing-fakes).
 * Timers are fake, so the 45 s ring and the 3 s poll run in no time.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import {
  RING_TIMEOUT_MS,
  RingingCallService,
  STATUS_POLL_MS,
  STATUS_READ_TIMEOUT_MS,
  PLACE_CALL_WAIT_MS,
  asException,
  callSessionSettings,
  currentRingingContext,
  readCallStatus,
  ringingSessionSettings,
  type PlaceRingingCallOptions,
} from './ringing-call.service';
import { CallStoreService } from './call-store.service';
import { CometChatUIEvents } from '../events/CometChatUIEvents';
import { onRingingCallEnded, resetCallEndAnnouncements } from './ringing-call-end';
import {
  createFakeSession,
  holdNextInitiateCall,
  installFakeCallsSdk,
  letRequestGoOut,
  installRingingApp,
  removeFakeCallsSdk,
  removeRingingApp,
  stubCallStatus,
} from '../testing/ringing-fakes';

function receiver(uid = 'you'): CometChat.User {
  const user = new CometChat.User(uid);
  user.setName(`Name ${uid}`);
  return user;
}

/** A status read that never answers, until it is aborted. */
function hangingFetch(): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(
    (_url: string, init?: { signal?: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('callSessionSettings', () => {
  it('lays the app\'s settings over the defaults', () => {
    expect(callSessionSettings('video', { layout: 'SIDEBAR', custom: 1 })).toMatchObject({
      layout: 'SIDEBAR',
      custom: 1,
      hideRecordingButton: true,
      startAudioMuted: false,
    });
  });

  it('takes the session type from the call, over the app\'s', () => {
    expect(callSessionSettings('audio', { layout: 'SIDEBAR' })['sessionType']).toBe('VOICE');
    expect(callSessionSettings('audio', { sessionType: 'VIDEO' })['sessionType']).toBe('VOICE');
    expect(callSessionSettings('video', { sessionType: 'VOICE' })['sessionType']).toBe('VIDEO');
  });

  it('keeps the app\'s session type when the call\'s is not known, else the default', () => {
    expect(callSessionSettings(null, { sessionType: 'VOICE' })['sessionType']).toBe('VOICE');
    expect(callSessionSettings(null, { layout: 'SIDEBAR' })['sessionType']).toBe('VIDEO');
    expect(callSessionSettings(null, undefined)['sessionType']).toBe('VIDEO');
  });

  it('sets isPeerCall only when given, and keeps the app\'s own otherwise', () => {
    expect(callSessionSettings('video', undefined)).not.toHaveProperty('isPeerCall');
    expect(callSessionSettings('video', { isPeerCall: true })['isPeerCall']).toBe(true);
    expect(callSessionSettings('video', { isPeerCall: true }, false)['isPeerCall']).toBe(false);
  });

  it('leaves the app\'s object as it was', () => {
    const app = { layout: 'SIDEBAR' };
    callSessionSettings('audio', app, true);
    expect(app).toEqual({ layout: 'SIDEBAR' });
  });
});

describe('ringingSessionSettings', () => {
  it('freezes the call screen defaults, the call type and isPeerCall', () => {
    const settings = ringingSessionSettings('video', undefined);
    expect(settings).toMatchObject({
      sessionType: 'VIDEO',
      isPeerCall: true,
      layout: 'TILE',
      startAudioMuted: false,
      startVideoPaused: false,
      hideLeaveSessionButton: false,
      hideRecordingButton: true,
    });
    expect(ringingSessionSettings('audio', undefined)['sessionType']).toBe('VOICE');
  });

  it('puts the app\'s settings over the defaults', () => {
    const settings = ringingSessionSettings('video', { startAudioMuted: true, layout: 'SIDEBAR', custom: 1 });
    expect(settings).toMatchObject({ startAudioMuted: true, layout: 'SIDEBAR', custom: 1, hideControlPanel: false });
  });

  it('lets the call decide its type and peer-ness, whatever the app set', () => {
    const settings = ringingSessionSettings('audio', { sessionType: 'VIDEO', isPeerCall: false });
    expect(settings['sessionType']).toBe('VOICE');
    expect(settings['isPeerCall']).toBe(true);
  });

  it('can build a session that is not a peer call, for a group ring from another app', () => {
    expect(ringingSessionSettings('video', undefined, false)['isPeerCall']).toBe(false);
  });

  it('ignores settings that are not an object', () => {
    expect(ringingSessionSettings('video', 'nope')['sessionType']).toBe('VIDEO');
    expect(ringingSessionSettings('video', null)['isPeerCall']).toBe(true);
  });
});

describe('asException', () => {
  it('turns the Calls SDK\'s { name, message } into a CometChatException', () => {
    const error = asException({ name: 'USER_NOT_LOGGED_IN', message: 'Nobody is logged in', timestamp: 1 });
    expect(error).toBeInstanceOf(CometChat.CometChatException);
    expect(error.code).toBe('USER_NOT_LOGGED_IN');
    expect(error.message).toBe('Nobody is logged in');
  });

  it('reads an API error\'s errorCode and errorDescription', () => {
    const error = asException({ errorCode: 'ERR_X', errorDescription: 'described' });
    expect(error.code).toBe('ERR_X');
    expect(error.message).toBe('described');
  });

  it('keeps a CometChatException, and copes with a string or nothing', () => {
    const own = new CometChat.CometChatException({ code: 'A', message: 'b', details: '' });
    expect(asException(own)).toBe(own);
    expect(asException('plain').message).toBe('plain');
    expect(asException(undefined).code).toBe('CALL_ERROR');
  });
});

describe('readCallStatus', () => {
  const context = { appId: 'app1', region: 'eu', host: null, sender: null };

  beforeEach(() => {
    installRingingApp();
    installFakeCallsSdk({ authToken: 'user-token' });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();
  });

  it('reads data[0].status from the calls host with the user\'s auth token', async () => {
    const status = stubCallStatus('ongoing');
    await expect(readCallStatus('sess 1', context)).resolves.toBe('ongoing');
    expect(status.fetch).toHaveBeenCalledWith('https://app1.call-eu.cometchat.io/v3.0/calls/sess%201', {
      headers: { accept: 'application/json', appid: 'app1', authtoken: 'user-token' },
      // A cached reply can be 10 s old, which would hide a cancel for that long.
      cache: 'no-store',
      signal: expect.any(AbortSignal),
    });
  });

  it('gives up on a read that takes longer than 10 s', async () => {
    vi.useFakeTimers();
    try {
      hangingFetch();
      const read = readCallStatus('s1', context);
      await vi.advanceTimersByTimeAsync(STATUS_READ_TIMEOUT_MS);
      await expect(read).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads from the app\'s own calls host when it set one', async () => {
    const status = stubCallStatus('initiated');
    await readCallStatus('s', { ...context, host: 'https://calls.example.com/v3.0/' });
    expect(status.fetch.mock.calls[0][0]).toBe('https://calls.example.com/v3.0/calls/s');
  });

  it('accepts a single record instead of a list', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ data: { status: 'busy' } }) })));
    await expect(readCallStatus('s', context)).resolves.toBe('busy');
  });

  it('gives null when the read fails, the body is not a status, or the request throws', async () => {
    stubCallStatus(null);
    await expect(readCallStatus('s', context)).resolves.toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ data: [] }) })));
    await expect(readCallStatus('s', context)).resolves.toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    await expect(readCallStatus('s', context)).resolves.toBeNull();
  });

  it('gives null, without a request, when there is no auth token', async () => {
    removeFakeCallsSdk();
    installFakeCallsSdk({ authToken: null });
    const me = CometChat.User.prototype;
    expect(me).toBeTruthy();
    const status = stubCallStatus('initiated');
    // The logged-in user has a token, so the kit falls back to it.
    await expect(readCallStatus('s', context)).resolves.toBe('initiated');
    // Without a logged-in user as well, there is nothing to ask with.
    removeRingingApp();
    status.fetch.mockClear();
    await expect(readCallStatus('s', context)).resolves.toBeNull();
    expect(status.fetch).not.toHaveBeenCalled();
  });
});

describe('currentRingingContext', () => {
  afterEach(() => removeRingingApp());

  it('reads the app, the call host and the logged-in user from the kit', () => {
    const me = installRingingApp({ host: 'https://calls.example.com/v3.0' });
    expect(currentRingingContext()).toEqual({
      appId: 'app1',
      region: 'us',
      host: 'https://calls.example.com/v3.0',
      sender: me,
    });
  });

  it('has no host when the app set none', () => {
    installRingingApp();
    expect(currentRingingContext().host).toBeNull();
  });
});

describe('RingingCallService', () => {
  let service: RingingCallService;
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;
  let status: ReturnType<typeof stubCallStatus>;
  let me: CometChat.User;

  const place = (overrides: Partial<PlaceRingingCallOptions> = {}) =>
    service.placeRingingCall({
      receiver: receiver(),
      type: 'video',
      owner: 'b1',
      screenOptions: {},
      context: currentRingingContext(),
      ...overrides,
    });

  const session = () => fake.sessions[0];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    TestBed.resetTestingModule();
    me = installRingingApp();
    fake = installFakeCallsSdk();
    status = stubCallStatus('initiated');
    store = TestBed.inject(CallStoreService);
    service = TestBed.inject(RingingCallService);
  });

  afterEach(() => {
    // Whatever a test left ringing is over, so no timer survives it.
    store.reset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();
  });

  describe('placing a call', () => {
    it('gives up after 15 s and frees the buttons, and cancels a call placed after all', async () => {
      const placeForReal = fake.sdk.initiateCall.getMockImplementation()!;
      let land: () => void = () => undefined;
      fake.sdk.initiateCall.mockImplementationOnce(
        (receiverUid: string, opts: { type?: string }) =>
          new Promise(resolve => {
            land = () => resolve(placeForReal(receiverUid, opts));
          })
      );

      const placing = place();
      await vi.advanceTimersByTimeAsync(PLACE_CALL_WAIT_MS);

      const result = await placing;
      expect(result.status).toBe('failed');
      expect(result.status === 'failed' && (result.error as CometChat.CometChatException).code).toBe('CALL_NOT_PLACED');
      expect(store.inProgress()).toBe(false);

      land();
      await vi.advanceTimersByTimeAsync(0);
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
      expect(session().session.leave).toHaveBeenCalled();
    });

    it('places it with the Calls SDK, with the session settings frozen at ring time', async () => {
      const result = await place({ type: 'audio', callSettings: { startAudioMuted: true } });

      expect(result.status).toBe('placed');
      expect(fake.sdk.initiateCall).toHaveBeenCalledTimes(1);
      const [uid, options] = fake.sdk.initiateCall.mock.calls[0] as unknown as [string, Record<string, any>];
      expect(uid).toBe('you');
      expect(options['type']).toBe('audio');
      expect(options['receiverType']).toBe('user');
      expect(options['sessionSettings']).toMatchObject({
        sessionType: 'VOICE',
        isPeerCall: true,
        startAudioMuted: true,
        layout: 'TILE',
      });
    });

    it('puts a Chat SDK call built from the InitiatedCall in the store, ringing, with the prepared session', async () => {
      const result = await place();
      if (result.status !== 'placed') throw new Error('not placed');

      const state = store.getState();
      expect(state.flow).toBe('ringing');
      expect(state.direction).toBe('outgoing');
      expect(state.showOutgoingCallScreen).toBe(true);
      expect(state.owner).toBe('b1');
      expect(state.session).toBe(session().session);
      expect(state.activeCall).toBe(result.call);
      expect(result.call.getId()).toBe(77);
      expect(result.call.getSessionId()).toBe('sess-1');
      expect(result.call.getReceiverId()).toBe('you');
      expect(result.call.getSender().getUid()).toBe(me.getUid());
    });

    it('keeps the screen options for the host', async () => {
      const onError = vi.fn();
      await place({ screenOptions: { onError, callSettings: { a: 1 } } });
      expect(store.getState().screenOptions.onError).toBe(onError);
    });

    it('claims the store before the request returns, so every button is disabled and a second click is skipped', async () => {
      const first = place();
      expect(store.inProgress()).toBe(true);
      const second = await place({ owner: 'b2' });
      expect(second.status).toBe('skipped');
      await first;
      expect(fake.sdk.initiateCall).toHaveBeenCalledTimes(1);
      expect(store.getState().owner).toBe('b1');
    });

    it('skips a call while another is ringing or running', async () => {
      store.groupCallStarted({ sessionId: 'g', isGroupAudioCall: false, owner: 'x', screenOptions: {} });
      expect((await place()).status).toBe('skipped');
      expect(fake.sdk.initiateCall).not.toHaveBeenCalled();
    });

    it('fails with CALLS_SDK_UNAVAILABLE when the Calls SDK has no ringing methods, and frees the buttons', async () => {
      removeFakeCallsSdk();
      const result = await place();
      expect(result.status).toBe('failed');
      expect((result as { error: { code: string } }).error.code).toBe('CALLS_SDK_UNAVAILABLE');
      expect(store.inProgress()).toBe(false);
    });

    it('reports a failed request as a CometChatException and frees the buttons', async () => {
      fake.sdk.initiateCall.mockResolvedValueOnce({
        data: null,
        error: { name: 'USER_NOT_LOGGED_IN', message: 'Nobody is logged in', timestamp: 1 },
      } as never);
      const result = await place();
      expect(result.status).toBe('failed');
      const error = (result as { error: CometChat.CometChatException }).error;
      expect(error.code).toBe('USER_NOT_LOGGED_IN');
      expect(store.inProgress()).toBe(false);
    });

    it('reports a request that throws, too', async () => {
      fake.sdk.initiateCall.mockRejectedValueOnce(new Error('boom'));
      const result = await place();
      expect(result.status).toBe('failed');
      expect(store.inProgress()).toBe(false);
    });

    it('cancels a call that was dropped while the request was out, so nobody rings for nothing', async () => {
      const held = holdNextInitiateCall(fake.sdk);
      const pending = place();
      await letRequestGoOut();
      store.reset();
      held.land();
      const result = await pending;
      expect(result.status).toBe('skipped');
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
      expect(store.inProgress()).toBe(false);
    });

    it('places no call at all when it was dropped before the request went out', async () => {
      const pending = place();
      store.reset();
      const result = await pending;
      expect(result.status).toBe('skipped');
      expect(fake.sdk.initiateCall).not.toHaveBeenCalled();
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      expect(store.inProgress()).toBe(false);
    });

    it('treats a request that landed after the same button placed another call as dropped', async () => {
      const held = holdNextInitiateCall(fake.sdk);
      const first = place();
      await letRequestGoOut();
      // Dropped, and the same button places again before the first request lands.
      store.reset();
      const second = place();
      await letRequestGoOut();
      held.land();
      expect((await first).status).toBe('skipped');
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
      expect((await second).status).toBe('placed');
    });
  });

  describe("the callee's device ringing", () => {
    it('is the callee preparing the session: the caller\'s screen then says Ringing...', async () => {
      await place();
      expect(store.calleeRinging()).toBe(false);
      session().emit('onParticipantConnected', { uid: 'you' });
      expect(store.calleeRinging()).toBe(true);
      // Still ringing out, not answered.
      expect(store.showOutgoingCallScreen()).toBe(true);
      expect(store.showOngoingCall()).toBe(false);
    });

    it('takes no uid as the callee, and ignores someone else', async () => {
      await place();
      session().emit('onParticipantConnected', { uid: 'someone-else' });
      expect(store.calleeRinging()).toBe(false);
      session().emit('onParticipantConnected');
      expect(store.calleeRinging()).toBe(true);
    });
  });

  describe('the answer', () => {
    it('is the callee joining the prepared session', async () => {
      await place();
      session().emit('onParticipantJoined', { uid: 'you' });

      const state = store.getState();
      expect(state.showOutgoingCallScreen).toBe(false);
      expect(state.showOngoingCall).toBe(true);
      expect(state.callSessionId).toBe('sess-1');
      expect(state.flow).toBe('ringing');
      // The prepared session is kept: the ongoing screen joins it.
      expect(session().session.leave).not.toHaveBeenCalled();
    });

    it('tells the app the call screen shows, once, with the call', async () => {
      const shown: unknown[] = [];
      const subscription = CometChatUIEvents.ccShowOngoingCall.subscribe(event => shown.push(event.child));
      await place();
      session().emit('onParticipantJoined', { uid: 'you' });
      // A status read showing it ongoing afterwards is the same answer.
      status.set('ongoing');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      subscription.unsubscribe();

      expect(shown).toHaveLength(1);
      expect((shown[0] as CometChat.Call).getSessionId()).toBe('sess-1');
    });

    it('tells the app nothing for a call that ends before it is answered', async () => {
      const shown: unknown[] = [];
      const subscription = CometChatUIEvents.ccShowOngoingCall.subscribe(event => shown.push(event.child));
      await place();
      await service.endRingingCall('cancelled');
      session().emit('onParticipantJoined', { uid: 'you' });
      subscription.unsubscribe();

      expect(shown).toHaveLength(0);
    });

    it('reads one status at a time on a slow network, and reads again once a stuck read gives up', async () => {
      await place();
      const fetchMock = hangingFetch();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 3);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      // The stuck read gives up 10 s after it started, and the tick after that reads again.
      await vi.advanceTimersByTimeAsync(STATUS_READ_TIMEOUT_MS);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('is also the call\'s status reading ongoing', async () => {
      await place();
      status.set('ongoing');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(store.showOngoingCall()).toBe(true);
      expect(store.showOutgoingCallScreen()).toBe(false);
    });

    it('stops listening and polling once it is answered', async () => {
      await place();
      session().emit('onParticipantJoined');
      status.fetch.mockClear();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 3);
      expect(status.fetch).not.toHaveBeenCalled();
      expect(session().listenerCount('onParticipantJoined')).toBe(0);
      // And the 45 s timer is gone too.
      await vi.advanceTimersByTimeAsync(RING_TIMEOUT_MS);
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      expect(store.showOngoingCall()).toBe(true);
    });

    it('leaves the answered call\'s session when the store drops it without the session ending', async () => {
      await place();
      session().emit('onParticipantJoined');
      store.reset();
      await vi.advanceTimersByTimeAsync(0);
      expect(session().session.leave).toHaveBeenCalledTimes(1);
    });

    it('does not leave the session while the answered call carries on', async () => {
      await place();
      session().emit('onParticipantJoined');
      store.patch({ isGroupAudioCall: true });
      await vi.advanceTimersByTimeAsync(0);
      expect(session().session.leave).not.toHaveBeenCalled();
    });
  });

  describe('how a ring ends', () => {
    it.each(['rejected', 'busy', 'cancelled', 'unanswered', 'ended'])(
      'closes the call, and leaves the prepared session, when its status reads %s',
      async finalStatus => {
        await place();
        status.set(finalStatus);
        await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
        expect(store.inProgress()).toBe(false);
        expect(session().session.leave).toHaveBeenCalledTimes(1);
      }
    );

    it('reads the status every 3 seconds and keeps ringing while it reads initiated', async () => {
      await place();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 4);
      expect(status.fetch).toHaveBeenCalledTimes(4);
      expect(store.showOutgoingCallScreen()).toBe(true);
    });

    it('keeps ringing when the status can\'t be read', async () => {
      await place();
      status.set(null);
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 2);
      expect(store.showOutgoingCallScreen()).toBe(true);
    });

    it('closes the call when the prepared session closes before anyone joined', async () => {
      await place();
      session().emit('onConnectionClosed');
      expect(store.inProgress()).toBe(false);
    });

    it('ends the call as unanswered when the room closes while it rings, then tells the lists', async () => {
      // Earlier tests end a call with the same session at the same fake time.
      resetCallEndAnnouncements();
      const told: string[] = [];
      const off = onRingingCallEnded(call => told.push(call.getSessionId()));
      try {
        await place();
        fake.sdk.endCall.mockClear();
        status.fetch.mockClear();

        session().emit('onConnectionClosed');
        expect(store.inProgress()).toBe(false);
        expect(told).toEqual([]);
        await vi.advanceTimersByTimeAsync(0);

        expect(status.fetch).toHaveBeenCalledTimes(1);
        expect(fake.sdk.endCall).toHaveBeenCalledTimes(1);
        expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'unanswered');
        expect(told).toEqual(['sess-1']);
      } finally {
        off();
      }
    });

    it('ends the call as unanswered when the room closes and the status can\'t be read', async () => {
      await place();
      status.set(null);
      session().emit('onConnectionClosed');
      await vi.advanceTimersByTimeAsync(0);
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'unanswered');
    });

    it.each(['rejected', 'busy', 'cancelled', 'unanswered', 'ended', 'ongoing'])(
      'leaves a call whose status reads %s as it is when the room closes',
      async finalStatus => {
        await place();
        fake.sdk.endCall.mockClear();
        status.set(finalStatus);

        session().emit('onConnectionClosed');
        await vi.advanceTimersByTimeAsync(0);

        expect(store.inProgress()).toBe(false);
        expect(fake.sdk.endCall).not.toHaveBeenCalled();
      }
    );

    it("doesn't end a call again when its room closes after the ring ended", async () => {
      await place();
      await service.endRingingCall('cancelled');
      status.fetch.mockClear();

      session().emit('onConnectionClosed');
      await vi.advanceTimersByTimeAsync(0);

      expect(fake.sdk.endCall).toHaveBeenCalledTimes(1);
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
      expect(status.fetch).not.toHaveBeenCalled();
    });

    it('ends the call as unanswered after 45 seconds', async () => {
      await place();
      await vi.advanceTimersByTimeAsync(RING_TIMEOUT_MS - 1);
      expect(store.showOutgoingCallScreen()).toBe(true);
      await vi.advanceTimersByTimeAsync(1);
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'unanswered');
      expect(store.inProgress()).toBe(false);
    });

    it('counts the 45 seconds from when the call was placed, not from when the request returned', async () => {
      fake.sdk.initiateCall.mockImplementationOnce(async (receiverUid: string) => {
        await new Promise(resolve => setTimeout(resolve, 5_000));
        return {
          data: {
            sessionId: 'sess-1', messageId: '77', conversationId: 'c', type: 'video', status: 'initiated',
            initiatedAt: 1, session: session().session, sender: 'me', receiver: receiverUid, receiverType: 'user',
          },
          error: null,
        } as never;
      });
      const placing = place();
      await vi.advanceTimersByTimeAsync(5_000);
      await placing;
      await vi.advanceTimersByTimeAsync(RING_TIMEOUT_MS - 5_000);
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'unanswered');
    });

    it('stops polling after the call is over', async () => {
      await place();
      session().emit('onConnectionClosed');
      status.fetch.mockClear();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 3);
      expect(status.fetch).not.toHaveBeenCalled();
    });

    it('reads the status from the app\'s own calls host', async () => {
      installRingingApp({ host: 'https://calls.example.com/v3.0' });
      await place({ context: currentRingingContext() });
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(status.fetch.mock.calls[0][0]).toBe('https://calls.example.com/v3.0/calls/sess-1');
    });
  });

  describe('cancelling', () => {
    it('closes the calling screen at once and ends the call as cancelled', async () => {
      await place();
      const ending = service.endRingingCall('cancelled');
      expect(store.inProgress()).toBe(false);
      await ending;
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
    });

    it('leaves the prepared session', async () => {
      await place();
      await service.endRingingCall('cancelled');
      await vi.advanceTimersByTimeAsync(0);
      expect(session().session.leave).toHaveBeenCalledTimes(1);
    });

    it('keeps a meeting that was joined while the ring went on: only the ring goes', async () => {
      await place();
      // Joining a group meeting from its message patches the meeting onto the ringing call.
      store.patch({ showOngoingCall: true, callSessionId: 'guid-1', isDirectCalling: true });
      await service.endRingingCall('cancelled');

      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
      const state = store.getState();
      expect(state.showOutgoingCallScreen).toBe(false);
      expect(state.activeCall).toBeNull();
      expect(state.showOngoingCall).toBe(true);
      expect(state.callSessionId).toBe('guid-1');
      expect(session().session.leave).toHaveBeenCalledTimes(1);
    });

    it('ignores a late answer after the cancel', async () => {
      await place();
      await service.endRingingCall('cancelled');
      session().emit('onParticipantJoined');
      status.set('ongoing');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(store.inProgress()).toBe(false);
      expect(store.showOngoingCall()).toBe(false);
    });

    it('passes an SDK error to onError, as a CometChatException, and the screen is closed anyway', async () => {
      await place();
      fake.sdk.endCall.mockResolvedValueOnce({ data: null, error: { name: 'NETWORK', message: 'offline' } } as never);
      const onError = vi.fn();
      await service.endRingingCall('cancelled', onError);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError.mock.calls[0][0].code).toBe('NETWORK');
      expect(store.inProgress()).toBe(false);
    });

    it('passes a throw to onError', async () => {
      await place();
      fake.sdk.endCall.mockRejectedValueOnce(new Error('boom'));
      const onError = vi.fn();
      await service.endRingingCall('cancelled', onError);
      expect(onError).toHaveBeenCalledTimes(1);
    });

    it('does nothing with no ringing call, or one that was answered', async () => {
      await service.endRingingCall('cancelled');
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      await place();
      session().emit('onParticipantJoined');
      await service.endRingingCall('cancelled');
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      expect(store.showOngoingCall()).toBe(true);
    });

    it('does not end a legacy call', async () => {
      store.outgoingCallPlaced({
        call: { getSessionId: () => 'legacy' } as unknown as CometChat.Call,
        owner: 'b1',
        screenOptions: {},
      });
      await service.endRingingCall('cancelled');
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      expect(store.inProgress()).toBe(true);
    });
  });

  describe('one ring at a time', () => {
    it('stops watching the earlier ring when a later call is placed', async () => {
      await place();
      store.reset();
      // The first call's session has closed, so the second call prepares at once.
      session().emit('onConnectionClosed');
      await vi.advanceTimersByTimeAsync(0);
      const second = createFakeSession();
      fake.sdk.initiateCall.mockImplementationOnce(async () => ({
        data: {
          sessionId: 'sess-2', messageId: '78', conversationId: 'c', type: 'video', status: 'initiated',
          initiatedAt: 1, session: second.session, sender: 'me', receiver: 'you', receiverType: 'user',
        },
        error: null,
      }) as never);
      await place();
      session().emit('onParticipantJoined');
      expect(store.showOngoingCall()).toBe(false);
      second.emit('onParticipantJoined');
      expect(store.showOngoingCall()).toBe(true);
      expect(store.callSessionId()).toBe('sess-2');
    });
  });
});
