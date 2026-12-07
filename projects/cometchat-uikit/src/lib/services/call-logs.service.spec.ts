/**
 * CallLogsService Tests
 *
 * Categories: Initialization, Signal Defaults, Configuration Methods,
 *             fetchCallLogs (Success/Error), fetchNextCallLogs (Pagination),
 *             Call Initiation (ringing flow), cancelOutgoingCall (ringing flow),
 *             initialize/cleanup, Error Handling, Null/Edge Cases
 *
 * Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.8, 14.4, 14.5, 15.7
 *
 * Uses real CometChat SDK models. The Calls SDK is a fake with the 5.1 ringing methods, which every
 * 1:1 call rings through, and the call log request builder: the real one has a JitsiMeetJS runtime
 * dependency that doesn't exist in jsdom.
 *
 * @module services/call-logs
 */

// ==================== Imports ====================

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { ensureSdkReady, sdkCleanup, fetchTestUser, fetchTestGroup } from '../test-setup';
import { CallLogsService } from './call-logs.service';
import { CallStoreService } from './call-store.service';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { States } from '../Enums/Enums';
import { CometChatCallEvents } from '../events/CometChatCallEvents';
import { CometChatMessageEvents } from '../events/CometChatMessageEvents';
import { _setCallsSDKForTesting } from '../CometChatCalls';
import {
  installFakeCallsSdk,
  installRingingApp,
  removeFakeCallsSdk,
  removeRingingApp,
  stubCallStatus,
} from '../testing/ringing-fakes';

// ==================== Calls SDK fake (JitsiMeetJS workaround) ====================

/**
 * Tracks all built CallLogRequest instances so tests can control fetchNext behavior.
 * Each call to .build() pushes the resulting request object here.
 */
const builtRequests: { fetchNext: ReturnType<typeof vi.fn> }[] = [];

/** The Calls SDK's call log request builder, for the default builder path. */
class MockCallLogRequestBuilder {
  private _limit = 30;
  private _category = '';
  private _authToken = '';
  setLimit(limit: number) {
    this._limit = limit;
    return this;
  }
  setCallCategory(cat: string) {
    this._category = cat;
    return this;
  }
  setAuthToken(token: string) {
    this._authToken = token;
    return this;
  }
  build() {
    const request = { fetchNext: vi.fn().mockResolvedValue([]) };
    builtRequests.push(request);
    return request;
  }
}

// ==================== Helpers ====================

/** Creates a mock call log object (as returned by the Calls SDK). */
function createMockCallLog(overrides: Record<string, any> = {}): any {
  return {
    sessionId: overrides['sessionId'] ?? 'session_' + Math.random().toString(36).slice(2),
    initiator: overrides['initiator'] ?? { uid: 'user1', name: 'User 1' },
    receiver: overrides['receiver'] ?? { uid: 'user2', name: 'User 2' },
    type: overrides['type'] ?? 'audio',
    status: overrides['status'] ?? 'ended',
    initiatedAt: overrides['initiatedAt'] ?? Date.now() / 1000,
    endedAt: overrides['endedAt'] ?? Date.now() / 1000,
    ...overrides,
  };
}

/** Creates a mock CallLogRequest with controllable fetchNext behavior. */
function createMockCallLogRequest(fetchNextFn: () => Promise<any[]>): any {
  return { fetchNext: vi.fn(fetchNextFn) };
}

/** Creates a mock CallLogRequestBuilder that returns a given request. */
function createMockBuilder(request: any): any {
  return { build: vi.fn(() => request) };
}

/**
 * Runs fetchCallLogs with fake timers.
 * The service has a MIN_SHIMMER_TIME (1000ms) setTimeout internally.
 */
async function runFetchCallLogs(service: CallLogsService): Promise<void> {
  const promise = service.fetchCallLogs();
  await vi.advanceTimersByTimeAsync(1500);
  await promise;
}

// ==================== Tests ====================

