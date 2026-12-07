/**
 * ringing-sessions tests: the back-to-back guard. A new prepare waits for the last call's session
 * to report it closed, for a bounded time, and never delays a call when nothing is closing.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  SESSION_CLOSE_WAIT_MS,
  hasClosingSessions,
  releaseSession,
  resetTrackedSessions,
  trackSession,
  waitForClosingSessions,
} from './ringing-sessions';
import { createFakeSession } from '../testing/ringing-fakes';

describe('ringing-sessions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetTrackedSessions();
  });
  afterEach(() => {
    resetTrackedSessions();
    vi.useRealTimers();
  });

  /** Whether `promise` has settled, without waiting for it. */
  async function settled(promise: Promise<void>): Promise<boolean> {
    let done = false;
    void promise.then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    return done;
  }

  it('waits for nothing when no session was tracked', async () => {
    expect(hasClosingSessions()).toBe(false);
    await expect(waitForClosingSessions()).resolves.toBeUndefined();
  });

  it('does not wait for a session that is still in use (tracked, not released)', async () => {
    trackSession(createFakeSession().session);
    expect(hasClosingSessions()).toBe(false);
    await expect(waitForClosingSessions()).resolves.toBeUndefined();
  });

  it('ignores a missing session, and tracking a session twice listens once', () => {
    trackSession(null);
    trackSession(undefined);
    releaseSession(null);
    releaseSession(undefined);
    const fake = createFakeSession();
    trackSession(fake.session);
    trackSession(fake.session);
    expect(fake.listenerCount('onConnectionClosed')).toBe(1);
  });

  it('releasing a session that was never tracked does nothing', async () => {
    releaseSession(createFakeSession().session);
    expect(hasClosingSessions()).toBe(false);
  });

  it('waits for a released session to report onConnectionClosed, then goes on', async () => {
    const fake = createFakeSession();
    trackSession(fake.session);
    releaseSession(fake.session);
    expect(hasClosingSessions()).toBe(true);

    const waiting = waitForClosingSessions();
    expect(await settled(waiting)).toBe(false);

    fake.emit('onConnectionClosed');
    expect(await settled(waiting)).toBe(true);
    expect(hasClosingSessions()).toBe(false);
    // It stops listening once it has closed.
    expect(fake.listenerCount('onConnectionClosed')).toBe(0);
  });

  it('waits for every released session', async () => {
    const a = createFakeSession();
    const b = createFakeSession();
    [a, b].forEach(fake => {
      trackSession(fake.session);
      releaseSession(fake.session);
    });
    const waiting = waitForClosingSessions();
    a.emit('onConnectionClosed');
    expect(await settled(waiting)).toBe(false);
    b.emit('onConnectionClosed');
    expect(await settled(waiting)).toBe(true);
  });

  it('gives up after the wait, and forgets a session that never closes so later calls are not delayed', async () => {
    const fake = createFakeSession();
    trackSession(fake.session);
    releaseSession(fake.session);

    const waiting = waitForClosingSessions();
    await vi.advanceTimersByTimeAsync(SESSION_CLOSE_WAIT_MS - 1);
    expect(await settled(waiting)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await settled(waiting)).toBe(true);

    expect(hasClosingSessions()).toBe(false);
    expect(fake.listenerCount('onConnectionClosed')).toBe(0);
    await expect(waitForClosingSessions()).resolves.toBeUndefined();
  });

  it('takes a wait shorter than the default', async () => {
    const fake = createFakeSession();
    trackSession(fake.session);
    releaseSession(fake.session);
    const waiting = waitForClosingSessions(100);
    await vi.advanceTimersByTimeAsync(100);
    expect(await settled(waiting)).toBe(true);
  });

  it('does not forget a session that closed and was tracked afresh while another one timed out', async () => {
    const closing = createFakeSession();
    const stuck = createFakeSession();
    [closing, stuck].forEach(fake => {
      trackSession(fake.session);
      releaseSession(fake.session);
    });
    const waiting = waitForClosingSessions(100);
    // One closes and is used again, with a new prepare; the other never closes.
    closing.emit('onConnectionClosed');
    trackSession(closing.session);
    await vi.advanceTimersByTimeAsync(100);
    expect(await settled(waiting)).toBe(true);
    // The stuck one is forgotten; the one that is in use again is still tracked and listening.
    expect(stuck.listenerCount('onConnectionClosed')).toBe(0);
    expect(closing.listenerCount('onConnectionClosed')).toBe(1);
  });

  it('forgets everything on reset', () => {
    const fake = createFakeSession();
    trackSession(fake.session);
    releaseSession(fake.session);
    resetTrackedSessions();
    expect(hasClosingSessions()).toBe(false);
    expect(fake.listenerCount('onConnectionClosed')).toBe(0);
  });
});
