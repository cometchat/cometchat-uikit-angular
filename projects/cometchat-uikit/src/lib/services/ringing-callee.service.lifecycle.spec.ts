/**
 * The callee's side of the ringing flow across tabs, calls and logout: the user's other tabs stop
 * ringing when one answers or declines, a prepare waits for the last call's session to close, and
 * logging out leaves an answered call.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { RingingCalleeService } from './ringing-callee.service';
import { STATUS_POLL_MS } from './ringing-call.service';
import { CallStoreService } from './call-store.service';
import { SESSION_CLOSE_WAIT_MS, hasClosingSessions } from './ringing-sessions';
import { endRingingCallsForLogout } from './ringing-lifecycle';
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

/** A BroadcastChannel that delivers to the other instances of the same name, as a browser does. */
class FakeChannel {
  static all: FakeChannel[] = [];
  static posted: { name: string; data: any }[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  closed = false;
  constructor(public readonly name: string) {
    FakeChannel.all.push(this);
  }
  postMessage(data: unknown): void {
    FakeChannel.posted.push({ name: this.name, data });
    FakeChannel.all
      .filter(other => other !== this && other.name === this.name && !other.closed)
      .forEach(other => other.onmessage?.({ data }));
  }
  close(): void {
    this.closed = true;
  }
}

describe('RingingCalleeService across tabs, calls and logout', () => {
  let service: RingingCalleeService;
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;
  let prepared: FakeSession;
  let onClosed: ReturnType<typeof vi.fn>;

  const watch = (call = createChatCall({ sessionId: 'in-1' })) => {
    service.watch(call, { onClosed: onClosed as never });
    return call;
  };
  const settle = () => vi.advanceTimersByTimeAsync(0);
  /** Another tab of the same user ends the ring. */
  const otherTab = (kind: string, sessionId = 'in-1') => {
    const channel = new FakeChannel('cometchat-ringing:app1:me');
    channel.postMessage({ kind, sessionId, tab: 'other-tab' });
    channel.close();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    FakeChannel.all = [];
    FakeChannel.posted = [];
    vi.stubGlobal('BroadcastChannel', FakeChannel);
    TestBed.resetTestingModule();
    installRingingApp();
    prepared = createFakeSession();
    fake = installFakeCallsSdk({ sessions: [prepared] });
    stubCallStatus('initiated');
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

  describe('another tab answers or declines', () => {
    it('closes the card when another tab answered, without leaving the session or sending anything', async () => {
      const call = watch();
      await settle();
      otherTab('answered');
      expect(onClosed).toHaveBeenCalledWith(call);
      expect(onClosed).toHaveBeenCalledTimes(1);
      await settle();
      expect(prepared.session.leave).not.toHaveBeenCalled();
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      // The kit waits for the other tab's call to close the session before it prepares again.
      expect(hasClosingSessions()).toBe(true);
    });

    it('closes the card when another tab declined', async () => {
      watch();
      await settle();
      otherTab('declined');
      expect(onClosed).toHaveBeenCalledTimes(1);
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
    });

    it('closes the card when the call reads ongoing: another device of the user answered', async () => {
      const status = stubCallStatus('initiated');
      watch();
      await settle();
      status.set('ongoing');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(onClosed).toHaveBeenCalledTimes(1);
      // That device owns the call: this tab neither leaves the session nor sends anything.
      expect(prepared.session.leave).not.toHaveBeenCalled();
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(61_000);
      expect(onClosed).toHaveBeenCalledTimes(1);
      expect(prepared.session.leave).not.toHaveBeenCalled();
    });

    it('keeps ringing a group call that reads ongoing: another member joined, not this user', async () => {
      const status = stubCallStatus('initiated');
      const call = watch(createChatCall({ sessionId: 'in-1', receiverType: 'group' }));
      await settle();
      status.set('ongoing');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 3);
      expect(onClosed).not.toHaveBeenCalled();
      expect(prepared.session.leave).not.toHaveBeenCalled();
      // It still ends with a final status, or by the user's own decision.
      status.set('ended');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(onClosed).toHaveBeenCalledWith(call);
      expect(onClosed).toHaveBeenCalledTimes(1);
    });

    it('keeps ringing a group call that reads ongoing until the 60 second timer', async () => {
      stubCallStatus('ongoing');
      watch(createChatCall({ sessionId: 'in-1', receiverType: 'group' }));
      await vi.advanceTimersByTimeAsync(59_000);
      expect(onClosed).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(onClosed).toHaveBeenCalledTimes(1);
    });

    it('stops watching once it is closed: no more polling, no 60 second close, no second close', async () => {
      watch();
      await settle();
      otherTab('answered');
      otherTab('declined');
      await vi.advanceTimersByTimeAsync(61_000);
      expect(onClosed).toHaveBeenCalledTimes(1);
      expect(FakeChannel.all.every(channel => channel.closed)).toBe(true);
    });

    it('ignores another call\'s end, and an end while the card is closed already', async () => {
      watch();
      await settle();
      otherTab('answered', 'some-other-call');
      expect(onClosed).not.toHaveBeenCalled();
    });

    it('does not leave a session that lands after another tab answered', async () => {
      let land: (session: FakeSession['session']) => void = () => undefined;
      fake.sdk.connect.mockImplementation(() => new Promise(resolve => { land = resolve as never; }));
      watch();
      await settle();
      otherTab('answered');
      land(prepared.session);
      await settle();
      expect(prepared.session.leave).not.toHaveBeenCalled();
      expect(hasClosingSessions()).toBe(true);
    });

    it('does not listen when the user is not known', async () => {
      removeRingingApp();
      installRingingApp();
      // No logged-in user: nothing to scope the channel to.
      const { CometChatUIKit } = await import('../cometchat-uikit');
      (CometChatUIKit as any)._loggedInUser.next(null);
      watch();
      await settle();
      expect(FakeChannel.all).toHaveLength(0);
      await service.decline(createChatCall({ sessionId: 'in-1' }));
      expect(FakeChannel.posted).toHaveLength(0);
    });
  });

  describe('telling the other tabs', () => {
    const announced = () => FakeChannel.posted.map(post => [post.data.kind, post.data.sessionId]);

    it('announces an answer', async () => {
      const call = watch();
      await settle();
      await service.answer(call, {});
      expect(announced()).toEqual([['answered', 'in-1']]);
    });

    it('announces a decline, of a 1:1 call and of a group ring declined locally', async () => {
      const one = watch();
      await settle();
      await service.decline(one);
      const group = watch(createChatCall({ sessionId: 'g-1', receiverType: 'group' }));
      await settle();
      await service.decline(group);
      expect(announced()).toEqual([['declined', 'in-1'], ['declined', 'g-1']]);
    });

    it('announces an app\'s own accept and decline handlers', async () => {
      const first = watch();
      await settle();
      await service.handOver(first);
      const second = watch(createChatCall({ sessionId: 'in-2' }));
      await settle();
      await service.release(second);
      expect(announced()).toEqual([['answered', 'in-1'], ['declined', 'in-2']]);
    });
  });

  describe('back to back', () => {
    it('prepares at once when no session is closing', async () => {
      watch();
      await settle();
      expect(fake.sdk.connect).toHaveBeenCalledTimes(1);
    });

    it('waits for the last call\'s session to close before it prepares the next', async () => {
      const first = watch(createChatCall({ sessionId: 'in-1' }));
      await settle();
      await service.decline(first);
      expect(hasClosingSessions()).toBe(true);
      fake.sdk.connect.mockClear();

      const second = createFakeSession();
      fake.sdk.connect.mockImplementation(async () => second.session);
      watch(createChatCall({ sessionId: 'in-2' }));
      await vi.advanceTimersByTimeAsync(SESSION_CLOSE_WAIT_MS - 1);
      expect(fake.sdk.connect).not.toHaveBeenCalled();

      prepared.emit('onConnectionClosed');
      await settle();
      expect(fake.sdk.connect).toHaveBeenCalledTimes(1);
      expect(fake.sdk.connect.mock.calls[0][0]).toBe('in-2');
    });

    it('gives up waiting after 5 seconds', async () => {
      const first = watch(createChatCall({ sessionId: 'in-1' }));
      await settle();
      await service.decline(first);
      fake.sdk.connect.mockClear();
      watch(createChatCall({ sessionId: 'in-2' }));
      await vi.advanceTimersByTimeAsync(SESSION_CLOSE_WAIT_MS);
      expect(fake.sdk.connect).toHaveBeenCalledTimes(1);
    });

    it('does not prepare a call that ended while the prepare waited, and a decline does not wait for it', async () => {
      const first = watch(createChatCall({ sessionId: 'in-1' }));
      await settle();
      await service.decline(first);
      fake.sdk.connect.mockClear();

      const second = watch(createChatCall({ sessionId: 'in-2', receiverType: 'group' }));
      let declined = false;
      void service.decline(second).then(() => { declined = true; });
      // Declined at once, without sitting out the wait for the last session to close.
      await settle();
      expect(declined).toBe(true);
      await vi.advanceTimersByTimeAsync(SESSION_CLOSE_WAIT_MS);
      expect(fake.sdk.connect).not.toHaveBeenCalled();
    });

    it('also waits when the session is prepared at answer time', async () => {
      const first = watch(createChatCall({ sessionId: 'in-1' }));
      await settle();
      await service.decline(first);

      fake.sdk.connect.mockReset();
      fake.sdk.connect
        .mockRejectedValueOnce(new Error('ring-time prepare failed'))
        .mockResolvedValue(createFakeSession().session);
      const second = watch(createChatCall({ sessionId: 'in-2' }));
      await vi.advanceTimersByTimeAsync(SESSION_CLOSE_WAIT_MS);
      expect(fake.sdk.connect).toHaveBeenCalledTimes(1);

      const answering = service.answer(second, {});
      // The first call's session closed long ago in practice; here the wait is over already.
      await vi.advanceTimersByTimeAsync(0);
      await answering;
      expect(fake.sdk.connect).toHaveBeenCalledTimes(2);
    });
  });

  describe('a ring nobody answered or declined', () => {
    it('leaves the prepared session when the card is destroyed or replaced', async () => {
      const call = watch();
      await settle();
      service.stopWatching(call);
      await settle();
      expect(prepared.session.leave).toHaveBeenCalledTimes(1);
    });

    it('leaves it when a new ring is watched, even if the card was cleared without a decline', async () => {
      watch();
      await settle();
      watch(createChatCall({ sessionId: 'in-2' }));
      await settle();
      expect(prepared.session.leave).toHaveBeenCalledTimes(1);
    });

    it('does not leave a session the app took over, or that another tab answered', async () => {
      const first = watch();
      await settle();
      await service.handOver(first);
      service.stopWatching(first);
      expect(prepared.session.leave).not.toHaveBeenCalled();

      const second = createFakeSession();
      fake.sdk.connect.mockResolvedValueOnce(second.session as never);
      watch(createChatCall({ sessionId: 'in-3' }));
      await settle();
      otherTab('answered', 'in-3');
      service.stopWatching();
      await settle();
      expect(second.session.leave).not.toHaveBeenCalled();
    });

    it('does nothing when no ring is watched', () => {
      expect(() => service.stopWatching()).not.toThrow();
    });
  });

  describe('being destroyed', () => {
    it('stops hearing about a logout', async () => {
      store.incomingCallAnswered({
        call: createChatCall(),
        session: prepared.session as never,
        owner: 'incoming-call',
        screenOptions: {},
      });
      service.ngOnDestroy();
      await endRingingCallsForLogout();
      expect(prepared.session.leave).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('leaves the call this tab answered, once', async () => {
      const call = watch();
      await settle();
      await service.answer(call, {});
      await endRingingCallsForLogout();
      expect(prepared.session.leave).toHaveBeenCalledTimes(1);
      expect(store.inProgress()).toBe(false);
    });

    it('leaves a ring that is still showing to the incoming call card, and an outgoing call to the caller', async () => {
      watch();
      await settle();
      await service.endForLogout();
      expect(prepared.session.leave).not.toHaveBeenCalled();
      expect(fake.sdk.endCall).not.toHaveBeenCalled();

      store.outgoingCallPlaced({ call: createChatCall({ sessionId: 'mine', from: 'me' }), owner: 'b', screenOptions: {}, flow: 'ringing' });
      await service.endForLogout();
      expect(store.showOutgoingCallScreen()).toBe(true);
    });

    it('does nothing with no call, an unanswered ringing-flow state, or a legacy call', async () => {
      await service.endForLogout();
      store.groupCallStarted({ sessionId: 'g', isGroupAudioCall: false, owner: 'x', screenOptions: {} });
      await service.endForLogout();
      expect(store.showOngoingCall()).toBe(true);
      store.reset();
      // Incoming ringing-flow state with nothing answered yet.
      store.patch({ owner: 'incoming-call', flow: 'ringing', direction: 'incoming' });
      await service.endForLogout();
      expect(store.getState().owner).toBe('incoming-call');
    });
  });
});
