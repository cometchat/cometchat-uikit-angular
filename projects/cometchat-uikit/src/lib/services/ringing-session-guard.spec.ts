/**
 * The Calls SDK has one session object, which it re-points at whatever session is live. A leave
 * meant for an earlier call must not cancel the prepare of a newer one.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { RingingCalleeService } from './ringing-callee.service';
import { CallStoreService } from './call-store.service';
import { leaveSession } from './ringing-call.service';
import {
  createChatCall,
  createFakeSession,
  installFakeCallsSdk,
  installRingingApp,
  removeFakeCallsSdk,
  removeRingingApp,
  stubCallStatus,
} from '../testing/ringing-fakes';

describe('leaveSession sessionId guard', () => {
  it('leaves the session when it is still the call meant', async () => {
    const fake = createFakeSession({ sessionId: 'call-a' });
    await leaveSession(fake.session, 'call-a');
    expect(fake.session.leave).toHaveBeenCalledTimes(1);
  });

  it('leaves a session that names no call, as before', async () => {
    const fake = createFakeSession();
    await leaveSession(fake.session, 'call-a');
    expect(fake.session.leave).toHaveBeenCalledTimes(1);
  });

  it('leaves a newer call\'s session alone when a late leave names an earlier call', async () => {
    const fake = createFakeSession({ sessionId: 'call-b' });
    await leaveSession(fake.session, 'call-a');
    expect(fake.session.leave).not.toHaveBeenCalled();
  });
});

describe('RingingCalleeService late leave', () => {
  let service: RingingCalleeService;
  let store: CallStoreService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    TestBed.resetTestingModule();
    installRingingApp();
    stubCallStatus('initiated');
    store = TestBed.inject(CallStoreService);
    service = TestBed.inject(RingingCalleeService);
  });

  afterEach(() => {
    service.stopWatching();
    store.reset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();
  });

  it('does not cancel a newer call\'s prepare when an earlier call\'s prepare lands after its ring ended', async () => {
    // The prepare of call A lands after A was dropped, by when the SDK's one session object
    // describes call B.
    const shared = createFakeSession({ sessionId: 'call-b' });
    const fake = installFakeCallsSdk({ sessions: [shared] });
    let land: (session: unknown) => void = () => undefined;
    fake.sdk.connect.mockImplementationOnce(() => new Promise(resolve => { land = resolve; }));

    const onClosed = vi.fn();
    const callA = createChatCall({ sessionId: 'call-a' });
    service.watch(callA, { onClosed });
    await vi.advanceTimersByTimeAsync(0);
    // The caller of A gives up while A is still preparing.
    service.stopWatching(callA);
    land(shared.session);
    await vi.advanceTimersByTimeAsync(0);

    expect(shared.session.leave).not.toHaveBeenCalled();
  });

  it('still leaves its own session when the prepare lands after the ring ended', async () => {
    const own = createFakeSession({ sessionId: 'call-a' });
    const fake = installFakeCallsSdk({ sessions: [own] });
    let land: (session: unknown) => void = () => undefined;
    fake.sdk.connect.mockImplementationOnce(() => new Promise(resolve => { land = resolve; }));

    const callA = createChatCall({ sessionId: 'call-a' });
    service.watch(callA, { onClosed: vi.fn() });
    await vi.advanceTimersByTimeAsync(0);
    service.stopWatching(callA);
    land(own.session);
    await vi.advanceTimersByTimeAsync(0);

    expect(own.session.leave).toHaveBeenCalledTimes(1);
  });
});
