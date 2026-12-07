/**
 * ringing-lifecycle tests: ending calls on logout, and telling the user's other tabs that a ring
 * was answered or declined.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  LOGOUT_CALL_WAIT_MS,
  announceRingEnd,
  endRingingCallsForLogout,
  listenForRingEnd,
  onRingingLogout,
} from './ringing-lifecycle';

describe('endRingingCallsForLogout', () => {
  const unregister: (() => void)[] = [];
  const register = (handler: () => Promise<void> | void) => {
    const off = onRingingLogout(handler);
    unregister.push(off);
    return off;
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    unregister.splice(0).forEach(off => off());
    vi.useRealTimers();
  });

  it('returns at once with nothing registered', async () => {
    await expect(endRingingCallsForLogout()).resolves.toBeUndefined();
  });

  it('runs every handler together and waits for them', async () => {
    const order: string[] = [];
    let finishSlow: () => void = () => undefined;
    register(() => {
      order.push('fast');
    });
    register(
      () =>
        new Promise<void>(resolve => {
          order.push('slow started');
          finishSlow = () => {
            order.push('slow done');
            resolve();
          };
        })
    );

    let done = false;
    void endRingingCallsForLogout().then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    // Both started, though the slow one is not finished.
    expect(order).toEqual(['fast', 'slow started']);
    expect(done).toBe(false);

    finishSlow();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
    expect(order).toEqual(['fast', 'slow started', 'slow done']);
  });

  it('does not run a handler that was unregistered', async () => {
    const handler = vi.fn();
    const off = register(handler);
    off();
    await endRingingCallsForLogout();
    expect(handler).not.toHaveBeenCalled();
  });

  it('swallows a handler that throws or rejects, and still runs the others', async () => {
    const after = vi.fn();
    register(() => {
      throw new Error('sync');
    });
    register(async () => {
      throw new Error('async');
    });
    register(after);
    await expect(endRingingCallsForLogout()).resolves.toBeUndefined();
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('gives up after 3 seconds if a handler is still working, so logout is never held up', async () => {
    register(() => new Promise<void>(() => undefined));
    let done = false;
    void endRingingCallsForLogout().then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(LOGOUT_CALL_WAIT_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
    expect(LOGOUT_CALL_WAIT_MS).toBe(3_000);
  });

  it('takes a shorter wait', async () => {
    register(() => new Promise<void>(() => undefined));
    let done = false;
    void endRingingCallsForLogout(50).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(50);
    expect(done).toBe(true);
  });
});

describe('telling other tabs', () => {
  /** A BroadcastChannel that delivers to the other instances of the same name, as a browser does. */
  class FakeChannel {
    static all: FakeChannel[] = [];
    static posted: { name: string; data: unknown }[] = [];
    onmessage: ((event: { data: unknown }) => void) | null = null;
    closed = false;
    constructor(public readonly name: string) {
      FakeChannel.all.push(this);
    }
    postMessage(data: unknown): void {
      if (this.closed) throw new Error('closed');
      FakeChannel.posted.push({ name: this.name, data });
      FakeChannel.all
        .filter(other => other !== this && other.name === this.name && !other.closed)
        .forEach(other => other.onmessage?.({ data }));
    }
    close(): void {
      this.closed = true;
    }
  }

  beforeEach(() => {
    FakeChannel.all = [];
    FakeChannel.posted = [];
    vi.stubGlobal('BroadcastChannel', FakeChannel);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** What another tab would post. */
  const fromOtherTab = (kind: unknown, sessionId: unknown, name = 'cometchat-ringing:app1:me') => {
    const other = new FakeChannel(name);
    other.postMessage({ kind, sessionId, tab: 'some-other-tab' });
    other.close();
  };

  it('announces on a channel of this app and user, tagged with this tab, and closes it', () => {
    announceRingEnd('answered', 's1', 'me', 'app1');
    expect(FakeChannel.posted).toHaveLength(1);
    expect(FakeChannel.posted[0].name).toBe('cometchat-ringing:app1:me');
    expect(FakeChannel.posted[0].data).toMatchObject({ kind: 'answered', sessionId: 's1' });
    expect(typeof (FakeChannel.posted[0].data as { tab: string }).tab).toBe('string');
    expect(FakeChannel.all[0].closed).toBe(true);
  });

  it('tells a listening tab, once per message, with the kind', () => {
    const onEnded = vi.fn();
    listenForRingEnd('s1', 'me', 'app1', onEnded);
    fromOtherTab('declined', 's1');
    fromOtherTab('answered', 's1');
    expect(onEnded.mock.calls).toEqual([['declined'], ['answered']]);
  });

  it('ignores another call, another user or app, a malformed message and its own tab', () => {
    const onEnded = vi.fn();
    listenForRingEnd('s1', 'me', 'app1', onEnded);
    fromOtherTab('answered', 'other-session');
    fromOtherTab('answered', 's1', 'cometchat-ringing:app1:someone-else');
    fromOtherTab('answered', 's1', 'cometchat-ringing:app2:me');
    fromOtherTab('shrugged', 's1');
    const raw = new FakeChannel('cometchat-ringing:app1:me');
    raw.postMessage(null);
    raw.postMessage('text');
    raw.close();
    // This tab's own announcement (the same tab id) is not for this tab.
    announceRingEnd('answered', 's1', 'me', 'app1');
    expect(onEnded).not.toHaveBeenCalled();
  });

  it('stops listening, and closes its channel, when told to', () => {
    const onEnded = vi.fn();
    const stop = listenForRingEnd('s1', 'me', 'app1', onEnded);
    const channel = FakeChannel.all[0];
    stop();
    expect(channel.closed).toBe(true);
    expect(channel.onmessage).toBeNull();
    fromOtherTab('answered', 's1');
    expect(onEnded).not.toHaveBeenCalled();
  });

  it('does nothing where BroadcastChannel is missing', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    expect(() => announceRingEnd('answered', 's1', 'me', 'app1')).not.toThrow();
    const stop = listenForRingEnd('s1', 'me', 'app1', vi.fn());
    expect(() => stop()).not.toThrow();
    expect(FakeChannel.all).toHaveLength(0);
  });

  it('copes with a BroadcastChannel that cannot be built or posted to', () => {
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        constructor() {
          throw new Error('denied');
        }
      }
    );
    expect(() => announceRingEnd('declined', 's1', 'me', 'app1')).not.toThrow();
    expect(() => listenForRingEnd('s1', 'me', 'app1', vi.fn())()).not.toThrow();

    const closed: boolean[] = [];
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        postMessage(): void {
          throw new Error('cannot clone');
        }
        close(): void {
          closed.push(true);
        }
      }
    );
    expect(() => announceRingEnd('declined', 's1', 'me', 'app1')).not.toThrow();
    // The channel is closed even when the post failed.
    expect(closed).toEqual([true]);
  });
});
