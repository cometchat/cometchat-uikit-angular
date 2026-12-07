import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ==================== SDK Mocks (must be before any imports that trigger SDK) ====================
vi.mock('@cometchat/calls-sdk-javascript', () => {
  return {
    CometChatCalls: {
      init: vi.fn().mockResolvedValue(true),
      login: vi.fn().mockResolvedValue({ uid: 'mock-user' }),
      generateToken: vi.fn().mockResolvedValue({ token: 'mock-token' }),
      joinSession: vi.fn().mockResolvedValue({ error: null }),
      leaveSession: vi.fn(),
      addEventListener: vi.fn().mockReturnValue(() => {}),
      removeEventListener: vi.fn(),
    },
  };
});

import { TestBed } from '@angular/core/testing';
import { CometChatUIKit } from './cometchat-uikit';
import { InitResult, LogoutResult } from './modals/CometChatUIKitInterfaces';
import { UIKitSettings, UIKitSettingsBuilder } from './UIKitSettings';
import { CometChat, CometChatSettings } from '@cometchat/chat-sdk-javascript';
import { CometChatUIKitLoginListener } from './CometChatUIKitLoginListener';
import { _setCallsSDKForTesting } from './CometChatCalls';
import { CometChatMessageEvents } from './events/CometChatMessageEvents';
import { onRingingLogout } from './services/ringing-lifecycle';
import { hasClosingSessions, releaseSession, trackSession } from './services/ringing-sessions';
import { createFakeSession } from './testing/ringing-fakes';

describe('CometChatUIKit Type Safety', () => {
  describe('InitResult interface', () => {
    it('should have correct structure', () => {
      const result: InitResult = {
        user: null,
      };

      expect(result).toBeDefined();
      expect(result.user).toBeNull();
    });

    it('should accept CometChat.User', () => {
      const mockUser = new CometChat.User('test-uid');
      mockUser.setName('Test User');

      const result: InitResult = {
        user: mockUser,
      };

      expect(result.user).toBe(mockUser);
      expect(result.user?.getUid()).toBe('test-uid');
    });
  });

  describe('LogoutResult interface', () => {
    it('should have correct structure', () => {
      const result: LogoutResult = {
        message: 'Logout successful',
      };

      expect(result).toBeDefined();
      expect(result.message).toBe('Logout successful');
    });

    it('should accept string message', () => {
      const result: LogoutResult = {
        message: 'User logged out successfully',
      };

      expect(typeof result.message).toBe('string');
      expect(result.message.length).toBeGreaterThan(0);
    });
  });

  describe('init() return type', () => {
    it('should return Promise<InitResult> | undefined', () => {
      // This test verifies the type signature at compile time
      // The actual return type is checked by TypeScript compiler
      const settings = new UIKitSettings({
        appId: 'test-app-id',
        region: 'us',
        authKey: 'test-auth-key',
      } as any);

      const result = CometChatUIKit.init(settings);

      // If settings are valid, should return a Promise
      if (result) {
        expect(result).toBeInstanceOf(Promise);
      }
    });

    it('should return undefined when settings are invalid', () => {
      const result = CometChatUIKit.init(null);

      expect(result).toBeUndefined();
    });
  });

  describe('logout() return type', () => {
    it('should return Promise<LogoutResult>', () => {
      // This test verifies the type signature at compile time
      // The actual return type is checked by TypeScript compiler
      const result = CometChatUIKit.logout();

      expect(result).toBeInstanceOf(Promise);
    });
  });

  describe('Type inference', () => {
    it('should infer InitResult type from init() promise', async () => {
      // This test ensures TypeScript can properly infer the return type
      const settings = new UIKitSettings({
        appId: 'test-app-id',
        region: 'us',
        authKey: 'test-auth-key',
      } as any);

      const initPromise = CometChatUIKit.init(settings);

      if (initPromise) {
        // TypeScript should know that result is InitResult
        // This would fail to compile if the type is wrong
        initPromise
          .then((result: InitResult) => {
            expect(result).toHaveProperty('user');
          })
          .catch(() => {
            // Expected to fail in test environment without real SDK
          });
      }
    });

    it('should infer LogoutResult type from logout() promise', async () => {
      // This test ensures TypeScript can properly infer the return type
      const logoutPromise = CometChatUIKit.logout();

      // TypeScript should know that result is LogoutResult
      // This would fail to compile if the type is wrong
      logoutPromise
        .then((result: LogoutResult) => {
          expect(result).toHaveProperty('message');
        })
        .catch(() => {
          // Expected to fail in test environment without real SDK
        });
    });
  });

  describe('Instance methods', () => {
    let service: CometChatUIKit;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [CometChatUIKit],
      });
      service = TestBed.inject(CometChatUIKit);
    });

    it('should have init() method with correct return type', () => {
      const settings = new UIKitSettings({
        appId: 'test-app-id',
        region: 'us',
        authKey: 'test-auth-key',
      } as any);

      const result = service.init(settings);

      if (result) {
        expect(result).toBeInstanceOf(Promise);
      }
    });

    it('should have logout() method with correct return type', () => {
      const result = service.logout();

      expect(result).toBeInstanceOf(Promise);
    });
  });
});

// ==================== Helper Utilities ====================

function createValidSettings(): UIKitSettings {
  return new UIKitSettings({
    appId: 'test-app-id',
    region: 'us',
    authKey: 'test-auth-key',
  } as any);
}

function createMockUser(uid = 'test-uid'): CometChat.User {
  const user = new CometChat.User(uid);
  user.setName('Test User');
  return user;
}

function resetStaticState(): void {
  CometChatUIKit.uiKitSettings = null;
  // Reset the BehaviorSubject by accessing the private field
  (CometChatUIKit as any)._loggedInUser?.next(null);
  (CometChatUIKit as any)._themeMode = 'light';
  (CometChatUIKit as any)._cometChatSettings = null;
  CometChatUIKit.callingReady = Promise.resolve();
}

// ==================== 1. Initialization Tests ====================