describe('CallLogsService', () => {
  let service: CallLogsService;
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;
  let testUser: CometChat.User;
  let testUser2: CometChat.User;
  let testGroup: CometChat.Group;

  // Store original subjects for restoration
  let originalCcCallEnded: Subject<CometChat.Call>;
  let originalCcMessageSent: Subject<any>;

  beforeAll(async () => {
    await ensureSdkReady();
    testUser = await fetchTestUser('superhero1');
    testUser2 = await fetchTestUser('superhero2');
    testGroup = await fetchTestGroup('supergroup');
  }, 30000);

  afterAll(async () => {
    await sdkCleanup();
  }, 30000);

  beforeEach(() => {
    vi.useFakeTimers();

    // Save original subjects
    originalCcCallEnded = CometChatCallEvents.ccCallEnded;
    originalCcMessageSent = CometChatMessageEvents.ccMessageSent;

    // Replace with fresh subjects for test isolation
    CometChatCallEvents.ccCallEnded = new Subject<CometChat.Call>();
    CometChatMessageEvents.ccMessageSent = new Subject<any>();

    // Clear built requests tracker
    builtRequests.length = 0;

    installRingingApp();
    fake = installFakeCallsSdk();
    Object.assign(fake.sdk, { CallLogRequestBuilder: MockCallLogRequestBuilder });
    stubCallStatus('initiated');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [CallLogsService],
    });
    service = TestBed.inject(CallLogsService);
    store = TestBed.inject(CallStoreService);
  });

  afterEach(() => {
    service.cleanup();
    store.reset();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();

    // Restore original subjects
    CometChatCallEvents.ccCallEnded = originalCcCallEnded;
    CometChatMessageEvents.ccMessageSent = originalCcMessageSent;
  });

  // ==================== Initialization & Signal Defaults ====================

  describe('Initialization', () => {
    it('should be injectable via TestBed when explicitly provided', () => {
      expect(service).toBeTruthy();
      expect(service).toBeInstanceOf(CallLogsService);
    });

    it('should have initial state as loading', () => {
      expect(service.state()).toBe(States.loading);
    });

    it('should have empty call logs initially', () => {
      expect(service.callLogs()).toEqual([]);
    });

    it('should have hasMore as true initially', () => {
      expect(service.hasMore()).toBe(true);
    });

    it('should have showOutgoingCallScreen as false initially', () => {
      expect(service.showOutgoingCallScreen()).toBe(false);
    });

    it('should have showOngoingCall as false initially', () => {
      expect(service.showOngoingCall()).toBe(false);
    });

    it('should have activeCallObject as null initially', () => {
      expect(service.activeCallObject()).toBeNull();
    });

    it('should have sessionId as null initially', () => {
      expect(service.sessionId()).toBeNull();
    });
  });

  // ==================== Configuration Methods ====================

  describe('Configuration Methods', () => {
    it('should accept a custom CallLogRequestBuilder via setCallLogRequestBuilder', async () => {
      const mockLogs = [createMockCallLog()];
      const mockRequest = createMockCallLogRequest(async () => mockLogs);
      const mockBuilder = createMockBuilder(mockRequest);

      service.setCallLogRequestBuilder(mockBuilder);
      await runFetchCallLogs(service);

      expect(mockBuilder.build).toHaveBeenCalledOnce();
      expect(service.callLogs()).toEqual(mockLogs);
    });

    it('should reset internal request when a new builder is set', async () => {
      const mockRequest1 = createMockCallLogRequest(async () => [
        createMockCallLog({ sessionId: 'a' }),
      ]);
      const mockBuilder1 = createMockBuilder(mockRequest1);
      service.setCallLogRequestBuilder(mockBuilder1);
      await runFetchCallLogs(service);
      expect(service.callLogs().length).toBe(1);

      const mockRequest2 = createMockCallLogRequest(async () => [
        createMockCallLog({ sessionId: 'b' }),
        createMockCallLog({ sessionId: 'c' }),
      ]);
      const mockBuilder2 = createMockBuilder(mockRequest2);
      service.setCallLogRequestBuilder(mockBuilder2);
      await runFetchCallLogs(service);

      expect(mockBuilder2.build).toHaveBeenCalledOnce();
      expect(service.callLogs().length).toBe(2);
    });

    it('should set logged-in user without throwing', () => {
      expect(() => service.setLoggedInUser(testUser)).not.toThrow();
    });

    it('should set onError callback without throwing', () => {
      expect(() => service.setOnError(vi.fn())).not.toThrow();
    });

    it('should clear onError callback when null is passed', async () => {
      const callback = vi.fn();
      service.setOnError(callback);
      service.setOnError(null);

      const mockRequest = createMockCallLogRequest(async () => {
        throw new Error('test');
      });
      const mockBuilder = createMockBuilder(mockRequest);
      service.setCallLogRequestBuilder(mockBuilder);
      await runFetchCallLogs(service);

      expect(callback).not.toHaveBeenCalled();
    });
  });

  // ==================== fetchCallLogs - Success ====================

  describe('fetchCallLogs - Success', () => {
    it('should fetch call logs and set state to loaded when results are returned', async () => {
      const mockLogs = [createMockCallLog(), createMockCallLog(), createMockCallLog()];
      const mockRequest = createMockCallLogRequest(async () => mockLogs);
      const mockBuilder = createMockBuilder(mockRequest);

      service.setCallLogRequestBuilder(mockBuilder);
      await runFetchCallLogs(service);

      expect(service.callLogs()).toEqual(mockLogs);
      expect(service.callLogs().length).toBe(3);
      expect(service.state()).toBe(States.loaded);
    });

    it('should set state to empty when no results are returned', async () => {
      const mockRequest = createMockCallLogRequest(async () => []);
      const mockBuilder = createMockBuilder(mockRequest);

      service.setCallLogRequestBuilder(mockBuilder);
      await runFetchCallLogs(service);

      expect(service.callLogs()).toEqual([]);
      expect(service.state()).toBe(States.empty);
      expect(service.hasMore()).toBe(false);
    });

    it('should clear existing call logs before fetching new ones', async () => {
      const mockLogs1 = [createMockCallLog()];
      const mockRequest1 = createMockCallLogRequest(async () => mockLogs1);
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest1));
      await runFetchCallLogs(service);
      expect(service.callLogs().length).toBe(1);

      const mockLogs2 = [createMockCallLog(), createMockCallLog()];
      const mockRequest2 = createMockCallLogRequest(async () => mockLogs2);
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest2));
      await runFetchCallLogs(service);

      expect(service.callLogs().length).toBe(2);
      expect(service.callLogs()).toEqual(mockLogs2);
    });

    it('should use default builder when no custom builder is set (uses logged-in user auth token)', async () => {
      service.setLoggedInUser(testUser);
      await runFetchCallLogs(service);

      // Default builder from mock returns empty array
      expect(service.state()).toBe(States.empty);
      // Verify a request was built via the mock CallLogRequestBuilder
      expect(builtRequests.length).toBeGreaterThanOrEqual(1);
    });

    it('should call fetchNext() on the built request', async () => {
      const mockRequest = createMockCallLogRequest(async () => [createMockCallLog()]);
      const mockBuilder = createMockBuilder(mockRequest);

      service.setCallLogRequestBuilder(mockBuilder);
      await runFetchCallLogs(service);

      expect(mockRequest.fetchNext).toHaveBeenCalled();
    });
  });

  // ==================== fetchCallLogs - Error ====================

  describe('fetchCallLogs - Error', () => {
    it('should set state to error when SDK rejects', async () => {
      const mockRequest = createMockCallLogRequest(async () => {
        throw new Error('SDK fetch failed');
      });
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest));
      await runFetchCallLogs(service);

      expect(service.state()).toBe(States.error);
    });

    it('should call onError callback when SDK rejects', async () => {
      const onErrorSpy = vi.fn();
      service.setOnError(onErrorSpy);

      const mockRequest = createMockCallLogRequest(async () => {
        throw new Error('Network error');
      });
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest));
      await runFetchCallLogs(service);

      expect(onErrorSpy).toHaveBeenCalledOnce();
      expect(onErrorSpy.mock.calls[0][0]).toBeDefined();
    });

    it('should handle CometChatException errors and forward to onError', async () => {
      const onErrorSpy = vi.fn();
      service.setOnError(onErrorSpy);

      const sdkError = new CometChat.CometChatException({
        code: 'ERR_FETCH',
        message: 'Fetch failed',
      });
      const mockRequest = createMockCallLogRequest(async () => {
        throw sdkError;
      });
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest));
      await runFetchCallLogs(service);

      expect(onErrorSpy).toHaveBeenCalledOnce();
      expect(service.state()).toBe(States.error);
    });

    it('should handle non-Error thrown values (string)', async () => {
      const onErrorSpy = vi.fn();
      service.setOnError(onErrorSpy);

      const mockRequest = createMockCallLogRequest(async () => {
        throw 'string error';
      });
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest));
      await runFetchCallLogs(service);

      expect(onErrorSpy).toHaveBeenCalledOnce();
      expect(service.state()).toBe(States.error);
    });

    it('should not throw when onError is not set and SDK rejects', async () => {
      const mockRequest = createMockCallLogRequest(async () => {
        throw new Error('No callback');
      });
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest));

      await expect(runFetchCallLogs(service)).resolves.toBeUndefined();
      expect(service.state()).toBe(States.error);
    });
  });

  // ==================== fetchNextCallLogs - Pagination ====================

  describe('fetchNextCallLogs - Pagination', () => {
    it('should append new call logs to existing list', async () => {
      const initialLogs = [createMockCallLog({ sessionId: 'log1' })];
      const mockRequest = createMockCallLogRequest(async () => initialLogs);
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest));
      await runFetchCallLogs(service);
      expect(service.callLogs().length).toBe(1);

      const nextLogs = [
        createMockCallLog({ sessionId: 'log2' }),
        createMockCallLog({ sessionId: 'log3' }),
      ];
      mockRequest.fetchNext.mockResolvedValueOnce(nextLogs);

      const result = await service.fetchNextCallLogs();

      expect(result).toBe(true);
      expect(service.callLogs().length).toBe(3);
      expect(service.hasMore()).toBe(true);
    });

    it('should return false and set hasMore to false when no more results', async () => {
      const initialLogs = [createMockCallLog()];
      const mockRequest = createMockCallLogRequest(async () => initialLogs);
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest));
      await runFetchCallLogs(service);

      mockRequest.fetchNext.mockResolvedValueOnce([]);
      const result = await service.fetchNextCallLogs();

      expect(result).toBe(false);
      expect(service.hasMore()).toBe(false);
    });

    it('should return false when callLogRequest is null (no initial fetch)', async () => {
      const result = await service.fetchNextCallLogs();
      expect(result).toBe(false);
    });

    it('should handle error during pagination and keep existing items', async () => {
      const initialLogs = [createMockCallLog()];
      const mockRequest = createMockCallLogRequest(async () => initialLogs);
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest));
      await runFetchCallLogs(service);
      expect(service.callLogs().length).toBe(1);
      expect(service.state()).toBe(States.loaded);

      mockRequest.fetchNext.mockRejectedValueOnce(new Error('Pagination failed'));
      const onErrorSpy = vi.fn();
      service.setOnError(onErrorSpy);

      const result = await service.fetchNextCallLogs();

      expect(result).toBe(false);
      expect(service.callLogs().length).toBe(1); // Keeps existing items
      expect(service.state()).toBe(States.loaded); // Does NOT change to error
      expect(onErrorSpy).toHaveBeenCalledOnce();
    });

    it('should set state to error during pagination when no existing items', async () => {
      const mockRequest = createMockCallLogRequest(async () => []);
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest));
      await runFetchCallLogs(service);
      // callLogs is [], state is empty

      mockRequest.fetchNext.mockRejectedValueOnce(new Error('fail'));
      const result = await service.fetchNextCallLogs();

      expect(result).toBe(false);
      expect(service.state()).toBe(States.error);
    });

    it('should prevent concurrent fetchNext calls (isFetching guard)', async () => {
      const initialLogs = [createMockCallLog()];
      let resolveSlowFetch!: (value: any[]) => void;
      const slowFetchPromise = new Promise<any[]>(resolve => {
        resolveSlowFetch = resolve;
      });

      const mockRequest = createMockCallLogRequest(async () => initialLogs);
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest));
      await runFetchCallLogs(service);

      mockRequest.fetchNext.mockReturnValueOnce(slowFetchPromise);

      // Start first pagination
      const firstFetch = service.fetchNextCallLogs();
      // Second call while first is in progress — should return false immediately
      const secondResult = await service.fetchNextCallLogs();
      expect(secondResult).toBe(false);

      // Resolve the first fetch
      resolveSlowFetch([createMockCallLog()]);
      const firstResult = await firstFetch;
      expect(firstResult).toBe(true);
    });
  });

  // ==================== Call Initiation (ringing flow) ====================

  /** The owner id these call logs place their calls as. */
  const placer = (): string => (service as unknown as { placerId: string }).placerId;

  describe('Call Initiation through the Calls SDK ringing flow', () => {
    it('should ring a user with an audio call through the Calls SDK, not CometChat.initiateCall', async () => {
      vi.mocked(CometChat.initiateCall).mockClear();
      service.setLoggedInUser(testUser);

      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());

      expect(fake.sdk.initiateCall).toHaveBeenCalledWith(
        testUser2.getUid(),
        expect.objectContaining({ type: 'audio', receiverType: 'user' })
      );
      expect(CometChat.initiateCall).not.toHaveBeenCalled();
      expect(service.activeCallObject()?.getSessionId()).toBe('sess-1');
      expect(service.showOutgoingCallScreen()).toBe(true);
      expect(store.getState().owner).toBe(placer());
      expect(store.flow()).toBe('ringing');
    });

    it('should ring a user with a video call', async () => {
      await service.initiateCall(CometChat.CALL_TYPE.VIDEO, testUser2.getUid());

      expect(fake.sdk.initiateCall).toHaveBeenCalledWith(
        testUser2.getUid(),
        expect.objectContaining({ type: 'video' })
      );
      expect(service.showOutgoingCallScreen()).toBe(true);
    });

    it('should give the outgoing call screen the user it is given', async () => {
      const bob = new CometChat.User('bob');
      bob.setName('Bob');

      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, 'bob', bob);

      expect(service.activeCallObject()?.getReceiver()).toBe(bob);
    });

    it('should freeze the settings it was given into the prepared session', async () => {
      service.setCallSettings({ layout: 'SPOTLIGHT' });

      await service.initiateCall(CometChat.CALL_TYPE.VIDEO, testUser2.getUid());

      const [, options] = fake.sdk.initiateCall.mock.calls[0] as unknown as [string, { sessionSettings: Record<string, unknown> }];
      expect(options.sessionSettings).toMatchObject({ layout: 'SPOTLIGHT', sessionType: 'VIDEO', isPeerCall: true });
    });

    it('should publish ccOutgoingCall for the placed call, as the call buttons do, and no message event', async () => {
      const outgoing: CometChat.Call[] = [];
      const sent: unknown[] = [];
      const subs = [
        CometChatCallEvents.ccOutgoingCall.subscribe(c => outgoing.push(c)),
        CometChatMessageEvents.ccMessageSent.subscribe(e => sent.push(e)),
      ];

      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());

      expect(outgoing).toEqual([service.activeCallObject()]);
      expect(sent).toEqual([]);
      subs.forEach(sub => sub.unsubscribe());
    });

    it('should forward a call the Calls SDK could not place to onError, and stay idle', async () => {
      const onErrorSpy = vi.fn();
      service.setOnError(onErrorSpy);
      fake.sdk.initiateCall.mockResolvedValueOnce({
        data: null,
        error: { name: 'USER_NOT_FOUND', message: 'No such user' },
      } as never);

      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, 'nobody');

      expect(onErrorSpy).toHaveBeenCalledOnce();
      expect(onErrorSpy.mock.calls[0][0]).toMatchObject({ code: 'USER_NOT_FOUND' });
      expect(service.activeCallObject()).toBeNull();
      expect(service.showOutgoingCallScreen()).toBe(false);
      expect(store.inProgress()).toBe(false);
    });

    it('should report CALLS_SDK_UNAVAILABLE on a Calls SDK without the ringing methods, with no Chat SDK fallback', async () => {
      vi.mocked(CometChat.initiateCall).mockClear();
      _setCallsSDKForTesting({ CallLogRequestBuilder: MockCallLogRequestBuilder });
      const onErrorSpy = vi.fn();
      service.setOnError(onErrorSpy);

      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());

      expect(onErrorSpy.mock.calls[0][0]).toMatchObject({ code: 'CALLS_SDK_UNAVAILABLE' });
      expect(CometChat.initiateCall).not.toHaveBeenCalled();
      expect(store.inProgress()).toBe(false);
    });

    it('should place nothing while another call is in progress', async () => {
      store.outgoingCallPlaced({ call: new CometChat.Call('x', 'audio', 'user'), owner: 'call-buttons-1', screenOptions: {} });

      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());

      expect(fake.sdk.initiateCall).not.toHaveBeenCalled();
      expect(store.getState().owner).toBe('call-buttons-1');
    });
  });

  // ==================== The call in the store ====================

  describe('the call in the store', () => {
    it('should not show a call another component placed', () => {
      store.outgoingCallPlaced({ call: new CometChat.Call('x', 'audio', 'user'), owner: 'call-buttons-1', screenOptions: {} });

      expect(service.showOutgoingCallScreen()).toBe(false);
      expect(service.activeCallObject()).toBeNull();
    });

    it('should show the ongoing call once the call it placed is answered', async () => {
      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());

      fake.sessions[0].emit('onParticipantJoined');

      expect(service.showOutgoingCallScreen()).toBe(false);
      expect(service.showOngoingCall()).toBe(true);
      expect(service.sessionId()).toBe('sess-1');
    });

    it('should close the outgoing call when the ring ends', async () => {
      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());

      fake.sessions[0].emit('onConnectionClosed');

      expect(service.showOutgoingCallScreen()).toBe(false);
      expect(service.activeCallObject()).toBeNull();
    });

    it('should reset the call it placed when ccCallEnded is emitted', async () => {
      service.initialize();
      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());
      fake.sessions[0].emit('onParticipantJoined');

      CometChatCallEvents.ccCallEnded.next({} as CometChat.Call);

      expect(service.showOngoingCall()).toBe(false);
      expect(service.sessionId()).toBeNull();
      expect(service.activeCallObject()).toBeNull();
    });
  });

  // ==================== cancelOutgoingCall (ringing flow) ====================

  describe('cancelOutgoingCall through the Calls SDK', () => {
    it('should do nothing when no active call exists', async () => {
      await service.cancelOutgoingCall();
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      expect(service.activeCallObject()).toBeNull();
      expect(service.showOutgoingCallScreen()).toBe(false);
    });

    it('should not cancel a call another component placed', async () => {
      store.outgoingCallPlaced({
        call: new CometChat.Call('x', 'audio', 'user'),
        owner: 'call-buttons-1',
        screenOptions: {},
        flow: 'ringing',
      });

      await service.cancelOutgoingCall();

      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      expect(store.inProgress()).toBe(true);
    });

    it('should cancel the ringing call through the Calls SDK and reset state', async () => {
      vi.mocked(CometChat.rejectCall).mockClear();
      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());
      expect(service.showOutgoingCallScreen()).toBe(true);

      await service.cancelOutgoingCall();

      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
      expect(CometChat.rejectCall).not.toHaveBeenCalled();
      expect(service.activeCallObject()).toBeNull();
      expect(service.showOutgoingCallScreen()).toBe(false);
    });

    it('should publish ccCallRejected for the cancelled call', async () => {
      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());
      const placed = service.activeCallObject();
      const rejected: CometChat.Call[] = [];
      const sub = CometChatCallEvents.ccCallRejected.subscribe(c => rejected.push(c));

      await service.cancelOutgoingCall();

      expect(rejected).toEqual([placed]);
      sub.unsubscribe();
    });

    it('should forward a cancel the Calls SDK refused to onError, and still close', async () => {
      const onErrorSpy = vi.fn();
      service.setOnError(onErrorSpy);
      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());
      fake.sdk.endCall.mockResolvedValueOnce({ data: null, error: { name: 'NETWORK', message: 'offline' } } as never);

      await service.cancelOutgoingCall();

      expect(onErrorSpy).toHaveBeenCalledOnce();
      expect(service.showOutgoingCallScreen()).toBe(false);
    });
  });

  // ==================== initialize / cleanup ====================

  describe('initialize and cleanup', () => {
    it('should make sure the call buttons\' call listener is on, on initialize', () => {
      vi.mocked(CometChat.addCallListener).mockClear();
      service.initialize();
      expect(CometChat.addCallListener).toHaveBeenCalledOnce();
      expect(vi.mocked(CometChat.addCallListener).mock.calls[0][0]).toMatch(/^callbuttons_/);
    });

    it('should leave the shared call listener on at cleanup', () => {
      vi.mocked(CometChat.removeCallListener).mockClear();
      service.initialize();
      service.cleanup();
      expect(CometChat.removeCallListener).not.toHaveBeenCalled();
    });

    it('should handle cleanup when initialize was not called', () => {
      expect(() => service.cleanup()).not.toThrow();
    });

    it('should cancel the ringing call it placed when it goes away without a call host', async () => {
      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());

      service.cleanup();
      await vi.advanceTimersByTimeAsync(0);

      expect(fake.sdk.endCall).toHaveBeenCalledWith('sess-1', 'cancelled');
      expect(store.inProgress()).toBe(false);
    });

    it('should drop the answered call it placed when it goes away without a call host', async () => {
      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());
      fake.sessions[0].emit('onParticipantJoined');

      service.cleanup();
      await vi.advanceTimersByTimeAsync(0);

      expect(store.inProgress()).toBe(false);
      expect(fake.sessions[0].session.leave).toHaveBeenCalled();
    });

    it('should leave the call to the call host when there is one', async () => {
      const unregister = store.registerHost();
      await service.initiateCall(CometChat.CALL_TYPE.AUDIO, testUser2.getUid());

      service.cleanup();

      expect(fake.sdk.endCall).not.toHaveBeenCalled();
      expect(store.showOutgoingCallScreen()).toBe(true);
      unregister();
    });

    it('should leave a call another component placed alone', () => {
      store.outgoingCallPlaced({ call: new CometChat.Call('x', 'audio', 'user'), owner: 'call-buttons-1', screenOptions: {} });

      service.cleanup();

      expect(store.inProgress()).toBe(true);
    });
  });

  // ==================== Null Parameter Handling ====================

  describe('Null Parameter Handling', () => {
    it('should handle fetchCallLogs with no builder and no logged-in user', async () => {
      // No builder set, no logged-in user — uses default builder with undefined auth token
      await runFetchCallLogs(service);
      // Should not throw; state depends on mock SDK behavior
      expect([States.empty, States.error, States.loaded]).toContain(service.state());
    });

    it('should handle fetchNextCallLogs when no initial fetch was done', async () => {
      const result = await service.fetchNextCallLogs();
      expect(result).toBe(false);
    });

    it('should handle null call logs response gracefully', async () => {
      const mockRequest = createMockCallLogRequest(async () => null as any);
      service.setCallLogRequestBuilder(createMockBuilder(mockRequest));
      await runFetchCallLogs(service);

      // null response treated as empty
      expect(service.state()).toBe(States.empty);
      expect(service.callLogs()).toEqual([]);
    });

    it('should handle cancelOutgoingCall when no active call exists', async () => {
      await service.cancelOutgoingCall();
      expect(service.activeCallObject()).toBeNull();
      expect(service.showOutgoingCallScreen()).toBe(false);
    });
  });

  // ==================== Edge Cases ====================

  describe('Edge Cases', () => {
    it('should handle multiple sequential fetchCallLogs calls correctly', async () => {
      const logs1 = [createMockCallLog({ sessionId: 'first' })];
      const req1 = createMockCallLogRequest(async () => logs1);
      service.setCallLogRequestBuilder(createMockBuilder(req1));
      await runFetchCallLogs(service);
      expect(service.callLogs().length).toBe(1);

      const logs2 = [
        createMockCallLog({ sessionId: 'second-a' }),
        createMockCallLog({ sessionId: 'second-b' }),
      ];
      const req2 = createMockCallLogRequest(async () => logs2);
      service.setCallLogRequestBuilder(createMockBuilder(req2));
      await runFetchCallLogs(service);

      // Second fetch replaces first
      expect(service.callLogs().length).toBe(2);
      expect(service.state()).toBe(States.loaded);
    });

    it('should transition state correctly: loading → loaded → loading → empty', async () => {
      const logs = [createMockCallLog()];
      const req1 = createMockCallLogRequest(async () => logs);
      service.setCallLogRequestBuilder(createMockBuilder(req1));
      await runFetchCallLogs(service);
      expect(service.state()).toBe(States.loaded);

      const req2 = createMockCallLogRequest(async () => []);
      service.setCallLogRequestBuilder(createMockBuilder(req2));
      await runFetchCallLogs(service);
      expect(service.state()).toBe(States.empty);
    });

    it('should verify real SDK user objects have expected properties', () => {
      expect(testUser.getUid()).toBeTruthy();
      expect(testUser.getName()).toBeTruthy();
      expect(testUser2.getUid()).toBeTruthy();
      expect(testUser2.getUid()).not.toBe(testUser.getUid());
    });

    it('should verify real SDK group object has expected properties', () => {
      expect(testGroup.getGuid()).toBeTruthy();
      expect(testGroup.getName()).toBeTruthy();
    });

    it('should handle setting loggedInUser with a real SDK user for default builder path', async () => {
      service.setLoggedInUser(testUser);
      await runFetchCallLogs(service);

      // The default builder was used (via mock) with the user's auth token
      expect(builtRequests.length).toBe(1);
      expect([States.empty, States.loaded]).toContain(service.state());
    });
  });
});
