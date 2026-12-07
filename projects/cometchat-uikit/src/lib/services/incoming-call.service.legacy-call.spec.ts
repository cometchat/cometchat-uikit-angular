/**
 * A call an older app build placed through today's Chat SDK flow is still answered with today's
 * accept and reject: no ringing session exists for it, so the ringing path must not take it. Each
 * flow answers the other's second call busy.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { IncomingCallService } from './incoming-call.service';
import { CallStoreService } from './call-store.service';
import { CometChatCallEvents } from '../events/CometChatCallEvents';
import { CometChatSoundManager } from '../resources/CometChatSoundManager/CometChatSoundManager';
import {
  createChatCall,
  installFakeCallsSdk,
  installRingingApp,
  removeFakeCallsSdk,
  removeRingingApp,
  stubCallStatus,
} from '../testing/ringing-fakes';

type Listener = Record<string, (call?: CometChat.Call) => void>;

describe('IncomingCallService: a call an older app placed on today\'s flow', () => {
  let service: IncomingCallService;
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;
  let listener: Listener;
  const settle = () => vi.advanceTimersByTimeAsync(0);

  beforeEach(() => {
    // The Chat SDK's statics are spied on by every test: start each from no recorded calls.
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    TestBed.resetTestingModule();
    installRingingApp();
    fake = installFakeCallsSdk();
    stubCallStatus('initiated');
    vi.spyOn(CometChatSoundManager, 'play').mockImplementation(() => undefined);
    vi.spyOn(CometChatSoundManager, 'pause').mockImplementation(() => undefined);
    vi.spyOn(CometChat, 'addCallListener').mockImplementation(((_id: string, l: unknown) => {
      listener = l as Listener;
    }) as never);
    vi.spyOn(CometChat, 'removeCallListener').mockImplementation(() => undefined as never);
    store = TestBed.inject(CallStoreService);
    service = TestBed.inject(IncomingCallService);
  });

  afterEach(() => {
    service.ngOnDestroy();
    store.reset();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();
  });

  it('rings without preparing a session, and is not a ringing call', async () => {
    const call = createChatCall({ sessionId: 'old-1', ringingFlow: false });
    listener['onIncomingCallReceived'](call);
    await settle();
    expect(service.incomingCall()).toBe(call);
    expect(service.isRingingCall(call)).toBe(false);
    expect(fake.sdk.connect).not.toHaveBeenCalled();
    expect(fake.sdk.endCall).not.toHaveBeenCalled();
  });

  it('accepts with the Chat SDK\'s acceptCall, not the ringing flow', async () => {
    const call = createChatCall({ sessionId: 'old-1', ringingFlow: false });
    const chatAccept = vi.spyOn(CometChat, 'acceptCall').mockResolvedValue(call);
    const accepted = vi.fn();
    CometChatCallEvents.ccCallAccepted.subscribe(accepted);
    listener['onIncomingCallReceived'](call);
    await settle();

    await service.acceptCall('old-1');

    expect(chatAccept).toHaveBeenCalledWith('old-1');
    expect(accepted).toHaveBeenCalledWith(call);
    expect(service.activeCall()).toBe(call);
    expect(service.incomingCall()).toBeNull();
    expect(store.inProgress()).toBe(false);
    expect(fake.sdk.endCall).not.toHaveBeenCalled();
  });

  it('declines with the Chat SDK\'s rejectCall as rejected, not the ringing flow', async () => {
    const call = createChatCall({ sessionId: 'old-1', ringingFlow: false });
    const chatReject = vi.spyOn(CometChat, 'rejectCall').mockResolvedValue(call);
    listener['onIncomingCallReceived'](call);
    await settle();

    await service.declineCall('old-1');

    expect(chatReject).toHaveBeenCalledWith('old-1', 'rejected');
    expect(service.incomingCall()).toBeNull();
    expect(fake.sdk.endCall).not.toHaveBeenCalled();
  });

  it('clears the card when the old caller cancels', async () => {
    const call = createChatCall({ sessionId: 'old-1', ringingFlow: false });
    listener['onIncomingCallReceived'](call);
    await settle();
    listener['onIncomingCallCancelled'](call);
    expect(service.incomingCall()).toBeNull();
    expect(fake.sdk.endCall).not.toHaveBeenCalled();
  });

  it('a stamped call in the same app is still answered through the ringing flow', async () => {
    const call = createChatCall({ sessionId: 'new-1', ringingFlow: true });
    const chatAccept = vi.spyOn(CometChat, 'acceptCall').mockResolvedValue(call);
    listener['onIncomingCallReceived'](call);
    await settle();
    expect(service.isRingingCall(call)).toBe(true);
    expect(fake.sdk.connect).toHaveBeenCalledTimes(1);

    await service.acceptCall('new-1');
    expect(chatAccept).not.toHaveBeenCalled();
    expect(store.flow()).toBe('ringing');
    expect(store.direction()).toBe('incoming');
  });

  describe('busy, both ways', () => {
    it('an old-flow call that arrives while a ringing call is answered gets the Chat SDK\'s busy', async () => {
      const chatReject = vi.spyOn(CometChat, 'rejectCall').mockResolvedValue(createChatCall());
      listener['onIncomingCallReceived'](createChatCall({ sessionId: 'new-1' }));
      await settle();
      await service.acceptCall('new-1');

      listener['onIncomingCallReceived'](createChatCall({ sessionId: 'old-2', ringingFlow: false }));
      await settle();

      expect(chatReject).toHaveBeenCalledWith('old-2', 'busy');
      expect(service.incomingCall()?.getSessionId()).not.toBe('old-2');
    });

    it('an old-flow call that arrives while a ringing call rings gets busy, and the ring goes on', async () => {
      const chatReject = vi.spyOn(CometChat, 'rejectCall').mockResolvedValue(createChatCall());
      const ringing = createChatCall({ sessionId: 'new-1' });
      listener['onIncomingCallReceived'](ringing);
      await settle();

      listener['onIncomingCallReceived'](createChatCall({ sessionId: 'old-2', ringingFlow: false }));
      await settle();

      expect(chatReject).toHaveBeenCalledWith('old-2', 'busy');
      expect(service.incomingCall()).toBe(ringing);
    });

    it('a ringing-flow call that arrives while an old-flow call rings gets the ringing flow\'s busy', async () => {
      const old = createChatCall({ sessionId: 'old-1', ringingFlow: false });
      listener['onIncomingCallReceived'](old);
      await settle();

      listener['onIncomingCallReceived'](createChatCall({ sessionId: 'new-2' }));
      await settle();

      expect(fake.sdk.endCall).toHaveBeenCalledWith('new-2', 'busy');
      expect(service.incomingCall()).toBe(old);
    });

    it('a ringing-flow call that arrives while an old-flow call is answered gets the ringing flow\'s busy', async () => {
      const old = createChatCall({ sessionId: 'old-1', ringingFlow: false });
      vi.spyOn(CometChat, 'acceptCall').mockResolvedValue(old);
      listener['onIncomingCallReceived'](old);
      await settle();
      await service.acceptCall('old-1');

      listener['onIncomingCallReceived'](createChatCall({ sessionId: 'new-2' }));
      await settle();

      expect(fake.sdk.endCall).toHaveBeenCalledWith('new-2', 'busy');
      expect(fake.sdk.connect).not.toHaveBeenCalled();
    });
  });
});