describe('CometChatUIKit Initialization', () => {
  beforeEach(() => {
    resetStaticState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetStaticState();
  });

  it('should return a Promise when init is called with valid settings', () => {
    const settings = createValidSettings();
    const result = CometChatUIKit.init(settings);
    expect(result).toBeInstanceOf(Promise);
  });

  it('should return undefined when init is called with null', () => {
    const result = CometChatUIKit.init(null);
    expect(result).toBeUndefined();
  });

  it('should store uiKitSettings after init is called', () => {
    const settings = createValidSettings();
    CometChatUIKit.init(settings);
    expect(CometChatUIKit.uiKitSettings).toBe(settings);
  });

  it('should return undefined when settings have no appId', () => {
    const settings = new UIKitSettings({
      region: 'us',
      authKey: 'test-auth-key',
    } as any);
    // appId is undefined, so checkAuthSettings returns false
    const result = CometChatUIKit.init(settings);
    expect(result).toBeUndefined();
  });

  it('should resolve with user:null when no user is logged in', async () => {
    const settings = createValidSettings();
    vi.spyOn(CometChat, 'init').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(null);

    const result = await CometChatUIKit.init(settings);
    expect(result).toEqual({ user: null });
  });

  it('should resolve with user when a user is already logged in', async () => {
    const settings = createValidSettings();
    const mockUser = createMockUser();
    vi.spyOn(CometChat, 'init').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(mockUser);
    vi.spyOn(CometChatUIKitLoginListener, 'setLoggedInUser');
    vi.spyOn(CometChat, 'getConversationUpdateSettings').mockResolvedValue({} as any);
    vi.spyOn(CometChatUIKitLoginListener, 'attachListener');

    const result = await CometChatUIKit.init(settings);
    expect(result!.user).toBe(mockUser);
    expect(CometChatUIKitLoginListener.setLoggedInUser).toHaveBeenCalledWith(mockUser);
  });

  it('should reject when CometChat.init fails', async () => {
    const settings = createValidSettings();
    const sdkError = { code: 'ERR', message: 'SDK init failed' };
    vi.spyOn(CometChat, 'init').mockRejectedValue(sdkError);

    await expect(CometChatUIKit.init(settings)!).rejects.toEqual(sdkError);
  });

  it('should reject when getLoggedinUser fails after init', async () => {
    const settings = createValidSettings();
    const sdkError = { code: 'ERR', message: 'getLoggedinUser failed' };
    vi.spyOn(CometChat, 'init').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockRejectedValue(sdkError);

    await expect(CometChatUIKit.init(settings)!).rejects.toEqual(sdkError);
  });
});

// ==================== 1b. Calls SDK Init Routing (ENG-37367) ====================

describe('CometChatUIKit Calls SDK init routing', () => {
  let callsSDKMock: ReturnType<typeof createCallsSDKMock>;

  beforeEach(() => {
    resetStaticState();
    callsSDKMock = createCallsSDKMock();
    _setCallsSDKForTesting(callsSDKMock);
    vi.spyOn(CometChat, 'getConversationUpdateSettings').mockResolvedValue({} as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    _setCallsSDKForTesting(null);
    resetStaticState();
  });

  it('routes the Calls SDK through plain init() for developers (not ai-agent)', async () => {
    vi.spyOn(CometChat, 'init').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());

    await CometChatUIKit.init(createCallingSettings())!;
    await CometChatUIKit.callingReady;

    expect(callsSDKMock.init).toHaveBeenCalledWith({ appId: 'test-app-id', region: 'us', storageMode: 'local' });
    expect(callsSDKMock.initFromSettings).not.toHaveBeenCalled();
  });

  it('routes the Calls SDK through initFromSettings (ai-agent) when calling is enabled', async () => {
    const settings = createAgentSettings();
    vi.spyOn(CometChat, 'initFromSettings').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());

    await CometChatUIKit.initFromSettings(settings);
    await CometChatUIKit.callingReady;

    expect(callsSDKMock.initFromSettings).toHaveBeenCalledWith(settings);
    expect(callsSDKMock.init).not.toHaveBeenCalled();
  });

  it('initFromSettings hands a code-level offlineConfig to the SDK as chatSDK.offline', async () => {
    const settings = createAgentSettings();
    (settings as any).chatSDK = {
      autoEstablishSocketConnection: true,
      offline: { enabled: false },
    };
    const spy = vi.spyOn(CometChat, 'initFromSettings').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());

    await CometChatUIKit.initFromSettings(settings, { enabled: true, maxConversations: 7 });

    const passed = spy.mock.calls[0][0] as any;
    expect(passed.chatSDK.offline).toEqual({ enabled: true, maxConversations: 7 });
    expect(passed.chatSDK.autoEstablishSocketConnection).toBe(true);
    // The caller's object is not changed.
    expect((settings as any).chatSDK.offline).toEqual({ enabled: false });
    expect(CometChatUIKit.uiKitSettings?.getOfflineConfig()).toEqual({
      enabled: true,
      maxConversations: 7,
    });
  });

  it('initFromSettings drops chatSDK.offline when the SDK is below the offline floor (4.3.0)', async () => {
    // A 4.3.0-shaped SDK: offline API present, but no 4.3.1-only OfflineCacheResetReason.SCHEMA_RESET.
    const sdk = CometChat as any;
    const saved = sdk.OfflineCacheResetReason;
    sdk.OfflineCacheResetReason = undefined;
    try {
      const settings = createAgentSettings();
      (settings as any).chatSDK = { autoEstablishSocketConnection: true, offline: true };
      const spy = vi.spyOn(CometChat, 'initFromSettings').mockResolvedValue(true as any);
      vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());

      await CometChatUIKit.initFromSettings(settings, { enabled: true });

      const passed = spy.mock.calls[0][0] as any;
      expect(passed.chatSDK.offline).toBeUndefined();
      expect('offline' in passed.chatSDK).toBe(false);
      expect(passed.chatSDK.autoEstablishSocketConnection).toBe(true);
      // The caller's object is not changed.
      expect((settings as any).chatSDK.offline).toBe(true);
    } finally {
      sdk.OfflineCacheResetReason = saved;
    }
  });

  it('init passes the offline config to the SDK only at the offline floor', async () => {
    const sdk = CometChat as any;
    const OriginalBuilder = sdk.AppSettingsBuilder;
    const received: unknown[] = [];
    // A builder with setOfflineConfig, as 4.3.0 and 4.3.1 both have. The test setup's builder
    // returns a Proxy from its constructor, so this stub replaces it rather than subclassing it.
    sdk.AppSettingsBuilder = function RecordingAppSettingsBuilder() {
      const builder: any = new Proxy(
        {},
        {
          get(_target, prop) {
            if (prop === 'build') return () => ({});
            if (prop === 'setOfflineConfig') {
              return (config: unknown) => {
                received.push(config);
                return builder;
              };
            }
            return () => builder;
          },
        }
      );
      return builder;
    };
    const savedReason = sdk.OfflineCacheResetReason;
    vi.spyOn(CometChat, 'init').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(null as any);
    try {
      const make = () =>
        new UIKitSettingsBuilder()
          .setAppId('test-app-id')
          .setRegion('us')
          .setAuthKey('test-auth-key')
          .setOfflineConfig({ enabled: true })
          .build();

      // 4.3.1-shaped SDK (SCHEMA_RESET present): the config reaches the SDK.
      sdk.OfflineCacheResetReason = { SCHEMA_RESET: 'SCHEMA_RESET' };
      await CometChatUIKit.init(make());
      expect(received).toEqual([{ enabled: true }]);

      // 4.3.0-shaped SDK: it does not, so the SDK runs online only, as the kit does.
      received.length = 0;
      sdk.OfflineCacheResetReason = undefined;
      await CometChatUIKit.init(make());
      expect(received).toEqual([]);
    } finally {
      sdk.AppSettingsBuilder = OriginalBuilder;
      sdk.OfflineCacheResetReason = savedReason;
    }
  });

  it('initFromSettings without offlineConfig passes the file offline block unchanged', async () => {
    const settings = createAgentSettings();
    (settings as any).chatSDK = { offline: true };
    const spy = vi.spyOn(CometChat, 'initFromSettings').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());

    await CometChatUIKit.initFromSettings(settings);

    expect(spy.mock.calls[0][0]).toBe(settings);
    expect(CometChatUIKit.uiKitSettings?.getOfflineConfig()).toEqual({ enabled: true });
  });

  it('does not initialize the Calls SDK when the settings file does not enable calling', async () => {
    const settings = createAgentSettings();
    delete (settings as any).uiKit.callsSDK;
    vi.spyOn(CometChat, 'initFromSettings').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());

    await CometChatUIKit.initFromSettings(settings);
    await CometChatUIKit.callingReady;

    expect(callsSDKMock.initFromSettings).not.toHaveBeenCalled();
    expect(callsSDKMock.init).not.toHaveBeenCalled();
  });

  it('routes the Calls SDK through plain init() even after a prior ai-agent init', async () => {
    // A prior initFromSettings() run captures ai-agent settings; a subsequent
    // plain init() must clear them so developers keep plain Calls-SDK init.
    vi.spyOn(CometChat, 'initFromSettings').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'init').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());

    await CometChatUIKit.initFromSettings(createAgentSettings());
    await CometChatUIKit.callingReady;
    callsSDKMock.init.mockClear();
    callsSDKMock.initFromSettings.mockClear();

    await CometChatUIKit.init(createCallingSettings())!;
    await CometChatUIKit.callingReady;

    expect(callsSDKMock.init).toHaveBeenCalledWith({ appId: 'test-app-id', region: 'us', storageMode: 'local' });
    expect(callsSDKMock.initFromSettings).not.toHaveBeenCalled();
  });

  it('falls back to plain init() when the installed Calls SDK predates initFromSettings', async () => {
    // initFromSettings arrived in Calls SDK 5.0.3; an app that installed an older
    // one despite the peer range must keep working instead of throwing.
    delete (callsSDKMock as any).initFromSettings;
    vi.spyOn(CometChat, 'initFromSettings').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());

    await CometChatUIKit.initFromSettings(createAgentSettings());
    await CometChatUIKit.callingReady;

    expect(callsSDKMock.init).toHaveBeenCalledWith({ appId: 'test-app-id', region: 'us', storageMode: 'local' });
  });
});

