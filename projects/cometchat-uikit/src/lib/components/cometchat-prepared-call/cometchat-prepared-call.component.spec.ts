/**
 * CometChatPreparedCallComponent tests: the ongoing screen of a ringing-flow call joins the
 * session prepared while it rang, and ends the call (store, event, outputs) once, also when its
 * connection is lost for good.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatPreparedCallComponent, MAX_LIVE_STATUS_READS } from './cometchat-prepared-call.component';
import { CallStoreService, type RingingSession } from '../../services/call-store.service';
import { CometChatCallEvents } from '../../events/CometChatCallEvents';
import { hasClosingSessions, resetTrackedSessions, trackSession } from '../../services/ringing-sessions';
import { STATUS_POLL_MS } from '../../services/ringing-call.service';
import { installRingingApp, removeRingingApp, stubCallStatus } from '../../testing/ringing-fakes';

type Listener = (...args: unknown[]) => void;

function fakeSession(joinResult: unknown = undefined) {
  const listeners = new Map<string, Listener[]>();
  const session = {
    join: vi.fn().mockResolvedValue(joinResult),
    leave: vi.fn().mockResolvedValue(undefined),
    addEventListener: vi.fn((event: string, listener: Listener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return () => listeners.set(event, (listeners.get(event) ?? []).filter(l => l !== listener));
    }),
  };
  return {
    session: session as unknown as RingingSession & typeof session,
    emit: (event: string, payload?: unknown) => (listeners.get(event) ?? []).forEach(l => l(payload)),
    count: (event: string) => (listeners.get(event) ?? []).length,
  };
}

describe('CometChatPreparedCallComponent', () => {
  let fixture: ComponentFixture<CometChatPreparedCallComponent>;
  let component: CometChatPreparedCallComponent;
  let store: CallStoreService;
  const theCall = { getSessionId: () => 's1' } as unknown as CometChat.Call;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [CometChatPreparedCallComponent] }).compileComponents();
    store = TestBed.inject(CallStoreService);
    fixture = TestBed.createComponent(CometChatPreparedCallComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    fixture.destroy();
    resetTrackedSessions();
  });

  function start(session: RingingSession) {
    store.incomingCallAnswered({ call: theCall, session, owner: 'incoming-call', screenOptions: {} });
    component.session = session;
    component.call = theCall;
    fixture.detectChanges();
  }

  it('joins the prepared session into its call frame, exactly once', async () => {
    const fake = fakeSession();
    start(fake.session);
    fixture.detectChanges();
    const frame = fixture.nativeElement.querySelector('.cometchat-ongoing-call');
    expect(frame).toBeTruthy();
    expect(fake.session.join).toHaveBeenCalledTimes(1);
    expect(fake.session.join).toHaveBeenCalledWith(frame);
  });

  it('ends the call when the session is left: clears the store, publishes ccCallEnded, emits once', () => {
    const fake = fakeSession();
    const ended = vi.fn();
    const published = vi.fn();
    const sub = CometChatCallEvents.ccCallEnded.subscribe(published);
    component.callEnded.subscribe(ended);
    const onCallEnded = vi.fn();
    component.onCallEnded = onCallEnded;
    start(fake.session);

    fake.emit('onSessionLeft');
    fake.emit('onConnectionClosed');

    expect(store.inProgress()).toBe(false);
    expect(published).toHaveBeenCalledTimes(1);
    expect(published).toHaveBeenCalledWith(theCall);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(onCallEnded).toHaveBeenCalledTimes(1);
    sub.unsubscribe();
  });

  it('ends when the prepared session closes under it', () => {
    const fake = fakeSession();
    start(fake.session);
    fake.emit('onConnectionClosed');
    expect(store.inProgress()).toBe(false);
  });

  it('leaves the session when the leave button of the call screen is clicked', () => {
    const fake = fakeSession();
    start(fake.session);
    fake.emit('onLeaveSessionButtonClicked');
    expect(fake.session.leave).toHaveBeenCalledTimes(1);
  });

  it('reports a join error and ends the call', async () => {
    const fake = fakeSession({ error: { name: 'SESSION_CANCELLED', message: 'cancelled' } });
    const onError = vi.fn();
    component.onError = onError;
    start(fake.session);
    await Promise.resolve();
    await Promise.resolve();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(store.inProgress()).toBe(false);
  });

  it('reports a join that throws and ends the call', async () => {
    const fake = fakeSession();
    fake.session.join.mockRejectedValue(new Error('boom'));
    const onError = vi.fn();
    component.onError = onError;
    start(fake.session);
    await Promise.resolve();
    await Promise.resolve();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(store.inProgress()).toBe(false);
  });

  it('releases the session when the call ends, so the next call waits for it to close', () => {
    const fake = fakeSession();
    // The flow tracks a session from the moment it gets it.
    trackSession(fake.session);
    start(fake.session);
    expect(hasClosingSessions()).toBe(false);
    fake.emit('onSessionLeft');
    expect(hasClosingSessions()).toBe(true);
    fake.emit('onConnectionClosed');
    expect(hasClosingSessions()).toBe(false);
  });

  it('stops listening when it is destroyed', () => {
    const fake = fakeSession();
    start(fake.session);
    expect(fake.count('onSessionLeft')).toBe(1);
    fixture.destroy();
    expect(fake.count('onSessionLeft')).toBe(0);
    expect(fake.count('onConnectionClosed')).toBe(0);
  });

  it('joins once even if the view is initialised again', () => {
    const fake = fakeSession();
    start(fake.session);
    component.ngAfterViewInit();
    expect(fake.session.join).toHaveBeenCalledTimes(1);
  });

  it('ends once when a join error arrives after the call already ended', async () => {
    const fake = fakeSession();
    let failJoin: (error: unknown) => void = () => undefined;
    fake.session.join.mockImplementation(() => new Promise((_resolve, reject) => { failJoin = reject; }));
    const onError = vi.fn();
    component.onError = onError;
    start(fake.session);
    fake.emit('onSessionLeft');
    failJoin(new Error('late'));
    await Promise.resolve();
    await Promise.resolve();
    // The call was over already, so the late error is not reported.
    expect(onError).not.toHaveBeenCalled();
  });

  it('ends without an event when it was not given the call', () => {
    const fake = fakeSession();
    const ended = vi.fn();
    const sub = CometChatCallEvents.ccCallEnded.subscribe(ended);
    store.incomingCallAnswered({ call: theCall, session: fake.session, owner: 'incoming-call', screenOptions: {} });
    component.session = fake.session;
    component.call = null;
    fixture.detectChanges();
    fake.emit('onSessionLeft');
    expect(ended).not.toHaveBeenCalled();
    expect(store.inProgress()).toBe(false);
    sub.unsubscribe();
  });

  describe('when the connection is lost', () => {
    let status: ReturnType<typeof stubCallStatus>;
    /** What the Calls SDK reports for a 1:1 call whose connection it gave up on; it reports nothing more. */
    const lostForGood = { name: 'connection.otherError', message: 'item-not-found', recoverable: false };

    beforeEach(() => {
      vi.useFakeTimers();
      installRingingApp();
      status = stubCallStatus('ongoing');
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      removeRingingApp();
    });

    it('ends the call and leaves the session when the connection fails for good', () => {
      const fake = fakeSession();
      const published = vi.fn();
      const sub = CometChatCallEvents.ccCallEnded.subscribe(published);
      start(fake.session);
      fake.emit('onConnectionFailed', lostForGood);
      expect(store.inProgress()).toBe(false);
      expect(published).toHaveBeenCalledTimes(1);
      expect(published).toHaveBeenCalledWith(theCall);
      expect(fake.session.leave).toHaveBeenCalledTimes(1);
      sub.unsubscribe();
    });

    it('keeps the call through a failure the Calls SDK recovers from, reading its status meanwhile', async () => {
      const fake = fakeSession();
      start(fake.session);
      fake.emit('onConnectionFailed', { name: 'connection.passwordRequired', message: 'x', recoverable: true });
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(status.fetch).toHaveBeenCalledTimes(1);
      expect(store.inProgress()).toBe(true);
      expect(fake.session.leave).not.toHaveBeenCalled();
    });

    it('reads the call\'s status while the connection is down, and ends once the call is over', async () => {
      const fake = fakeSession();
      start(fake.session);
      fake.emit('onConnectionLost');
      // The network is down: the reads fail.
      status.set(null);
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 2);
      expect(store.inProgress()).toBe(true);
      status.set('ongoing');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(store.inProgress()).toBe(true);
      // The other person's side ended it.
      status.set('ended');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(store.inProgress()).toBe(false);
      expect(fake.session.leave).toHaveBeenCalledTimes(1);
    });

    it('reads one status at a time, however often the connection is lost', async () => {
      const fake = fakeSession();
      start(fake.session);
      fake.emit('onConnectionLost');
      fake.emit('onConnectionLost');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(status.fetch).toHaveBeenCalledTimes(1);
    });

    it('stops reading the status once the connection is back', async () => {
      const fake = fakeSession();
      start(fake.session);
      fake.emit('onConnectionLost');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      fake.emit('onConnectionRestored');
      status.fetch.mockClear();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 3);
      expect(status.fetch).not.toHaveBeenCalled();
      expect(store.inProgress()).toBe(true);
    });

    it('stops reading once the status has shown the call going for a while, should the Calls SDK never say the connection is back', async () => {
      const fake = fakeSession();
      start(fake.session);
      fake.emit('onConnectionLost');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * MAX_LIVE_STATUS_READS);
      expect(status.fetch).toHaveBeenCalledTimes(MAX_LIVE_STATUS_READS);
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 3);
      expect(status.fetch).toHaveBeenCalledTimes(MAX_LIVE_STATUS_READS);
      expect(store.inProgress()).toBe(true);
    });

    it('stops reading the status when the call ends another way, or the screen goes', async () => {
      const left = fakeSession();
      start(left.session);
      left.emit('onConnectionLost');
      left.emit('onSessionLeft');
      fixture.destroy();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 3);
      expect(status.fetch).not.toHaveBeenCalled();
    });

    it('ends on a failure for good without the call too, but reads no status without it', async () => {
      const fake = fakeSession();
      store.incomingCallAnswered({ call: theCall, session: fake.session, owner: 'incoming-call', screenOptions: {} });
      component.session = fake.session;
      component.call = null;
      fixture.detectChanges();
      fake.emit('onConnectionLost');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 2);
      expect(status.fetch).not.toHaveBeenCalled();
      fake.emit('onConnectionFailed', lostForGood);
      expect(store.inProgress()).toBe(false);
    });
  });

  it('lets other keys through', () => {
    const fake = fakeSession();
    start(fake.session);
    const event = new KeyboardEvent('keydown', { key: 'a' });
    const stop = vi.spyOn(event, 'stopPropagation');
    component.onKeyDown(event);
    expect(stop).not.toHaveBeenCalled();
  });

  it('keeps Escape from reaching the page', () => {
    const fake = fakeSession();
    start(fake.session);
    const event = new KeyboardEvent('keydown', { key: 'Escape' });
    const stop = vi.spyOn(event, 'stopPropagation');
    component.onKeyDown(event);
    expect(stop).toHaveBeenCalled();
  });
});

describe('CometChatPreparedCallComponent template — direction', () => {
  // The call screen is the Calls SDK's own UI; a right-to-left kit or page must not mirror it.
  it('keeps the Calls SDK screen left to right', () => {
    const html = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), 'cometchat-prepared-call.component.html'),
      'utf8'
    );
    const frame = /<div\b[^>]*#callScreenFrame[^>]*>/.exec(html)?.[0] ?? '';
    expect(frame).toContain('dir="ltr"');
  });
});
