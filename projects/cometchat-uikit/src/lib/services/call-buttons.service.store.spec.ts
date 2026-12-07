/**
 * CallButtonsService and the call store: the service's call state is the store's one call, so
 * every button is disabled while it lasts and the placing button's screen options reach the host.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CallButtonsService } from './call-buttons.service';
import { CallStoreService } from './call-store.service';
import {
  installFakeCallsSdk,
  installRingingApp,
  removeFakeCallsSdk,
  removeRingingApp,
  stubCallStatus,
} from '../testing/ringing-fakes';

function call(sessionId = 's1'): CometChat.Call {
  return { getSessionId: () => sessionId, getType: () => 'audio' } as unknown as CometChat.Call;
}

describe('CallButtonsService on the call store', () => {
  let service: CallButtonsService;
  let store: CallStoreService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    installRingingApp();
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(null);
    store = TestBed.inject(CallStoreService);
    service = TestBed.inject(CallButtonsService);
  });

  afterEach(() => {
    removeRingingApp();
    vi.restoreAllMocks();
  });

  it('shares the app store', () => {
    expect(service.store).toBe(store);
  });

  it('disables every button while a call is in the store, and enables them when it ends', () => {
    expect(service.buttonsDisabled()).toBe(false);
    store.outgoingCallPlaced({ call: call(), owner: 'other-button', screenOptions: {} });
    expect(service.buttonsDisabled()).toBe(true);
    expect(service.activeCall()?.getSessionId()).toBe('s1');
    expect(service.showOutgoingCallScreen()).toBe(true);
    store.reset();
    expect(service.buttonsDisabled()).toBe(false);
  });

  it('disables the buttons while a ringing call request is still out', () => {
    store.ringingCallPlacing('b1', {});
    expect(service.buttonsDisabled()).toBe(true);
  });

  describe('a group meeting', () => {
    it('disables the buttons', () => {
      service.joinMeeting('guid-1');
      expect(store.inProgress()).toBe(true);
      expect(service.buttonsDisabled()).toBe(true);
    });

    it('disables the buttons when the meeting is started from a group call button', async () => {
      vi.spyOn(CometChat, 'sendCustomMessage').mockResolvedValue({} as never);
      service.setActiveGroup({ getGuid: () => 'g1', getName: () => 'G' } as unknown as CometChat.Group);
      await service.initiateAudioCall();
      expect(store.getState().showOngoingCall).toBe(true);
      expect(service.buttonsDisabled()).toBe(true);
    });
  });

  it('keeps an incoming ring disabling the buttons until it is reset', () => {
    (service as unknown as { _buttonsDisabled: { set(v: boolean): void } })._buttonsDisabled.set(true);
    expect(service.buttonsDisabled()).toBe(true);
    service.resetCallState();
    expect(service.buttonsDisabled()).toBe(false);
  });

  it('records who placed a meeting and what its screens need, for the host', () => {
    const onError = vi.fn();
    service.setScreenOptions({ callSettings: { layout: 'GRID' }, onError }, 'call-buttons-9');
    service.joinMeeting('guid-1', true);
    const state = store.getState();
    expect(state.owner).toBe('call-buttons-9');
    expect(state.screenOptions.callSettings).toEqual({ layout: 'GRID' });
    expect(state.screenOptions.onError).toBe(onError);
    expect(state.showOngoingCall).toBe(true);
    expect(state.callSessionId).toBe('guid-1');
    expect(state.isDirectCalling).toBe(true);
  });

  it('clears the whole store on resetCallState', () => {
    service.setScreenOptions({}, 'b1');
    service.joinMeeting('guid-1');
    service.resetCallState();
    expect(store.inProgress()).toBe(false);
    expect(service.sessionId()).toBe('');
  });

  describe('a placed 1:1 call', () => {
    beforeEach(() => {
      installFakeCallsSdk();
      stubCallStatus('initiated');
    });

    afterEach(() => {
      store.reset();
      vi.unstubAllGlobals();
      removeFakeCallsSdk();
    });

    it('is put in the store with its owner and screen options', async () => {
      service.setActiveUser(new CometChat.User('u2'));
      service.setScreenOptions({ disableSoundForCalls: true }, 'call-buttons-3');

      await service.initiateAudioCall();

      const state = store.getState();
      expect(state.owner).toBe('call-buttons-3');
      expect(state.activeCall?.getSessionId()).toBe('sess-1');
      expect(state.showOutgoingCallScreen).toBe(true);
      expect(state.flow).toBe('ringing');
      expect(state.screenOptions.disableSoundForCalls).toBe(true);
    });

    it('is placed as another component when one names itself, leaving the buttons\' placer alone', async () => {
      const onError = vi.fn();
      service.setScreenOptions({ disableSoundForCalls: true }, 'call-buttons-3');

      await service.placeUserCall(new CometChat.User('u2'), 'video', {
        owner: 'call-logs-1',
        screenOptions: { onError },
      });

      const state = store.getState();
      expect(state.owner).toBe('call-logs-1');
      expect(state.screenOptions.onError).toBe(onError);
      store.reset();
      service.joinMeeting('guid-1');
      expect(store.getState().owner).toBe('call-buttons-3');
    });

    it('a cancel error goes to the callback and the call still closes', async () => {
      service.setActiveUser(new CometChat.User('u2'));
      await service.initiateAudioCall();
      const sdk = (await import('../CometChatCalls')).CometChatUIKitCalls as { endCall: ReturnType<typeof vi.fn> };
      sdk.endCall.mockResolvedValueOnce({ data: null, error: { name: 'NETWORK', message: 'offline' } });
      const onError = vi.fn();

      await expect(service.cancelPlacedCall(onError)).resolves.toBeUndefined();

      expect(onError).toHaveBeenCalledTimes(1);
      expect(store.inProgress()).toBe(false);
    });
  });
});