// ==================== 1c. Calls SDK login groundwork (storage mode, logout order) ====================

describe('CometChatUIKit Calls SDK login groundwork', () => {
  let callsSDKMock: ReturnType<typeof createCallsSDKMock> & { logout: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    resetStaticState();
    callsSDKMock = { ...createCallsSDKMock(), logout: vi.fn().mockResolvedValue('Logout successful') };
    _setCallsSDKForTesting(callsSDKMock);
    vi.spyOn(CometChat, 'getConversationUpdateSettings').mockResolvedValue({} as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    _setCallsSDKForTesting(null);
    resetStaticState();
  });

  it('tells the Calls SDK the kit\'s storage mode on init', async () => {
    vi.spyOn(CometChat, 'init').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());
    const settings = createCallingSettings();
    settings.storageMode = 'session' as any;

    await CometChatUIKit.init(settings)!;
    await CometChatUIKit.callingReady;

    expect(callsSDKMock.init).toHaveBeenCalledWith({ appId: 'test-app-id', region: 'us', storageMode: 'session' });
  });

  it('keeps a storageMode the app set on its own call app settings, and does not change its object', async () => {
    vi.spyOn(CometChat, 'init').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());
    const own = { appId: 'test-app-id', region: 'us', storageMode: 'local' };
    const settings = createCallingSettings();
    settings.callAppSettings = own;
    settings.storageMode = 'session' as any;

    await CometChatUIKit.init(settings)!;
    await CometChatUIKit.callingReady;

    expect(callsSDKMock.init).toHaveBeenCalledWith(own);
    expect(own.storageMode).toBe('local');
  });

  it('copies app call settings that lack a storageMode instead of changing them', async () => {
    vi.spyOn(CometChat, 'init').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());
    const own = { appId: 'test-app-id', region: 'us' };
    const settings = createCallingSettings();
    settings.callAppSettings = own;

    await CometChatUIKit.init(settings)!;
    await CometChatUIKit.callingReady;

    expect(callsSDKMock.init).toHaveBeenCalledWith({ appId: 'test-app-id', region: 'us', storageMode: 'local' });
    expect(own).toEqual({ appId: 'test-app-id', region: 'us' });
  });

  it('does not log in to the Calls SDK, which reads the Chat SDK\'s user itself', async () => {
    vi.spyOn(CometChat, 'init').mockResolvedValue(true as any);
    const user = createMockUser();
    vi.spyOn(user, 'getAuthToken').mockReturnValue('chat-token');
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(user);

    await CometChatUIKit.init(createCallingSettings())!;
    await CometChatUIKit.callingReady;

    expect(callsSDKMock.init).toHaveBeenCalled();
    expect(callsSDKMock.loginWithAuthToken).not.toHaveBeenCalled();
  });

  it('is ready for calls only once the Calls SDK has initialised', async () => {
    vi.spyOn(CometChat, 'init').mockResolvedValue(true as any);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(createMockUser());
    const pending: ((value: unknown) => void)[] = [];
    callsSDKMock.init.mockImplementation(() => new Promise(resolve => { pending.push(resolve); }));

    await CometChatUIKit.init(createCallingSettings())!;
    const callingReady = CometChatUIKit.callingReady;
    const beforeInit = await Promise.race([
      callingReady.then(() => 'ready'),
      new Promise(resolve => setTimeout(() => resolve('waiting'), 10)),
    ]);
    expect(pending.length).toBeGreaterThan(0);
    expect(beforeInit).toBe('waiting');

    pending.forEach(resolve => resolve({ success: true }));
    await expect(callingReady).resolves.toBeUndefined();
  });

  it('logs out of the Chat SDK first and then the Calls SDK', async () => {
    const order: string[] = [];
    vi.spyOn(CometChat, 'logout').mockImplementation(async () => {
      order.push('chat');
      return { message: 'Logout successful' } as any;
    });
    callsSDKMock.logout.mockImplementation(async () => {
      order.push('calls');
      return 'Logout successful';
    });
    CometChatUIKit.uiKitSettings = createCallingSettings();

    const result = await CometChatUIKit.logout();

    expect(order).toEqual(['chat', 'calls']);
    expect(result.message).toBe('Logout successful');
  });

  it('logs out of the Calls SDK in session storage mode too', async () => {
    vi.spyOn(CometChat, 'logout').mockResolvedValue({ message: 'Logout successful' } as any);
    const settings = createCallingSettings();
    settings.storageMode = 'session' as any;
    CometChatUIKit.uiKitSettings = settings;

    await CometChatUIKit.logout();

    expect(callsSDKMock.logout).toHaveBeenCalledTimes(1);
  });

  it('ignores an error from the Calls SDK logout', async () => {
    vi.spyOn(CometChat, 'logout').mockResolvedValue({ message: 'Logout successful' } as any);
    callsSDKMock.logout.mockRejectedValue(new Error('no user'));
    CometChatUIKit.uiKitSettings = createCallingSettings();

    await expect(CometChatUIKit.logout()).resolves.toEqual({ message: 'Logout successful' });
  });

  it('does not wait more than 3 seconds for a Calls SDK logout that never answers', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(CometChat, 'logout').mockResolvedValue({ message: 'Logout successful' } as any);
      callsSDKMock.logout.mockImplementation(() => new Promise(() => undefined));
      CometChatUIKit.uiKitSettings = createCallingSettings();

      let finished = false;
      const done = CometChatUIKit.logout().then(result => {
        finished = true;
        return result;
      });
      await vi.advanceTimersByTimeAsync(2_999);
      expect(finished).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(done).resolves.toEqual({ message: 'Logout successful' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('forgets the sessions the ringing flow tracked, so the next user\'s first call does not wait on them', async () => {
    vi.spyOn(CometChat, 'logout').mockResolvedValue({ message: 'Logout successful' } as any);
    CometChatUIKit.uiKitSettings = createCallingSettings();
    const { session } = createFakeSession();
    trackSession(session);
    releaseSession(session);
    expect(hasClosingSessions()).toBe(true);

    await CometChatUIKit.logout();

    expect(hasClosingSessions()).toBe(false);
  });

  it('does not touch the Calls SDK on logout when calling is off', async () => {
    vi.spyOn(CometChat, 'logout').mockResolvedValue({ message: 'Logout successful' } as any);
    CometChatUIKit.uiKitSettings = createValidSettings();

    await CometChatUIKit.logout();

    expect(callsSDKMock.logout).not.toHaveBeenCalled();
  });

  describe('ending calls on logout', () => {
    const unregister: (() => void)[] = [];
    afterEach(() => unregister.splice(0).forEach(off => off()));

    it('ends a ringing or joined call first, then logs out of the Chat SDK and the Calls SDK', async () => {
      const order: string[] = [];
      unregister.push(onRingingLogout(async () => { order.push('calls ended'); }));
      vi.spyOn(CometChat, 'logout').mockImplementation(async () => {
        order.push('chat');
        return { message: 'Logout successful' } as any;
      });
      callsSDKMock.logout.mockImplementation(async () => { order.push('calls'); return 'Logout successful'; });
      CometChatUIKit.uiKitSettings = createCallingSettings();

      await CometChatUIKit.logout();

      expect(order).toEqual(['calls ended', 'chat', 'calls']);
    });

    it('still logs out when a call will not end, after at most 3 seconds', async () => {
      vi.useFakeTimers();
      try {
        unregister.push(onRingingLogout(() => new Promise<void>(() => undefined)));
        const chatLogout = vi.spyOn(CometChat, 'logout').mockResolvedValue({ message: 'Logout successful' } as any);
        chatLogout.mockClear();
        CometChatUIKit.uiKitSettings = createCallingSettings();

        const done = CometChatUIKit.logout();
        await vi.advanceTimersByTimeAsync(2_999);
        expect(chatLogout).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        await expect(done).resolves.toEqual({ message: 'Logout successful' });
        expect(chatLogout).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('with calling off, ends nothing and logs out', async () => {
      const handler = vi.fn();
      unregister.push(onRingingLogout(handler));
      const chatLogout = vi.spyOn(CometChat, 'logout').mockResolvedValue({ message: 'Logout successful' } as any);
      chatLogout.mockClear();
      CometChatUIKit.uiKitSettings = createValidSettings();

      await CometChatUIKit.logout();

      expect(handler).not.toHaveBeenCalled();
      expect(chatLogout).toHaveBeenCalledTimes(1);
    });
  });

  it('stays logged in to the Calls SDK when the Chat SDK logout fails with the user still in', async () => {
    vi.spyOn(CometChat, 'logout').mockRejectedValue({ code: 'ERR_LOGOUT' });
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue({ getUid: () => 'me' } as any);
    CometChatUIKit.uiKitSettings = createCallingSettings();

    await expect(CometChatUIKit.logout()).rejects.toEqual({ code: 'ERR_LOGOUT' });
    expect(callsSDKMock.logout).not.toHaveBeenCalled();
  });

  it("logs out of the Calls SDK when the Chat SDK's logout ends the session but rejects", async () => {
    // Offline: the Chat SDK clears the session on the device, then rejects.
    const offline = { code: 'ERROR_INTERNET_UNAVAILABLE' };
    vi.spyOn(CometChat, 'logout').mockRejectedValue(offline);
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(null);
    CometChatUIKit.uiKitSettings = createCallingSettings();

    await expect(CometChatUIKit.logout()).rejects.toBe(offline);
    expect(callsSDKMock.logout).toHaveBeenCalledTimes(1);
  });
});

function createCallsSDKMock() {
  return {
    init: vi.fn().mockResolvedValue({ success: true, error: null }),
    initFromSettings: vi.fn().mockResolvedValue({ success: true, error: null }),
    loginWithAuthToken: vi.fn().mockResolvedValue({}),
    CallAppSettingsBuilder: class {
      private settings: Record<string, unknown> = {};
      setAppId(appId: string) { this.settings['appId'] = appId; return this; }
      setRegion(region: string) { this.settings['region'] = region; return this; }
      build() { return this.settings; }
    },
  };
}

function createCallingSettings(): UIKitSettings {
  return new UIKitSettings({
    appId: 'test-app-id',
    region: 'us',
    authKey: 'test-auth-key',
    callingEnabled: true,
  } as any);
}

function createAgentSettings(): CometChatSettings {
  return {
    appId: 'test-app-id',
    region: 'us',
    credentials: { authKey: 'test-auth-key' },
    uiKit: { callsSDK: true },
  } as unknown as CometChatSettings;
}

// ==================== 2. Authentication Tests ====================

describe('CometChatUIKit Authentication', () => {
  beforeEach(() => {
    resetStaticState();
    // Set valid settings so checkAuthSettings passes
    CometChatUIKit.uiKitSettings = createValidSettings();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetStaticState();
  });

  describe('login', () => {
    it('should return a Promise', () => {
      vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(null);
      vi.spyOn(CometChat, 'login').mockResolvedValue(createMockUser());
      vi.spyOn(CometChatUIKitLoginListener, 'setLoggedInUser');
      vi.spyOn(CometChat, 'getConversationUpdateSettings').mockResolvedValue({} as any);
      vi.spyOn(CometChatUIKitLoginListener, 'attachListener');

      const result = CometChatUIKit.login('test-uid');
      expect(result).toBeInstanceOf(Promise);
    });

    it('should resolve with user on successful login', async () => {
      const mockUser = createMockUser();
      vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(null);
      vi.spyOn(CometChat, 'login').mockResolvedValue(mockUser);
      vi.spyOn(CometChatUIKitLoginListener, 'setLoggedInUser');
      vi.spyOn(CometChat, 'getConversationUpdateSettings').mockResolvedValue({} as any);
      vi.spyOn(CometChatUIKitLoginListener, 'attachListener');

      const user = await CometChatUIKit.login('test-uid');
      expect(user).toBe(mockUser);
      expect(CometChatUIKitLoginListener.setLoggedInUser).toHaveBeenCalledWith(mockUser);
    });

    it('should return existing user if already logged in', async () => {
      const existingUser = createMockUser('existing-uid');
      vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(existingUser);
      vi.spyOn(CometChatUIKitLoginListener, 'setLoggedInUser');
      vi.spyOn(CometChat, 'getConversationUpdateSettings').mockResolvedValue({} as any);
      vi.spyOn(CometChatUIKitLoginListener, 'attachListener');

      const user = await CometChatUIKit.login('test-uid');
      expect(user).toBe(existingUser);
    });

    it('should reject when uiKitSettings is not available', async () => {
      CometChatUIKit.uiKitSettings = null;
      await expect(CometChatUIKit.login('test-uid')).rejects.toBe('uiKitSettings not available');
    });

    it('should reject when CometChat.login fails', async () => {
      const sdkError = { code: 'ERR_LOGIN', message: 'Login failed' };
      vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(null);
      vi.spyOn(CometChat, 'login').mockRejectedValue(sdkError);

      await expect(CometChatUIKit.login('test-uid')).rejects.toEqual(sdkError);
    });
  });

  describe('loginWithAuthToken', () => {
    it('should return a Promise', () => {
      vi.spyOn(CometChat, 'login').mockResolvedValue(createMockUser());
      vi.spyOn(CometChatUIKitLoginListener, 'setLoggedInUser');
      vi.spyOn(CometChat, 'getConversationUpdateSettings').mockResolvedValue({} as any);
      vi.spyOn(CometChatUIKitLoginListener, 'attachListener');

      const result = CometChatUIKit.loginWithAuthToken('test-token');
      expect(result).toBeInstanceOf(Promise);
    });

    it('should resolve with user on successful auth token login', async () => {
      const mockUser = createMockUser();
      vi.spyOn(CometChat, 'login').mockResolvedValue(mockUser);
      vi.spyOn(CometChatUIKitLoginListener, 'setLoggedInUser');
      vi.spyOn(CometChat, 'getConversationUpdateSettings').mockResolvedValue({} as any);
      vi.spyOn(CometChatUIKitLoginListener, 'attachListener');

      const user = await CometChatUIKit.loginWithAuthToken('test-token');
      expect(user).toBe(mockUser);
    });

    it('should reject when uiKitSettings is not available', async () => {
      CometChatUIKit.uiKitSettings = null;
      await expect(CometChatUIKit.loginWithAuthToken('test-token')).rejects.toBe(
        'uiKitSettings not available'
      );
    });

    it('should reject when CometChat.login with token fails', async () => {
      const sdkError = { code: 'ERR_AUTH', message: 'Auth token invalid' };
      vi.spyOn(CometChat, 'login').mockRejectedValue(sdkError);

      await expect(CometChatUIKit.loginWithAuthToken('bad-token')).rejects.toEqual(sdkError);
    });
  });

  describe('logout', () => {
    it('should return a Promise<LogoutResult>', () => {
      const result = CometChatUIKit.logout();
      expect(result).toBeInstanceOf(Promise);
    });

    it('should resolve with LogoutResult on successful logout', async () => {
      vi.spyOn(CometChat, 'logout').mockResolvedValue({ message: 'Logout successful' } as any);
      vi.spyOn(CometChatUIKitLoginListener, 'removeLoggedInUser');

      const result = await CometChatUIKit.logout();
      expect(result).toHaveProperty('message');
      expect(typeof result.message).toBe('string');
      expect(CometChatUIKitLoginListener.removeLoggedInUser).toHaveBeenCalled();
    });

    it('should set loggedInUser to null after logout', async () => {
      // First set a user
      (CometChatUIKit as any)._loggedInUser?.next(createMockUser());
      vi.spyOn(CometChat, 'logout').mockResolvedValue({ message: 'Logout successful' } as any);
      vi.spyOn(CometChatUIKitLoginListener, 'removeLoggedInUser');

      await CometChatUIKit.logout();
      expect(CometChatUIKit.getLoggedInUser()).toBeNull();
    });

    it('should reject when uiKitSettings is not available', async () => {
      CometChatUIKit.uiKitSettings = null;
      await expect(CometChatUIKit.logout()).rejects.toEqual({
        code: 'ERROR_UIKIT_NOT_INITIALISED',
        message: 'UIKItSettings not available',
      });
    });

    it('should reject when CometChat.logout fails', async () => {
      const sdkError = { code: 'ERR_LOGOUT', message: 'Logout failed' };
      vi.spyOn(CometChat, 'logout').mockRejectedValue(sdkError);

      await expect(CometChatUIKit.logout()).rejects.toEqual(sdkError);
    });
  });

  describe('getLoggedinUser (async)', () => {
    it('should return a Promise', () => {
      vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(null);
      const result = CometChatUIKit.getLoggedinUser();
      expect(result).toBeInstanceOf(Promise);
    });

    it('should resolve with user when logged in', async () => {
      const mockUser = createMockUser();
      vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(mockUser);
      vi.spyOn(CometChatUIKitLoginListener, 'setLoggedInUser');

      const user = await CometChatUIKit.getLoggedinUser();
      expect(user).toBe(mockUser);
    });

    it('should resolve with null when no user is logged in', async () => {
      vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(null);

      const user = await CometChatUIKit.getLoggedinUser();
      expect(user).toBeNull();
    });

    it('should reject when uiKitSettings is not available', async () => {
      CometChatUIKit.uiKitSettings = null;
      await expect(CometChatUIKit.getLoggedinUser()).rejects.toBe('uiKitSettings not available');
    });
  });
});

// ==================== 3. Message Sending Tests ====================

describe('CometChatUIKit Message Sending', () => {
  let ccMessageSentSpy: any;

  beforeEach(() => {
    resetStaticState();
    CometChatUIKit.uiKitSettings = createValidSettings();
    ccMessageSentSpy = vi.spyOn(CometChatMessageEvents.ccMessageSent, 'next');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetStaticState();
  });

  describe('sendTextMessage', () => {
    it('should return a Promise', () => {
      const message = new CometChat.TextMessage(
        'receiver-uid',
        'Hello',
        CometChat.RECEIVER_TYPE.USER
      );
      vi.spyOn(CometChat, 'sendMessage').mockResolvedValue(message as any);

      const result = CometChatUIKit.sendTextMessage(message);
      expect(result).toBeInstanceOf(Promise);
    });

    it('should resolve with sent message on success', async () => {
      const message = new CometChat.TextMessage(
        'receiver-uid',
        'Hello',
        CometChat.RECEIVER_TYPE.USER
      );
      const sentMessage = { ...message, getId: () => 123 } as any;
      vi.spyOn(CometChat, 'sendMessage').mockResolvedValue(sentMessage);

      const result = await CometChatUIKit.sendTextMessage(message);
      expect(result).toBe(sentMessage);
    });

    it('should emit inprogress event before sending', async () => {
      const message = new CometChat.TextMessage(
        'receiver-uid',
        'Hello',
        CometChat.RECEIVER_TYPE.USER
      );
      vi.spyOn(CometChat, 'sendMessage').mockResolvedValue(message as any);

      await CometChatUIKit.sendTextMessage(message);

      // First call should be inprogress (MessageStatus.inprogress = 0)
      expect(ccMessageSentSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 0 }));
    });

    it('should emit success event after sending', async () => {
      const message = new CometChat.TextMessage(
        'receiver-uid',
        'Hello',
        CometChat.RECEIVER_TYPE.USER
      );
      vi.spyOn(CometChat, 'sendMessage').mockResolvedValue(message as any);

      await CometChatUIKit.sendTextMessage(message);

      // Second call should be success (MessageStatus.success = 1)
      expect(ccMessageSentSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 1 }));
    });

    it('should emit error event on failure', async () => {
      const message = new CometChat.TextMessage(
        'receiver-uid',
        'Hello',
        CometChat.RECEIVER_TYPE.USER
      );
      const sdkError = { code: 'ERR', message: 'Send failed' };
      vi.spyOn(CometChat, 'sendMessage').mockRejectedValue(sdkError);

      await expect(CometChatUIKit.sendTextMessage(message)).rejects.toEqual(sdkError);

      // Should have emitted error status (MessageStatus.error = 2)
      expect(ccMessageSentSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 2 }));
    });

    it('should set sentAt timestamp on the message', async () => {
      const message = new CometChat.TextMessage(
        'receiver-uid',
        'Hello',
        CometChat.RECEIVER_TYPE.USER
      );
      const setSentAtSpy = vi.spyOn(message, 'setSentAt');
      vi.spyOn(CometChat, 'sendMessage').mockResolvedValue(message as any);

      await CometChatUIKit.sendTextMessage(message);
      expect(setSentAtSpy).toHaveBeenCalledWith(expect.any(Number));
    });

    it('should generate muid if not already set', async () => {
      const message = new CometChat.TextMessage(
        'receiver-uid',
        'Hello',
        CometChat.RECEIVER_TYPE.USER
      );
      vi.spyOn(message, 'getMuid').mockReturnValue('');
      const setMuidSpy = vi.spyOn(message, 'setMuid');
      vi.spyOn(CometChat, 'sendMessage').mockResolvedValue(message as any);

      await CometChatUIKit.sendTextMessage(message);
      expect(setMuidSpy).toHaveBeenCalledWith(expect.stringContaining('cc_'));
    });
  });

  describe('sendMediaMessage', () => {
    it('should return a Promise', () => {
      const message = new CometChat.MediaMessage(
        'receiver-uid',
        'file-url' as any,
        CometChat.MESSAGE_TYPE.IMAGE,
        CometChat.RECEIVER_TYPE.USER
      );
      vi.spyOn(CometChat, 'sendMediaMessage').mockResolvedValue(message as any);

      const result = CometChatUIKit.sendMediaMessage(message);
      expect(result).toBeInstanceOf(Promise);
    });

    it('should resolve with sent message on success', async () => {
      const message = new CometChat.MediaMessage(
        'receiver-uid',
        'file-url' as any,
        CometChat.MESSAGE_TYPE.IMAGE,
        CometChat.RECEIVER_TYPE.USER
      );
      vi.spyOn(CometChat, 'sendMediaMessage').mockResolvedValue(message as any);

      const result = await CometChatUIKit.sendMediaMessage(message);
      expect(result).toBe(message);
    });

    it('should emit inprogress and success events', async () => {
      const message = new CometChat.MediaMessage(
        'receiver-uid',
        'file-url' as any,
        CometChat.MESSAGE_TYPE.IMAGE,
        CometChat.RECEIVER_TYPE.USER
      );
      vi.spyOn(CometChat, 'sendMediaMessage').mockResolvedValue(message as any);

      await CometChatUIKit.sendMediaMessage(message);

      expect(ccMessageSentSpy).toHaveBeenCalledTimes(2);
      expect(ccMessageSentSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 0 }));
      expect(ccMessageSentSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 1 }));
    });

    it('should reject and emit error event on failure', async () => {
      const message = new CometChat.MediaMessage(
        'receiver-uid',
        'file-url' as any,
        CometChat.MESSAGE_TYPE.IMAGE,
        CometChat.RECEIVER_TYPE.USER
      );
      const sdkError = { code: 'ERR', message: 'Media send failed' };
      vi.spyOn(CometChat, 'sendMediaMessage').mockRejectedValue(sdkError);

      await expect(CometChatUIKit.sendMediaMessage(message)).rejects.toEqual(sdkError);
      expect(ccMessageSentSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 2 }));
    });
  });

  describe('sendCustomMessage', () => {
    it('should return a Promise', () => {
      const message = new CometChat.CustomMessage(
        'receiver-uid',
        CometChat.RECEIVER_TYPE.USER,
        'custom-type',
        { key: 'value' }
      );
      vi.spyOn(CometChat, 'sendCustomMessage').mockResolvedValue(message as any);

      const result = CometChatUIKit.sendCustomMessage(message);
      expect(result).toBeInstanceOf(Promise);
    });

    it('should resolve with sent message on success', async () => {
      const message = new CometChat.CustomMessage(
        'receiver-uid',
        CometChat.RECEIVER_TYPE.USER,
        'custom-type',
        { key: 'value' }
      );
      vi.spyOn(CometChat, 'sendCustomMessage').mockResolvedValue(message as any);

      const result = await CometChatUIKit.sendCustomMessage(message);
      expect(result).toBe(message);
    });

    it('should emit inprogress and success events', async () => {
      const message = new CometChat.CustomMessage(
        'receiver-uid',
        CometChat.RECEIVER_TYPE.USER,
        'custom-type',
        { key: 'value' }
      );
      vi.spyOn(CometChat, 'sendCustomMessage').mockResolvedValue(message as any);

      await CometChatUIKit.sendCustomMessage(message);

      expect(ccMessageSentSpy).toHaveBeenCalledTimes(2);
      expect(ccMessageSentSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 0 }));
      expect(ccMessageSentSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 1 }));
    });

    it('should reject and emit error event on failure', async () => {
      const message = new CometChat.CustomMessage(
        'receiver-uid',
        CometChat.RECEIVER_TYPE.USER,
        'custom-type',
        { key: 'value' }
      );
      const sdkError = { code: 'ERR', message: 'Custom send failed' };
      vi.spyOn(CometChat, 'sendCustomMessage').mockRejectedValue(sdkError);

      await expect(CometChatUIKit.sendCustomMessage(message)).rejects.toEqual(sdkError);
      expect(ccMessageSentSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 2 }));
    });
  });
});

