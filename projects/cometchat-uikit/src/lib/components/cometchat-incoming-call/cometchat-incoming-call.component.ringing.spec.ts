/**
 * CometChatIncomingCallComponent on the ringing flow: accepting hands the call
 * to the call store (drawn by the host, or by this card without one), and an app's own accept and
 * decline handlers still deal with the prepared session.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatIncomingCallComponent } from './cometchat-incoming-call.component';
import { IncomingCallService } from '../../services/incoming-call.service';
import { CallStoreService } from '../../services/call-store.service';
import { OngoingCallService } from '../../services/ongoing-call.service';
import { CometChatSoundManager } from '../../resources/CometChatSoundManager/CometChatSoundManager';
import { COMETCHAT_GLOBAL_CONFIG, type GlobalConfig } from '../../services/global-config.service';
import { ringingSessionSettings } from '../../services/ringing-call.service';
import {
  createChatCall,
  installFakeCallsSdk,
  installRingingApp,
  removeFakeCallsSdk,
  removeRingingApp,
  stubCallStatus,
} from '../../testing/ringing-fakes';

type Listener = Record<string, (call?: CometChat.Call) => void>;

describe('CometChatIncomingCallComponent with the ringing flow', () => {
  let fixture: ComponentFixture<CometChatIncomingCallComponent>;
  let component: CometChatIncomingCallComponent;
  let service: IncomingCallService;
  let store: CallStoreService;
  let fake: ReturnType<typeof installFakeCallsSdk>;
  let listener: Listener;
  let globalConfig: Partial<GlobalConfig>;
  const el = () => fixture.nativeElement as HTMLElement;

  /** Lets the ongoing screen join through the fake Calls SDK, and returns its join. */
  function joinThroughCallsSdk() {
    const joinSession = vi.fn(async (_token: string, _settings: Record<string, unknown>, _frame: HTMLElement) => ({
      data: null,
      error: null,
    }));
    Object.assign(fake.sdk, {
      generateToken: vi.fn(async () => ({ token: 'call-token' })),
      joinSession,
      leaveSession: vi.fn(),
      addEventListener: vi.fn(() => () => undefined),
      getActiveSession: vi.fn(() => null),
    });
    return joinSession;
  }

  async function ring(sessionId = 'in-1') {
    listener['onIncomingCallReceived'](createChatCall({ sessionId }));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    vi.useFakeTimers();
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
    globalConfig = {};
    await TestBed.configureTestingModule({
      imports: [CometChatIncomingCallComponent],
      providers: [{ provide: COMETCHAT_GLOBAL_CONFIG, useValue: globalConfig }],
    }).compileComponents();
    store = TestBed.inject(CallStoreService);
    service = TestBed.inject(IncomingCallService);
    fixture = TestBed.createComponent(CometChatIncomingCallComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    service.ngOnDestroy();
    store.reset();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    removeFakeCallsSdk();
    removeRingingApp();
  });

  it('shows the card for a ringing call', async () => {
    expect(el().querySelector('.cometchat-incoming-call')).toBeNull();
    await ring();
    expect(el().querySelector('.cometchat-incoming-call')).toBeTruthy();
  });

  it('accepting hands the call to the call store, and draws the prepared screen itself when there is no host', async () => {
    await ring();
    await component.onAcceptClick();
    fixture.detectChanges();

    expect(store.getState()).toMatchObject({ flow: 'ringing', direction: 'incoming', showOngoingCall: true });
    // Not the card's own legacy ongoing screen.
    expect(component.showOngoingCallScreen()).toBe(false);
    expect(el().querySelector('cometchat-ongoing-call')).toBeNull();
    expect(el().querySelector('cometchat-prepared-call')).toBeTruthy();
    expect(fake.sessions[0].session.join).toHaveBeenCalledTimes(1);
    expect(el().querySelector('.cometchat-incoming-call')).toBeNull();
  });

  it('joins the answered call directly when its session could not be prepared and the app has no host', async () => {
    // The direct screen starts the call itself; its Calls SDK work is not what this checks.
    vi.spyOn(OngoingCallService.prototype, 'startCall').mockResolvedValue(undefined as never);
    vi.spyOn(OngoingCallService.prototype, 'endSession').mockImplementation(() => undefined);
    fake.sdk.connect.mockRejectedValue(new Error('token'));
    await ring();
    await component.onAcceptClick();
    fixture.detectChanges();
    expect(store.getState()).toMatchObject({ showOngoingCall: true, session: null });
    expect(el().querySelector('cometchat-prepared-call')).toBeNull();
    expect(el().querySelector('cometchat-ongoing-call')).toBeTruthy();
  });

  it('joins a call whose session could not be prepared with the settings its prepare would have used', async () => {
    globalConfig.callSettingsBuilder = { layout: 'SIDEBAR' };
    const joinSession = joinThroughCallsSdk();
    fake.sdk.connect.mockRejectedValue(new Error('token'));
    listener['onIncomingCallReceived'](createChatCall({ sessionId: 'in-9', type: 'audio' }));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    await component.onAcceptClick();
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);

    expect(joinSession).toHaveBeenCalledTimes(1);
    expect(joinSession.mock.calls[0][1]).toEqual(ringingSessionSettings('audio', { layout: 'SIDEBAR' }, true));
  });

  it('leaves drawing the answered call to the call host when there is one', async () => {
    const unregister = store.registerHost();
    await ring();
    await component.onAcceptClick();
    fixture.detectChanges();
    expect(store.showOngoingCall()).toBe(true);
    expect(el().querySelector('cometchat-prepared-call')).toBeNull();
    unregister();
  });

  it('emits callAccepted on accept, and callDeclined on decline', async () => {
    await ring('in-1');
    const accepted = vi.fn();
    component.callAccepted.subscribe(accepted);
    await component.onAcceptClick();
    expect(accepted).toHaveBeenCalledTimes(1);

    store.reset();
    service.ngOnDestroy();
    fixture.detectChanges();
  });

  it('declining ends the call as rejected with the Calls SDK and emits callDeclined', async () => {
    await ring('in-2');
    const declined = vi.fn();
    component.callDeclined.subscribe(declined);
    await component.onDeclineClick();
    expect(fake.sdk.endCall).toHaveBeenCalledWith('in-2', 'rejected');
    expect(declined).toHaveBeenCalledTimes(1);
  });

  it('reports a failed decline through onError', async () => {
    await ring('in-3');
    const onError = vi.fn();
    component.onError = onError;
    fake.sdk.endCall.mockResolvedValueOnce({ data: null, error: { name: 'NETWORK', message: 'offline' } } as never);
    await component.onDeclineClick();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0].code).toBe('NETWORK');
  });

  it('with an app\'s own onDecline: calls it, sends no endCall, and still leaves the prepared session', async () => {
    await ring('in-4');
    const onDecline = vi.fn();
    component.onDecline = onDecline;
    await component.onDeclineClick();
    await vi.advanceTimersByTimeAsync(0);
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(fake.sdk.endCall).not.toHaveBeenCalled();
    expect(fake.sessions[0].session.leave).toHaveBeenCalledTimes(1);
  });

  it('with an app\'s own onAccept: calls it and keeps the prepared session for the app to join', async () => {
    await ring('in-5');
    const onAccept = vi.fn();
    component.onAccept = onAccept;
    await component.onAcceptClick();
    await vi.advanceTimersByTimeAsync(0);
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(fake.sessions[0].session.leave).not.toHaveBeenCalled();
    expect(store.inProgress()).toBe(false);
  });

  describe('a call placed on today\'s flow', () => {
    async function ringOld(sessionId = 'old-1', type = 'video') {
      const call = createChatCall({ sessionId, type, ringingFlow: false });
      listener['onIncomingCallReceived'](call);
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      return call;
    }

    it('accepting uses the Chat SDK and shows the card\'s own ongoing screen, not the prepared one', async () => {
      vi.spyOn(OngoingCallService.prototype, 'startCall').mockResolvedValue(undefined as never);
      vi.spyOn(OngoingCallService.prototype, 'endSession').mockImplementation(() => undefined);
      const call = await ringOld();
      const chatAccept = vi.spyOn(CometChat, 'acceptCall').mockResolvedValue(call);

      await component.onAcceptClick();
      fixture.detectChanges();

      expect(chatAccept).toHaveBeenCalledWith('old-1');
      expect(fake.sdk.connect).not.toHaveBeenCalled();
      expect(store.inProgress()).toBe(false);
      expect(component.showOngoingCallScreen()).toBe(true);
      expect(el().querySelector('cometchat-ongoing-call')).toBeTruthy();
      expect(el().querySelector('cometchat-prepared-call')).toBeNull();
    });

    it('joins an answered call with the global config\'s settings, over the defaults and with its type', async () => {
      globalConfig.callSettingsBuilder = { layout: 'SIDEBAR', sessionType: 'VIDEO' };
      const joinSession = joinThroughCallsSdk();
      const call = await ringOld('old-2', 'audio');
      vi.spyOn(CometChat, 'acceptCall').mockResolvedValue(call);

      await component.onAcceptClick();
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);

      expect(joinSession).toHaveBeenCalledTimes(1);
      const settings = joinSession.mock.calls[0][1];
      expect(settings).toMatchObject({ layout: 'SIDEBAR', sessionType: 'VOICE', hideRecordingButton: true });
      expect(settings).not.toHaveProperty('isPeerCall');
    });

    it('declining uses the Chat SDK\'s reject, not the Calls SDK\'s endCall', async () => {
      const call = await ringOld();
      const chatReject = vi.spyOn(CometChat, 'rejectCall').mockResolvedValue(call);

      await component.onDeclineClick();

      expect(chatReject).toHaveBeenCalledWith('old-1', 'rejected');
      expect(fake.sdk.endCall).not.toHaveBeenCalled();
    });

    it('an app\'s own onAccept leaves the Calls SDK alone for it', async () => {
      const call = await ringOld();
      const onAccept = vi.fn();
      component.onAccept = onAccept;

      await component.onAcceptClick();

      expect(onAccept).toHaveBeenCalledWith(call);
      expect(fake.sdk.connect).not.toHaveBeenCalled();
    });
  });
});
