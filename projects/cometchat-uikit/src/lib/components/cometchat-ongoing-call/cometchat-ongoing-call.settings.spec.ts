/**
 * The settings the ongoing call screen joins with: the app's settings (the screen's own, else the
 * global config's) laid over the kit's defaults, with the call's type when the kit knows it. The
 * screen and the call host are real here; the Calls SDK is a fake that records the join.
 */
import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatOngoingCallComponent } from './cometchat-ongoing-call.component';
import { CometChatCallHostComponent } from '../cometchat-call-host/cometchat-call-host.component';
import { CallStoreService } from '../../services/call-store.service';
import { CallButtonsService } from '../../services/call-buttons.service';
import { COMETCHAT_GLOBAL_CONFIG, type GlobalConfig } from '../../services/global-config.service';
import { _setCallsSDKForTesting } from '../../CometChatCalls';
import { installRingingApp, removeRingingApp } from '../../testing/ringing-fakes';

describe('the settings the ongoing call screen joins with', () => {
  let globalConfig: Partial<GlobalConfig>;
  let joinSession: Mock;

  beforeEach(async () => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    installRingingApp();
    joinSession = vi.fn(async () => ({ data: null, error: null }));
    _setCallsSDKForTesting({
      generateToken: vi.fn(async () => ({ token: 'call-token' })),
      joinSession,
      leaveSession: vi.fn(),
      addEventListener: vi.fn(() => () => undefined),
      getActiveSession: vi.fn(() => null),
    });
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(null as never);
    vi.spyOn(CometChat, 'addCallListener').mockImplementation(() => undefined as never);
    vi.spyOn(CometChat, 'removeCallListener').mockImplementation(() => undefined as never);
    globalConfig = {};
    await TestBed.configureTestingModule({
      imports: [CometChatOngoingCallComponent, CometChatCallHostComponent],
      providers: [{ provide: COMETCHAT_GLOBAL_CONFIG, useValue: globalConfig }],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.inject(CallStoreService).reset();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
    _setCallsSDKForTesting(null);
    removeRingingApp();
  });

  /** The settings of the one join that happened. */
  async function joined(): Promise<Record<string, unknown>> {
    await vi.advanceTimersByTimeAsync(0);
    expect(joinSession).toHaveBeenCalledTimes(1);
    return joinSession.mock.calls[0][1] as Record<string, unknown>;
  }

  describe('an app\'s own <cometchat-ongoing-call>', () => {
    async function mount(inputs: { isAudioOnly?: boolean; callSettingsBuilder?: unknown }) {
      const fixture = TestBed.createComponent(CometChatOngoingCallComponent);
      fixture.componentRef.setInput('sessionID', 's1');
      if ('isAudioOnly' in inputs) fixture.componentRef.setInput('isAudioOnly', inputs.isAudioOnly);
      if ('callSettingsBuilder' in inputs) {
        fixture.componentRef.setInput('callSettingsBuilder', inputs.callSettingsBuilder);
      }
      fixture.detectChanges();
      return joined();
    }

    it('uses the global config\'s settings, over the defaults, when it has none of its own', async () => {
      globalConfig.callSettingsBuilder = { layout: 'SIDEBAR' };
      expect(await mount({ isAudioOnly: true })).toMatchObject({
        layout: 'SIDEBAR',
        sessionType: 'VOICE',
        hideRecordingButton: true,
      });
    });

    it('uses its own settings instead of the global config\'s', async () => {
      globalConfig.callSettingsBuilder = { layout: 'SIDEBAR', startAudioMuted: true };
      expect(await mount({ callSettingsBuilder: { layout: 'SPOTLIGHT' } })).toMatchObject({
        layout: 'SPOTLIGHT',
        startAudioMuted: false,
      });
    });

    it('joins a voice call as VOICE when its settings have no sessionType', async () => {
      const settings = await mount({ isAudioOnly: true, callSettingsBuilder: { layout: 'SIDEBAR' } });
      expect(settings['sessionType']).toBe('VOICE');
    });

    it('lets isAudioOnly win over the settings\' sessionType', async () => {
      const settings = await mount({ isAudioOnly: false, callSettingsBuilder: { sessionType: 'VOICE' } });
      expect(settings['sessionType']).toBe('VIDEO');
    });

    it('keeps the settings\' own sessionType when nothing says the call\'s type', async () => {
      const settings = await mount({ callSettingsBuilder: { sessionType: 'VOICE' } });
      expect(settings['sessionType']).toBe('VOICE');
    });

    it('joins as VIDEO when nothing says the type', async () => {
      expect((await mount({}))['sessionType']).toBe('VIDEO');
    });
  });

  describe('calls the call host draws', () => {
    function mountHost() {
      const fixture = TestBed.createComponent(CometChatCallHostComponent);
      fixture.detectChanges();
      return () => {
        TestBed.tick();
        fixture.detectChanges();
      };
    }

    it('joins a voice group call as VOICE when the call buttons\' settings have no sessionType', async () => {
      const flush = mountHost();
      TestBed.inject(CallStoreService).groupCallStarted({
        sessionId: 'grp-1',
        isGroupAudioCall: true,
        owner: 'call-buttons',
        screenOptions: { callSettings: { layout: 'SIDEBAR' } },
      });
      flush();
      const settings = await joined();
      expect(settings).toMatchObject({ sessionType: 'VOICE', layout: 'SIDEBAR', hideRecordingButton: true });
      expect(settings).not.toHaveProperty('isPeerCall');
    });

    it('joins a meeting from its message with the global config\'s settings and the meeting\'s type', async () => {
      globalConfig.callSettingsBuilder = { layout: 'SIDEBAR', sessionType: 'VIDEO' };
      const flush = mountHost();
      TestBed.inject(CallButtonsService).joinMeeting('grp-2', true);
      flush();
      const settings = await joined();
      expect(settings).toMatchObject({ sessionType: 'VOICE', layout: 'SIDEBAR' });
      expect(settings).not.toHaveProperty('isPeerCall');
    });
  });
});