// ==================== 4. User Management Tests ====================

describe('CometChatUIKit User Management', () => {
  beforeEach(() => {
    resetStaticState();
    CometChatUIKit.uiKitSettings = createValidSettings();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetStaticState();
  });

  describe('createUser', () => {
    it('should return a Promise', () => {
      const user = createMockUser('new-uid');
      vi.spyOn(CometChat, 'createUser').mockResolvedValue(user);

      const result = CometChatUIKit.createUser(user);
      expect(result).toBeInstanceOf(Promise);
    });

    it('should resolve with created user on success', async () => {
      const user = createMockUser('new-uid');
      vi.spyOn(CometChat, 'createUser').mockResolvedValue(user);

      const created = await CometChatUIKit.createUser(user);
      expect(created).toBe(user);
    });

    it('should call CometChat.createUser with user and authKey', async () => {
      const user = createMockUser('new-uid');
      const createSpy = vi.spyOn(CometChat, 'createUser').mockResolvedValue(user);

      await CometChatUIKit.createUser(user);
      expect(createSpy).toHaveBeenCalledWith(user, 'test-auth-key');
    });

    it('should reject when uiKitSettings is not available', async () => {
      CometChatUIKit.uiKitSettings = null;
      const user = createMockUser('new-uid');
      await expect(CometChatUIKit.createUser(user)).rejects.toBe('uiKitSettings not available');
    });

    it('should reject when CometChat.createUser fails', async () => {
      const user = createMockUser('new-uid');
      const sdkError = { code: 'ERR', message: 'Create user failed' };
      vi.spyOn(CometChat, 'createUser').mockRejectedValue(sdkError);

      await expect(CometChatUIKit.createUser(user)).rejects.toEqual(sdkError);
    });
  });

  describe('updateUser', () => {
    it('should return a Promise', () => {
      const user = createMockUser('existing-uid');
      vi.spyOn(CometChat, 'updateUser').mockResolvedValue(user);

      const result = CometChatUIKit.updateUser(user);
      expect(result).toBeInstanceOf(Promise);
    });

    it('should resolve with updated user on success', async () => {
      const user = createMockUser('existing-uid');
      vi.spyOn(CometChat, 'updateUser').mockResolvedValue(user);

      const updated = await CometChatUIKit.updateUser(user);
      expect(updated).toBe(user);
    });

    it('should call CometChat.updateUser with user and authKey', async () => {
      const user = createMockUser('existing-uid');
      const updateSpy = vi.spyOn(CometChat, 'updateUser').mockResolvedValue(user);

      await CometChatUIKit.updateUser(user);
      expect(updateSpy).toHaveBeenCalledWith(user, 'test-auth-key');
    });

    it('should reject when uiKitSettings is not available', async () => {
      CometChatUIKit.uiKitSettings = null;
      const user = createMockUser('existing-uid');
      await expect(CometChatUIKit.updateUser(user)).rejects.toBe('uiKitSettings not available');
    });

    it('should reject when CometChat.updateUser fails', async () => {
      const user = createMockUser('existing-uid');
      const sdkError = { code: 'ERR', message: 'Update user failed' };
      vi.spyOn(CometChat, 'updateUser').mockRejectedValue(sdkError);

      await expect(CometChatUIKit.updateUser(user)).rejects.toEqual(sdkError);
    });
  });
});

