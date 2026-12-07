/**
 * The callee's side of the ringing flow: the less usual paths. A call with no initiated time, an
 * SDK without `connect` or `endCall`, an answer with nothing watched, a prepare that has to be
 * redone for an audio call, and a status read that comes back after the ring was over.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CALLEE_RING_TIMEOUT_MS, RingingCalleeService } from './ringing-callee.service';
import { STATUS_POLL_MS } from './ringing-call.service';
import { CallStoreService } from './call-store.service';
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

class FakeChannel {
  static all: FakeChannel[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  closed = false;
  constructor(public readonly name: string) {
    FakeChannel.all.push(this);
  }
  postMessage(data: unknown): void {
    FakeChannel.all
      .filter(other => other !== this && other.name === this.name && !other.closed)
      .forEach(other => other.onmessage?.({ data }));
  }
  close(): void {
    this.closed = true;
  }
}

describe('RingingCalleeService, unusual paths', () => {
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

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    FakeChannel.all = [];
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

  it('rings for a call object that has no initiated time at all', () => {
    const call = createChatCall();
    (call as any).getInitiatedAt = undefined;
    expect(service.decide(call, false)).toBe('ring');
  });

  it('counts the 60 seconds from now when the call has no initiated time', async () => {
    const call = createChatCall();
    call.setInitiatedAt(0);
    watch(call);
    await vi.advanceTimersByTimeAsync(CALLEE_RING_TIMEOUT_MS - 1);
    expect(onClosed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  describe('an SDK without the methods', () => {
    it('keeps ringing without preparing when there is no connect, and an answer has no session to hand over', async () => {
      (fake.sdk as any).connect = undefined;
      const call = watch();
      await settle();
      expect(onClosed).not.toHaveBeenCalled();
      await service.answer(call, {});
      expect(store.getState().session).toBeNull();
      expect(store.showOngoingCall()).toBe(true);
    });

    it('reports CALLS_SDK_UNAVAILABLE when there is no endCall to decline or answer busy with', async () => {
      (fake.sdk as any).endCall = undefined;
      const call = watch();
      await settle();
      const result = await service.decline(call);
      expect((result?.error as { code: string }).code).toBe('CALLS_SDK_UNAVAILABLE');
    });
  });

  it('reports an endCall that throws instead of returning an error', async () => {
    fake.sdk.endCall.mockRejectedValue(new Error('offline'));
    const call = watch();
    await settle();
    const result = await service.decline(call);
    expect((result?.error as Error).message).toBe('offline');
  });

  describe('answering with nothing watched', () => {
    it('prepares a session at once and hands it to the store', async () => {
      await service.answer(createChatCall({ sessionId: 'unwatched' }), {});
      expect(fake.sdk.connect).toHaveBeenCalledTimes(1);
      expect(store.getState().session).toBe(prepared.session);
    });

    it('prepares an audio call as VOICE when the ring-time prepare failed', async () => {
      fake.sdk.connect.mockRejectedValueOnce(new Error('ring-time prepare failed'));
      const call = watch(createChatCall({ sessionId: 'in-audio', type: 'audio' }));
      await settle();
      await service.answer(call, {});
      expect(fake.sdk.connect).toHaveBeenCalledTimes(2);
      expect((fake.sdk.connect.mock.calls[1] as unknown as [string, Record<string, unknown>])[1]).toMatchObject({
        sessionType: 'VOICE',
        isPeerCall: true,
      });
    });
  });

  describe('a status that comes back late', () => {
    it('does not close the card again when it was already closed by another tab', async () => {
      const resolvers: ((status: string) => void)[] = [];
      vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => {
        resolvers.push(status => resolve({ ok: true, json: async () => ({ data: [{ status }] }) }));
      })));
      watch();
      await settle();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(resolvers).toHaveLength(1);

      const other = new FakeChannel('cometchat-ringing:app1:me');
      other.postMessage({ kind: 'answered', sessionId: 'in-1', tab: 'other-tab' });
      expect(onClosed).toHaveBeenCalledTimes(1);

      resolvers[0]('cancelled');
      await settle();
      expect(onClosed).toHaveBeenCalledTimes(1);
    });
  });

  describe('stopping a watch', () => {
    it('is idempotent', async () => {
      watch();
      await settle();
      const current = (service as any).current as { stop(): void; closed: boolean };
      current.stop();
      current.stop();
      expect(current.closed).toBe(true);
      expect((service as any).current).toBeNull();
      expect(onClosed).not.toHaveBeenCalled();
    });
  });

  it('prepares a call object that does not say what it is as video', async () => {
    const call = createChatCall();
    (call as any).getType = undefined;
    watch(call);
    await settle();
    expect((fake.sdk.connect.mock.calls[0] as unknown as [string, Record<string, unknown>])[1]).toMatchObject({
      sessionType: 'VIDEO',
    });
  });
});
