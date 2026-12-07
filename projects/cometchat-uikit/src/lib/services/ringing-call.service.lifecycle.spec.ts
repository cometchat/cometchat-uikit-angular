/**
 * The caller's side of the ringing flow, across calls and across logout: a new call waits for the
 * last call's session to close, leaving a session twice sends one leave, and logging out cancels a
 * ring or leaves a joined call.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import {
  RingingCallService,
  currentRingingContext,
  leaveSession,
  type PlaceRingingCallOptions,
} from './ringing-call.service';
import { CallStoreService } from './call-store.service';
import { SESSION_CLOSE_WAIT_MS, hasClosingSessions } from './ringing-sessions';
import { endRingingCallsForLogout } from './ringing-lifecycle';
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

describe('RingingCallService across calls and logout', () => {
  let service: RingingCallService;
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;

  const place = (overrides: Partial<PlaceRingingCallOptions> = {}) =>
    service.placeRingingCall({
      receiver: receiver(),
      type: 'video',
      owner: 'b1',
      screenOptions: {},
      context: currentRingingContext(),
      ...overrides,
    });
  const initiatedFor = (sessionId: string, session: ReturnType<typeof createFakeSession>) =>
    ({
      data: {
        sessionId, messageId: '80', conversationId: 'c', type: 'video', status: 'initiated',
        initiatedAt: 1, session: session.session, sender: 'me', receiver: 'you', receiverType: 'user',
      },
      error: null,
    }) as never;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    TestBed.resetTestingModule();
    installRingingApp();
    fake = installFakeCallsSdk();
    stubCallStatus('initiated');
    store = TestBed.inject(CallStoreService);
    service = TestBed.inject(RingingCallService);
  });

  afterEach(() => {
    store.reset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();
  });

  describe('back to back', () => {
    it('does not wait for anything when no call came before', async () => {
      const result = await place();
      expect(result.status).toBe('placed');
      expect(fake.sdk.initiateCall).toHaveBeenCalledTimes(1);
    });

    it('waits for the last call\'s session to report closed before it prepares the next', async () => {
      const first = fake.sessions[0];
      await place();
      // The call ends: the screen is cancelled and the session left.
      await service.endRingingCall('cancelled');
      expect(hasClosingSessions()).toBe(true);

      const second = createFakeSession();
      fake.sdk.initiateCall.mockImplementationOnce(async () => initiatedFor('sess-2', second));
      const next = place();
      // The buttons are disabled meanwhile, so a second click is refused.
      expect(store.inProgress()).toBe(true);
      await vi.advanceTimersByTimeAsync(SESSION_CLOSE_WAIT_MS - 1);
      expect(fake.sdk.initiateCall).toHaveBeenCalledTimes(1);

      first.emit('onConnectionClosed');
      const result = await next;
      expect(result.status).toBe('placed');
      expect(fake.sdk.initiateCall).toHaveBeenCalledTimes(2);
      expect(store.getState().session).toBe(second.session);
    });

    it('goes ahead after 5 seconds when the last session never reports closed', async () => {
      await place();
      await service.endRingingCall('cancelled');
      const next = place();
      await vi.advanceTimersByTimeAsync(SESSION_CLOSE_WAIT_MS);
      expect((await next).status).toBe('placed');
      expect(fake.sdk.initiateCall).toHaveBeenCalledTimes(2);
    });

    it('treats a call that was over while the next prepare waited like any other: the next goes through', async () => {
      const first = fake.sessions[0];
      await place();
      store.reset();
      first.emit('onConnectionClosed');
      await vi.advanceTimersByTimeAsync(0);
      expect((await place()).status).toBe('placed');
    });

    it('leaves the prepared session of a call that was dropped while the request was out', async () => {
      const held = holdNextInitiateCall(fake.sdk);
      const pending = place();
      await letRequestGoOut();
      store.reset();
      held.land();
      const result = await pending;
      expect(result.status).toBe('skipped');
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
      expect(fake.sessions[0].session.leave).toHaveBeenCalledTimes(1);
      expect(hasClosingSessions()).toBe(true);
    });
  });

  describe('leaveSession', () => {
    it('does nothing for no session', async () => {
      await expect(leaveSession(null)).resolves.toBeUndefined();
    });

    it('does not leave a session that is already gone', async () => {
      const gone = createFakeSession({ active: false });
      await leaveSession(gone.session);
      expect(gone.session.leave).not.toHaveBeenCalled();
    });

    it('sends one leave when asked twice at once, and can leave again after', async () => {
      const fakeSession = createFakeSession();
      let finish: () => void = () => undefined;
      fakeSession.session.leave.mockImplementation(
        () => new Promise<void>(resolve => { finish = () => { fakeSession.setActive(false); resolve(); }; })
      );
      const a = leaveSession(fakeSession.session);
      const b = leaveSession(fakeSession.session);
      expect(a).toBe(b);
      expect(fakeSession.session.leave).toHaveBeenCalledTimes(1);
      finish();
      await a;
      fakeSession.setActive(true);
      void leaveSession(fakeSession.session);
      expect(fakeSession.session.leave).toHaveBeenCalledTimes(2);
    });

    it('ignores a leave that throws', async () => {
      const broken = createFakeSession();
      broken.session.leave.mockRejectedValue(new Error('gone'));
      await expect(leaveSession(broken.session)).resolves.toBeUndefined();
    });
  });

  describe('being destroyed', () => {
    it('stops hearing about a logout', async () => {
      await place();
      service.ngOnDestroy();
      await endRingingCallsForLogout();
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('cancels the call that rings, and the other person stops ringing', async () => {
      await place();
      await endRingingCallsForLogout();
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
      expect(store.inProgress()).toBe(false);
    });

    it('leaves the call that was answered, once', async () => {
      await place();
      fake.sessions[0].emit('onParticipantJoined');
      expect(store.showOngoingCall()).toBe(true);
      await endRingingCallsForLogout();
      await vi.advanceTimersByTimeAsync(0);
      expect(fake.sessions[0].session.leave).toHaveBeenCalledTimes(1);
      expect(store.inProgress()).toBe(false);
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
    });

    it('drops a call that is still being placed, and cancels it when the request lands', async () => {
      const held = holdNextInitiateCall(fake.sdk);
      const pending = place();
      await letRequestGoOut();
      await endRingingCallsForLogout();
      expect(store.inProgress()).toBe(false);
      held.land();
      expect((await pending).status).toBe('skipped');
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
    });

    it('places no call for a logout that came before the request went out', async () => {
      const pending = place();
      await endRingingCallsForLogout();
      expect((await pending).status).toBe('skipped');
      expect(fake.sdk.initiateCall).not.toHaveBeenCalled();
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
    });

    it('leaves a group call, and closes its screen', async () => {
      const leaveSession = vi.fn(async () => undefined);
      Object.assign(fake.sdk, { leaveSession });
      store.groupCallStarted({ sessionId: 'g', isGroupAudioCall: false, owner: 'x', screenOptions: {} });
      await service.endForLogout();
      expect(leaveSession).toHaveBeenCalledTimes(1);
      expect(store.inProgress()).toBe(false);
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
    });

    it('closes a group call\'s screen even when leaving it fails', async () => {
      Object.assign(fake.sdk, { leaveSession: vi.fn(async () => { throw new Error('gone'); }) });
      store.groupCallStarted({ sessionId: 'g', isGroupAudioCall: false, owner: 'x', screenOptions: {} });
      await expect(service.endForLogout()).resolves.toBeUndefined();
      expect(store.inProgress()).toBe(false);
    });

    it('does nothing with no call', async () => {
      await service.endForLogout();
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
    });

    it('is held up no longer than 3 seconds by a call that will not cancel', async () => {
      await place();
      fake.sdk.endCall.mockImplementation(() => new Promise(() => undefined));
      let done = false;
      void endRingingCallsForLogout().then(() => { done = true; });
      await vi.advanceTimersByTimeAsync(2_999);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(done).toBe(true);
    });
  });
});