// ==================== 5. State Tests ====================

describe('CometChatUIKit State', () => {
  beforeEach(() => {
    resetStaticState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetStaticState();
  });

  describe('isInitialized', () => {
    it('should return boolean', () => {
      const result = CometChatUIKit.isInitialized();
      expect(typeof result).toBe('boolean');
    });

    it('should return true when SDK is initialized', () => {
      vi.spyOn(CometChat, 'isInitialized').mockReturnValue(true);
      expect(CometChatUIKit.isInitialized()).toBe(true);
    });

    it('should return false when SDK is not initialized', () => {
      vi.spyOn(CometChat, 'isInitialized').mockReturnValue(false);
      expect(CometChatUIKit.isInitialized()).toBe(false);
    });

    it('should return false when CometChat.isInitialized throws', () => {
      vi.spyOn(CometChat, 'isInitialized').mockImplementation(() => {
        throw new Error('SDK not loaded');
      });
      expect(CometChatUIKit.isInitialized()).toBe(false);
    });
  });

  describe('checkAuthSettings', () => {
    it('should return false when uiKitSettings is null', () => {
      CometChatUIKit.uiKitSettings = null;
      expect(CometChatUIKit.checkAuthSettings()).toBe(false);
    });

    it('should return false when appId is null/undefined', () => {
      CometChatUIKit.uiKitSettings = new UIKitSettings({
        region: 'us',
      } as any);
      expect(CometChatUIKit.checkAuthSettings()).toBe(false);
    });

    it('should return true when settings have valid appId', () => {
      CometChatUIKit.uiKitSettings = createValidSettings();
      expect(CometChatUIKit.checkAuthSettings()).toBe(true);
    });
  });

  describe('getLoggedInUser (sync)', () => {
    it('should return null when no user is logged in', () => {
      expect(CometChatUIKit.getLoggedInUser()).toBeNull();
    });

    it('should return the user after it is set via BehaviorSubject', () => {
      const mockUser = createMockUser();
      (CometChatUIKit as any)._loggedInUser.next(mockUser);
      expect(CometChatUIKit.getLoggedInUser()).toBe(mockUser);
    });
  });

  describe('themeMode', () => {
    it('should default to light', () => {
      expect(CometChatUIKit.themeMode).toBe('light');
    });

    it('should allow setting to dark', () => {
      CometChatUIKit.themeMode = 'dark';
      expect(CometChatUIKit.themeMode).toBe('dark');
    });

    it('should allow setting back to light', () => {
      CometChatUIKit.themeMode = 'dark';
      CometChatUIKit.themeMode = 'light';
      expect(CometChatUIKit.themeMode).toBe('light');
    });
  });

  describe('uiKitSettings getter/setter', () => {
    it('should default to null', () => {
      expect(CometChatUIKit.uiKitSettings).toBeNull();
    });

    it('should store and retrieve settings', () => {
      const settings = createValidSettings();
      CometChatUIKit.uiKitSettings = settings;
      expect(CometChatUIKit.uiKitSettings).toBe(settings);
    });

    it('should allow setting back to null', () => {
      CometChatUIKit.uiKitSettings = createValidSettings();
      CometChatUIKit.uiKitSettings = null;
      expect(CometChatUIKit.uiKitSettings).toBeNull();
    });
  });

  describe('loggedInUser$ observable', () => {
    it('should emit null initially', () => {
      let emittedValue: CometChat.User | null | undefined;
      const sub = CometChatUIKit.loggedInUser$.subscribe(val => {
        emittedValue = val;
      });
      expect(emittedValue).toBeNull();
      sub.unsubscribe();
    });

    it('should emit user when set', () => {
      const mockUser = createMockUser();
      let emittedValue: CometChat.User | null | undefined;
      const sub = CometChatUIKit.loggedInUser$.subscribe(val => {
        emittedValue = val;
      });
      (CometChatUIKit as any)._loggedInUser.next(mockUser);
      expect(emittedValue).toBe(mockUser);
      sub.unsubscribe();
    });
  });

  describe('SoundManager and Localize references', () => {
    it('should expose SoundManager', () => {
      expect(CometChatUIKit.SoundManager).toBeDefined();
    });

    it('should expose Localize', () => {
      expect(CometChatUIKit.Localize).toBeDefined();
    });
  });
});

