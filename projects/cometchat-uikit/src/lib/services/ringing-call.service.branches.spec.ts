/**
 * The caller's side of the ringing flow: the less usual paths. A call placed with no prepared
 * session, an SDK that lacks a method, a request that fails after another call took over, a status
 * read that comes back after the call ended, and the settings the status is read with.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import {
  RingingCallService,
  STATUS_POLL_MS,
  currentRingingContext,
  type PlaceRingingCallOptions,
} from './ringing-call.service';
import { CallStoreService, storeField } from './call-store.service';
import { CometChatUIKit } from '../cometchat-uikit';
import {
  holdNextInitiateCall,
  installFakeCallsSdk,
  letRequestGoOut,
  installRingingApp,
  removeFakeCallsSdk,
  removeRingingApp,
  stubCallStatus,
} from '../testing/ringing-fakes';

function receiver(): CometChat.User {
  const user = new CometChat.User('you');
  user.setName('Name you');
  return user;
}

const initiated = (extra: Record<string, unknown> = {}) => ({
  data: {
    sessionId: 'sess-1', messageId: '77', conversationId: 'c', type: 'video', status: 'initiated',
    initiatedAt: 1, sender: 'me', receiver: 'you', receiverType: 'user', ...extra,
  },
  error: null,
}) as never;

describe('RingingCallService, unusual paths', () => {
  let service: RingingCallService;
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;

  const place = (overrides: Partial<PlaceRingingCallOptions> = {}) =>
    service.placeRingingCall({
      receiver: receiver(), type: 'video', owner: 'b1', screenOptions: {}, context: currentRingingContext(),
      ...overrides,
    });

  /** A `fetch` whose answers the test hands out one at a time. */
  function deferredStatus() {
    const resolvers: ((status: string) => void)[] = [];
    const fetchMock = vi.fn(() => new Promise(resolve => {
      resolvers.push(status => resolve({ ok: true, json: async () => ({ data: [{ status }] }) }));
    }));
    vi.stubGlobal('fetch', fetchMock);
    return { fetchMock, answer: (status: string) => resolvers.shift()!(status) };
  }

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

  describe('the settings the call is read with', () => {
    it('takes the calls host from a call app settings object that has getHost()', () => {
      (CometChatUIKit.uiKitSettings as any).callAppSettings = { getHost: () => 'https://calls.example.com/v3.0' };
      expect(currentRingingContext().host).toBe('https://calls.example.com/v3.0');
    });

    it('has empty app and region, and no user, before the kit is set up', () => {
      removeRingingApp();
      expect(currentRingingContext()).toEqual({ appId: '', region: '', host: null, sender: null });
    });
  });

  describe('a call placed with no prepared session', () => {
    beforeEach(() => {
      fake.sdk.initiateCall.mockImplementation(async () => initiated());
    });

    it('rings, and the status reading ongoing is the answer (nothing to join or leave)', async () => {
      const status = stubCallStatus('initiated');
      expect((await place()).status).toBe('placed');
      expect(store.getState().session).toBeNull();

      status.set('ongoing');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(store.showOngoingCall()).toBe(true);
      // No session means no listener for the answered call to set up, and nothing to throw.
      store.reset();
      await vi.advanceTimersByTimeAsync(0);
    });

    it('cancels a call dropped while placing, with no session to leave', async () => {
      const held = holdNextInitiateCall(fake.sdk);
      const pending = place();
      await letRequestGoOut();
      store.reset();
      held.land();
      expect((await pending).status).toBe('skipped');
      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
    });
  });

  describe('a request that fails', () => {
    it('is CALL_NOT_PLACED when the SDK returns neither a call nor an error', async () => {
      fake.sdk.initiateCall.mockResolvedValueOnce({ data: null, error: null } as never);
      const result = await place();
      if (result.status !== 'failed') throw new Error('should have failed');
      expect((result.error as CometChat.CometChatException).code).toBe('CALL_NOT_PLACED');
      expect(store.inProgress()).toBe(false);
    });

    it('does not reset another call that took the store while the request was out', async () => {
      let fail: (value: unknown) => void = () => undefined;
      fake.sdk.initiateCall.mockImplementationOnce(() => new Promise(resolve => { fail = resolve; }));
      const pending = place();
      // Let the request go out.
      await vi.advanceTimersByTimeAsync(0);
      store.reset();
      store.ringingCallPlacing('other-button', {});
      fail({ data: null, error: { name: 'SOME_ERROR', message: 'nope' } });
      expect((await pending).status).toBe('failed');
      expect(store.getState().owner).toBe('other-button');
    });

    it('does not free the store when the SDK went missing and another call has it', async () => {
      (fake.sdk as any).initiateCall = undefined;
      const pending = place();
      store.reset();
      store.ringingCallPlacing('other-button', {});
      const result = await pending;
      // Dropped while it waited, so it neither places a call nor reports a missing SDK.
      expect(result.status).toBe('skipped');
      expect(store.getState().owner).toBe('other-button');
    });
  });

  describe('cancelling when the SDK has no endCall', () => {
    it('still closes the screen', async () => {
      await place();
      (fake.sdk as any).endCall = undefined;
      await service.endRingingCall('cancelled');
      expect(store.inProgress()).toBe(false);
    });
  });

  describe('the watch', () => {
    it('is stopped once, however often it is asked', async () => {
      await place();
      const stop = (service as any).stopWatchingRing as () => void;
      expect(stop).toBeTypeOf('function');
      stop();
      stop();
      expect((service as any).stopWatchingRing).toBeNull();
      // Stopped: polling is off, and the call is left as it was.
      const status = stubCallStatus('rejected');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS * 2);
      expect(status.fetch).not.toHaveBeenCalled();
      expect(store.showOutgoingCallScreen()).toBe(true);
    });

    it('keeps watching when the store changes in a way that leaves the call ringing', async () => {
      await place();
      store.patch({ owner: 'another-owner' });
      expect(store.showOutgoingCallScreen()).toBe(true);
      const status = stubCallStatus('rejected');
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(status.fetch).toHaveBeenCalledTimes(1);
      expect(store.inProgress()).toBe(false);
    });

    it('ignores a status that comes back after the call was cancelled', async () => {
      const status = deferredStatus();
      await place();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);
      expect(status.fetchMock).toHaveBeenCalledTimes(1);

      await service.endRingingCall('cancelled');
      status.answer('ongoing');
      await vi.advanceTimersByTimeAsync(0);
      expect(store.showOngoingCall()).toBe(false);
      expect(store.inProgress()).toBe(false);
    });

    it('ignores a ring-over status that comes back after the call was answered', async () => {
      const status = deferredStatus();
      await place();
      await vi.advanceTimersByTimeAsync(STATUS_POLL_MS);

      fake.sessions[0].emit('onParticipantJoined');
      expect(store.showOngoingCall()).toBe(true);
      status.answer('rejected');
      await vi.advanceTimersByTimeAsync(0);
      expect(store.showOngoingCall()).toBe(true);
    });
  });

  describe('the store field views the buttons use', () => {
    it('can be read as a read-only signal', () => {
      const field = storeField(store, 'activeCall');
      expect(field.asReadonly()).toBe(field);
    });
  });
});