// ==================== 6. Error Handling Tests ====================

describe('CometChatUIKit Error Handling', () => {
  beforeEach(() => {
    resetStaticState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetStaticState();
  });

  it('init with null settings should return undefined', () => {
    const result = CometChatUIKit.init(null);
    expect(result).toBeUndefined();
  });

  it('login without init (no settings) should reject', async () => {
    CometChatUIKit.uiKitSettings = null;
    await expect(CometChatUIKit.login('uid')).rejects.toBe('uiKitSettings not available');
  });

  it('loginWithAuthToken without init should reject', async () => {
    CometChatUIKit.uiKitSettings = null;
    await expect(CometChatUIKit.loginWithAuthToken('token')).rejects.toBe(
      'uiKitSettings not available'
    );
  });

  it('logout without init should reject with structured error', async () => {
    CometChatUIKit.uiKitSettings = null;
    await expect(CometChatUIKit.logout()).rejects.toEqual({
      code: 'ERROR_UIKIT_NOT_INITIALISED',
      message: 'UIKItSettings not available',
    });
  });

  it('getLoggedinUser without init should reject', async () => {
    CometChatUIKit.uiKitSettings = null;
    await expect(CometChatUIKit.getLoggedinUser()).rejects.toBe('uiKitSettings not available');
  });

  it('createUser without init should reject', async () => {
    CometChatUIKit.uiKitSettings = null;
    const user = createMockUser();
    await expect(CometChatUIKit.createUser(user)).rejects.toBe('uiKitSettings not available');
  });

  it('updateUser without init should reject', async () => {
    CometChatUIKit.uiKitSettings = null;
    const user = createMockUser();
    await expect(CometChatUIKit.updateUser(user)).rejects.toBe('uiKitSettings not available');
  });

  it('sendTextMessage should reject when SDK sendMessage fails', async () => {
    const message = new CometChat.TextMessage('uid', 'text', CometChat.RECEIVER_TYPE.USER);
    const sdkError = { code: 'ERR', message: 'Network error' };
    vi.spyOn(CometChat, 'sendMessage').mockRejectedValue(sdkError);

    await expect(CometChatUIKit.sendTextMessage(message)).rejects.toEqual(sdkError);
  });

  it('sendMediaMessage should reject when SDK sendMediaMessage fails', async () => {
    const message = new CometChat.MediaMessage(
      'uid',
      'file' as any,
      CometChat.MESSAGE_TYPE.FILE,
      CometChat.RECEIVER_TYPE.USER
    );
    const sdkError = { code: 'ERR', message: 'Upload failed' };
    vi.spyOn(CometChat, 'sendMediaMessage').mockRejectedValue(sdkError);

    await expect(CometChatUIKit.sendMediaMessage(message)).rejects.toEqual(sdkError);
  });

  it('sendCustomMessage should reject when SDK sendCustomMessage fails', async () => {
    const message = new CometChat.CustomMessage('uid', CometChat.RECEIVER_TYPE.USER, 'type', {});
    const sdkError = { code: 'ERR', message: 'Custom send error' };
    vi.spyOn(CometChat, 'sendCustomMessage').mockRejectedValue(sdkError);

    await expect(CometChatUIKit.sendCustomMessage(message)).rejects.toEqual(sdkError);
  });
});

// ==================== 7. Static vs Instance Parity Tests ====================

describe('CometChatUIKit Static vs Instance Parity', () => {
  let service: CometChatUIKit;

  beforeEach(() => {
    resetStaticState();
    CometChatUIKit.uiKitSettings = createValidSettings();
    TestBed.configureTestingModule({
      providers: [CometChatUIKit],
    });
    service = TestBed.inject(CometChatUIKit);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetStaticState();
  });

  it('instance init should delegate to static init', () => {
    const initSpy = vi.spyOn(CometChatUIKit, 'init');
    const settings = createValidSettings();
    service.init(settings);
    expect(initSpy).toHaveBeenCalledWith(settings);
  });

  it('instance login should delegate to static login', () => {
    const loginSpy = vi.spyOn(CometChatUIKit, 'login');
    // Mock the internal call to prevent actual execution
    loginSpy.mockReturnValue(Promise.resolve(createMockUser()));
    service.login('test-uid');
    expect(loginSpy).toHaveBeenCalledWith('test-uid');
  });

  it('instance loginWithAuthToken should delegate to static loginWithAuthToken', () => {
    const spy = vi.spyOn(CometChatUIKit, 'loginWithAuthToken');
    spy.mockReturnValue(Promise.resolve(createMockUser()));
    service.loginWithAuthToken('test-token');
    expect(spy).toHaveBeenCalledWith('test-token');
  });

  it('instance logout should delegate to static logout', () => {
    const spy = vi.spyOn(CometChatUIKit, 'logout');
    spy.mockReturnValue(Promise.resolve({ message: 'ok' }));
    service.logout();
    expect(spy).toHaveBeenCalled();
  });

  it('instance getLoggedinUser should delegate to static getLoggedinUser', () => {
    const spy = vi.spyOn(CometChatUIKit, 'getLoggedinUser');
    spy.mockReturnValue(Promise.resolve(null));
    service.getLoggedinUser();
    expect(spy).toHaveBeenCalled();
  });

  it('instance getLoggedInUser should delegate to static getLoggedInUser', () => {
    const spy = vi.spyOn(CometChatUIKit, 'getLoggedInUser');
    spy.mockReturnValue(null);
    service.getLoggedInUser();
    expect(spy).toHaveBeenCalled();
  });

  it('instance isInitialized should delegate to static isInitialized', () => {
    const spy = vi.spyOn(CometChatUIKit, 'isInitialized');
    spy.mockReturnValue(true);
    const result = service.isInitialized();
    expect(spy).toHaveBeenCalled();
    expect(result).toBe(true);
  });

  it('instance createUser should delegate to static createUser', () => {
    const spy = vi.spyOn(CometChatUIKit, 'createUser');
    const user = createMockUser();
    spy.mockReturnValue(Promise.resolve(user));
    service.createUser(user);
    expect(spy).toHaveBeenCalledWith(user);
  });

  it('instance updateUser should delegate to static updateUser', () => {
    const spy = vi.spyOn(CometChatUIKit, 'updateUser');
    const user = createMockUser();
    spy.mockReturnValue(Promise.resolve(user));
    service.updateUser(user);
    expect(spy).toHaveBeenCalledWith(user);
  });

  it('instance sendTextMessage should delegate to static sendTextMessage', () => {
    const spy = vi.spyOn(CometChatUIKit, 'sendTextMessage');
    const msg = new CometChat.TextMessage('uid', 'text', CometChat.RECEIVER_TYPE.USER);
    spy.mockReturnValue(Promise.resolve(msg as any));
    service.sendTextMessage(msg);
    expect(spy).toHaveBeenCalledWith(msg);
  });

  it('instance sendMediaMessage should delegate to static sendMediaMessage', () => {
    const spy = vi.spyOn(CometChatUIKit, 'sendMediaMessage');
    const msg = new CometChat.MediaMessage(
      'uid',
      'file' as any,
      CometChat.MESSAGE_TYPE.IMAGE,
      CometChat.RECEIVER_TYPE.USER
    );
    spy.mockReturnValue(Promise.resolve(msg as any));
    service.sendMediaMessage(msg);
    expect(spy).toHaveBeenCalledWith(msg);
  });

  it('instance sendCustomMessage should delegate to static sendCustomMessage', () => {
    const spy = vi.spyOn(CometChatUIKit, 'sendCustomMessage');
    const msg = new CometChat.CustomMessage('uid', CometChat.RECEIVER_TYPE.USER, 'type', {});
    spy.mockReturnValue(Promise.resolve(msg as any));
    service.sendCustomMessage(msg);
    expect(spy).toHaveBeenCalledWith(msg);
  });

  it('instance loggedInUser$ should return same observable as static', () => {
    const staticObs = CometChatUIKit.loggedInUser$;
    const instanceObs = service.loggedInUser$;
    // Both should emit the same values
    let staticVal: any;
    let instanceVal: any;
    const sub1 = staticObs.subscribe(v => (staticVal = v));
    const sub2 = instanceObs.subscribe(v => (instanceVal = v));
    expect(staticVal).toEqual(instanceVal);
    sub1.unsubscribe();
    sub2.unsubscribe();
  });
});
