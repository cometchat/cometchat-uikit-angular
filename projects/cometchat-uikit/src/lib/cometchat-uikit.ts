import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { CometChat, CometChatSettings } from '@cometchat/chat-sdk-javascript';
import { CometChatLocalize } from './resources/CometChatLocalize/cometchat-localize';
import { CometChatOfflineConfig, UIKitSettings, UIKitSettingsBuilder } from './UIKitSettings';
import { CometChatSoundManager } from './resources/CometChatSoundManager/CometChatSoundManager';
import { CometChatUIKitLoginListener } from './CometChatUIKitLoginListener';
import { ChatSdkEventInitializer } from './utils/ChatSdkEventInitializer';
import { InitResult, LogoutResult } from './modals/CometChatUIKitInterfaces';
import { CometChatLogger, LogLevel } from './utils/CometChatLogger';
import { CometChatUIKitCalls, getCometChatCalls } from './CometChatCalls';
import { withCallsStorageMode } from './utils/calls-app-settings';
import { endRingingCallsForLogout, LOGOUT_CALL_WAIT_MS } from './services/ringing-lifecycle';
import { resetTrackedSessions } from './services/ringing-sessions';
import { OfflineHub } from './utils/offline/offline-hub';
import { hasOfflineSdk } from './utils/offline/offline-gate';
import {
  sendTextMessage,
  sendMediaMessage,
  sendCustomMessage,
  createUser,
  updateUser,
} from './cometchat-uikit.utils';
import { setGlobalLayoutDirection } from './utils/layout-direction';
import type { CometChatLayoutDirection } from './utils/layout-direction';

// Re-export types for backward compatibility
export type { CometChatUiKitWindow } from './cometchat-uikit.types';

// Window type augmentation
declare global {
  interface Window {
    CometChatUiKit: { name: string; version: string };
  }
}

/**
 * `CometChatUIKit` provides a dual-API architecture for Angular applications.
 *
 * Enables SDK initialization and interaction both before Angular bootstraps
 * (via static methods in `main.ts`) and within Angular components (via DI).
 *
 * @example
 * // Static usage in main.ts
 * CometChatUIKit.init(settings).then(() => bootstrapApplication(AppComponent));
 *
 * @example
 * // Injectable usage in components
 * constructor(private uiKit: CometChatUIKit) {
 *   this.uiKit.loggedInUser$.subscribe(user => CometChatLogger.info(user));
 * }
 */
@Injectable({ providedIn: 'root' })
export class CometChatUIKit {
  private static _uiKitSettings: UIKitSettings | null = null;
  private static _loggedInUser: BehaviorSubject<CometChat.User | null> =
    new BehaviorSubject<CometChat.User | null>(null);
  private static _conversationUpdateSettings: CometChat.ConversationUpdateSettings;
  private static _themeMode: 'light' | 'dark' = 'light';
  /**
   * Parsed `cometchat-settings.json` captured when the kit was initialized via
   * `initFromSettings()`. Non-null only on the AI agent / skills path — it is
   * what tells `initCalling()` to route the Calls SDK through its own
   * `initFromSettings()` so `integrationSource = "ai-agent"` propagates to the
   * Calls SDK the same way it already does for the Chat SDK.
   */
  private static _cometChatSettings: CometChatSettings | null = null;

  static SoundManager: typeof CometChatSoundManager = CometChatSoundManager;
  static Localize: typeof CometChatLocalize = CometChatLocalize;
  static callingReady: Promise<void> = Promise.resolve();

  // ── Settings Accessors ────────────────────────────────────────────────────

  static get uiKitSettings(): UIKitSettings | null { return CometChatUIKit._uiKitSettings; }
  static set uiKitSettings(value: UIKitSettings | null) { CometChatUIKit._uiKitSettings = value; }
  static get conversationUpdateSettings(): CometChat.ConversationUpdateSettings { return CometChatUIKit._conversationUpdateSettings; }
  static set conversationUpdateSettings(value: CometChat.ConversationUpdateSettings) { CometChatUIKit._conversationUpdateSettings = value; }
  static get themeMode(): 'light' | 'dark' { return CometChatUIKit._themeMode; }
  static set themeMode(value: 'light' | 'dark') { CometChatUIKit._themeMode = value; }

  // ── User State ────────────────────────────────────────────────────────────

  static get loggedInUser$(): Observable<CometChat.User | null> {
    return CometChatUIKit._loggedInUser.asObservable();
  }
  get loggedInUser$(): Observable<CometChat.User | null> { return CometChatUIKit.loggedInUser$; }

  static getLoggedInUser(): CometChat.User | null { return CometChatUIKit._loggedInUser.getValue(); }
  getLoggedInUser(): CometChat.User | null { return CometChatUIKit.getLoggedInUser(); }

  // ── Initialization ────────────────────────────────────────────────────────

  static init(uiKitSettings: UIKitSettings | null): Promise<InitResult> | undefined {
    CometChatUIKit._uiKitSettings = uiKitSettings;
    // Plain developer path — the Calls SDK must go through plain init() too.
    CometChatUIKit._cometChatSettings = null;
    // Before any await, so components created while init runs see it.
    setGlobalLayoutDirection(uiKitSettings?.getLayoutDirection?.() ?? 'auto');
    if (!CometChatUIKit.checkAuthSettings()) return undefined;
    const builder = new CometChat.AppSettingsBuilder();
    if (uiKitSettings!.getRoles()) { builder.subscribePresenceForRoles(uiKitSettings!.getRoles()!); }
    else if (uiKitSettings!.getSubscriptionType() === 'ALL_USERS') { builder.subscribePresenceForAllUsers(); }
    else if (uiKitSettings!.getSubscriptionType() === 'FRIENDS') { builder.subscribePresenceForFriends(); }
    builder.autoEstablishSocketConnection(uiKitSettings!.isAutoEstablishSocketConnection());
    builder.setRegion(uiKitSettings!.getRegion());
    if (uiKitSettings!.getAdminHost()) { builder.overrideAdminHost(uiKitSettings!.getAdminHost()!); }
    if (uiKitSettings!.getClientHost()) { builder.overrideClientHost(uiKitSettings!.getClientHost()!); }
    builder.setStorageMode(uiKitSettings!.getStorageMode() as any);
    // Pass-through only, and only on an SDK at the offline floor (4.3.1). Published 4.3.0 also
    // has setOfflineConfig, but the kit runs online only on it, so the SDK must not run offline
    // under it either: a half-on SDK would queue and cache while the kit's screens act online.
    const offlineConfig = uiKitSettings!.getOfflineConfig?.();
    if (offlineConfig && hasOfflineSdk() && typeof (builder as any).setOfflineConfig === 'function') {
      (builder as any).setOfflineConfig(offlineConfig);
    }
    const appSettings = builder.build();
    if (CometChat.setSource) { CometChat.setSource('uikit-v5', 'web', 'angular'); }
    CometChatLocalize.setCurrentLanguage(CometChatLocalize.getBrowserLanguage());
    return new Promise((resolve, reject) => {
      window.CometChatUiKit = { name: '@cometchat/chat-uikit-angular', version: '5.5.0' };
      CometChat.init(uiKitSettings?.appId, appSettings)
        .then(() => {
          OfflineHub.getInstance().start();
          CometChat.getLoggedinUser()
            .then((user: CometChat.User | null) => {
              if (user) { CometChatUIKitLoginListener.setLoggedInUser(user); CometChatUIKit._loggedInUser.next(user); this.initiateAfterLogin(); }
              return resolve({ user });
            })
            .catch((error: CometChat.CometChatException) => { CometChatLogger.error('CometChatUIKit', 'Initialization failed:', error); return reject(error); });
        })
        .catch((error: CometChat.CometChatException) => reject(error));
    });
  }
  init(uiKitSettings: UIKitSettings | null): Promise<InitResult> | undefined { return CometChatUIKit.init(uiKitSettings); }

  /**
   * File-based init for AI agent skills.
   * Accepts a parsed `cometchat-settings.json` object and delegates to the
   * Chat SDK's file-based init, which internally sets
   * `integrationSource = "ai-agent"` for telemetry. The same settings object is
   * retained so that, when calling is enabled, the Calls SDK is initialized via
   * `CometChatCalls.initFromSettings()` and reports the same source.
   *
   * This method is independent of `init()` — it does NOT call `init()`.
   * It builds UIKitSettings internally so login/createUser/updateUser keep working.
   *
   * Offline support works the same as on `init()`: pass `offlineConfig` (the
   * config `UIKitSettingsBuilder.setOfflineConfig()` takes) and it reaches the
   * SDK as `chatSDK.offline`, replacing any value in the settings file. Without
   * it, the file's `chatSDK.offline` reaches the SDK unchanged.
   *
   * @param settings - The parsed cometchat-settings.json object.
   * @param offlineConfig - Optional offline support settings for the Chat SDK.
   * @internal — excluded from public API docs
   */
  static initFromSettings(
    settings: CometChatSettings,
    offlineConfig?: CometChatOfflineConfig
  ): Promise<InitResult> {
    // Offline: a code-level config wins over the file's; the caller's object is left as is.
    // `chatSDK.offline` is typed by SDK 4.3+ only; it is read and written
    // structurally so the kit also compiles against 4.2.x (peer `^4.2.0`).
    if (offlineConfig) {
      settings = {
        ...settings,
        chatSDK: {
          ...settings.chatSDK,
          offline: offlineConfig,
        } as CometChatSettings['chatSDK'],
      };
    }
    const fileOffline: unknown = (settings.chatSDK as { offline?: unknown } | undefined)?.offline;
    // Below the offline floor (4.3.0 and older) the SDK must not run offline either, or it would
    // queue and cache while the kit's screens act online: drop `chatSDK.offline` from what the SDK
    // gets. The caller's object is left as is.
    if (fileOffline !== undefined && !hasOfflineSdk()) {
      const chatSDK = { ...((settings.chatSDK ?? {}) as Record<string, unknown>) };
      delete chatSDK['offline'];
      settings = { ...settings, chatSDK: chatSDK as CometChatSettings['chatSDK'] };
    }
    const effectiveOffline: CometChatOfflineConfig | undefined =
      typeof fileOffline === 'boolean'
        ? { enabled: fileOffline }
        : fileOffline && typeof fileOffline === 'object'
          ? (fileOffline as CometChatOfflineConfig)
          : undefined;

    // Extract UIKit-specific config from the settings JSON
    const authKey = settings.credentials?.authKey;
    const subscribeAll = settings.uiKit?.['subscribePresenceForAllUsers'] ?? true;
    // Calling stays opt-in on this path too — enabled only when the settings
    // file declares a `callsSDK` block, matching the React UI Kit's key.
    const callingEnabled = !!settings.uiKit?.['callsSDK'];

    // Build UIKitSettings so downstream code (login, enableCalling, etc.) works unchanged
    const builder = new UIKitSettingsBuilder()
      .setAppId(settings.appId)
      .setRegion(settings.region);
    if (authKey) { builder.setAuthKey(authKey); }
    if (subscribeAll) { builder.subscribePresenceForAllUsers(); }
    if (callingEnabled) { builder.setCallingEnabled(true); }
    // Same as init(): the kit's settings carry the offline config the SDK was given.
    if (effectiveOffline) {
      builder.setOfflineConfig(effectiveOffline);
    }
    CometChatUIKit._uiKitSettings = builder.build();

    // Retained for the Calls SDK: initCalling() uses its presence to pick
    // CometChatCalls.initFromSettings() over plain CometChatCalls.init().
    CometChatUIKit._cometChatSettings = settings;

    // Set source for telemetry
    if (CometChat.setSource) { CometChat.setSource('uikit-v5', 'web', 'angular'); }
    CometChatLocalize.setCurrentLanguage(CometChatLocalize.getBrowserLanguage());

    // CRITICAL: Call CometChat.initFromSettings() (NOT CometChat.init()).
    // This is the SDK's file-based init path which sets
    // integrationSource = "ai-agent" for telemetry.
    return new Promise((resolve, reject) => {
      window.CometChatUiKit = { name: '@cometchat/chat-uikit-angular', version: '5.5.0' };

      // `chatSDK.offline` (from the file or `offlineConfig`) reaches the SDK here.
      CometChat.initFromSettings(settings)
        .then(() => {
          OfflineHub.getInstance().start();
          CometChat.getLoggedinUser()
            .then((user: CometChat.User | null) => {
              if (user) {
                CometChatUIKitLoginListener.setLoggedInUser(user);
                CometChatUIKit._loggedInUser.next(user);
                this.initiateAfterLogin();
              }
              return resolve({ user });
            })
            .catch((error: CometChat.CometChatException) => {
              CometChatLogger.error('CometChatUIKit', 'Initialization failed:', error);
              return reject(error);
            });
        })
        .catch((error: CometChat.CometChatException) => {
          return reject(error);
        });
    });
  }

  // ── Layout direction ──────────────────────────────────────────────────────

  /**
   * Changes the global layout direction after init.
   *
   * Applies to components created afterwards; components already on screen
   * keep their direction until they are created again (reopen the screen).
   * A component's own `layoutDirection` input still overrides it.
   *
   * @param direction - `'auto'` (follow the app), `'ltr'` or `'rtl'`.
   */
  static setLayoutDirection(direction: CometChatLayoutDirection): void {
    setGlobalLayoutDirection(direction);
  }

  static isInitialized(): boolean {
    try { return CometChat.isInitialized(); } catch (error) { CometChatLogger.error('CometChatUIKit', 'isInitialized check failed:', error); return false; }
  }
  isInitialized(): boolean { return CometChatUIKit.isInitialized(); }

  static setLogLevel(level: LogLevel): void { CometChatLogger.setLogLevel(level); }
  setLogLevel(level: LogLevel): void { CometChatUIKit.setLogLevel(level); }

  static isCallingEnabled(): boolean { return CometChatUIKit._uiKitSettings?.isCallingEnabled() ?? false; }
  isCallingEnabled(): boolean { return CometChatUIKit.isCallingEnabled(); }

  // ── Post-Login Setup ──────────────────────────────────────────────────────

  private static initiateAfterLogin(): void {
    OfflineHub.getInstance().onLogin(CometChatUIKit.getLoggedInUser());
    if (CometChatUIKit._uiKitSettings != null) {
      CometChat.getConversationUpdateSettings().then((res: CometChat.ConversationUpdateSettings) => {
        CometChatUIKit._conversationUpdateSettings = res;
      });
      ChatSdkEventInitializer.attachListeners();
      CometChatUIKitLoginListener.attachListener();
      if (CometChatUIKit.isCallingEnabled()) { CometChatUIKit.callingReady = CometChatUIKit.initCalling(); }
    }
  }

  private static async initCalling(): Promise<void> {
    try {
      const callsSDK = await getCometChatCalls();
      if (callsSDK) {
        const settings = CometChatUIKit._cometChatSettings;
        // On the AI agent / skills path (`initFromSettings`) route the Calls SDK
        // through its own file-based init so it reports
        // `integrationSource = "ai-agent"`, mirroring the Chat SDK. It arrived in
        // @cometchat/calls-sdk-javascript 5.0.3, so every version the peer range
        // allows has it; an app that installed an older one anyway falls back to
        // plain init().
        const initCallsSDK: Promise<unknown> =
          settings && typeof callsSDK.initFromSettings === 'function'
            ? callsSDK.initFromSettings(settings)
            : callsSDK.init(
              withCallsStorageMode(
                CometChatUIKit._uiKitSettings?.getCallAppSettings() ??
                  new callsSDK.CallAppSettingsBuilder()
                    .setAppId(CometChatUIKit._uiKitSettings?.appId ?? '')
                    .setRegion(CometChatUIKit._uiKitSettings?.region ?? '')
                    .build(),
                CometChatUIKit._uiKitSettings?.getStorageMode()
              )
            );
        // Waited for, so that calling is ready once the Calls SDK is. The kit doesn't log in to the
        // Calls SDK: from 5.1 with the stored-user fix it reads the Chat SDK's logged-in user on
        // demand, from the storage given above, as the React kit relies on too.
        try {
          const result = (await initCallsSDK) as { success?: boolean; error?: unknown } | undefined;
          // The Calls SDK reports validation failures in the resolved value
          // instead of rejecting, so surface those too.
          if (result?.success === false) { CometChatLogger.error('CometChatUIKit', 'CometChatUIKitCalls initialization failed:', result.error); }
        } catch (error) {
          CometChatLogger.error('CometChatUIKit', 'CometChatUIKitCalls initialization failed:', error);
        }
      }
    } catch (e) { CometChatLogger.error('CometChatUIKit', 'initCalling error:', e); }
  }

  // ── Authentication ────────────────────────────────────────────────────────

  static login(uid: string): Promise<CometChat.User> {
    return new Promise((resolve, reject) => {
      if (!CometChatUIKit.checkAuthSettings()) return reject('uiKitSettings not available');
      CometChatUIKit.getLoggedinUser()?.then(user => {
        if (user) {
          CometChatUIKitLoginListener.setLoggedInUser(user); CometChatUIKit._loggedInUser.next(user);
          this.initiateAfterLogin(); return resolve(user);
        }
        CometChat.login(uid, CometChatUIKit._uiKitSettings!.authKey!)
          .then((user: CometChat.User) => {
            CometChatUIKitLoginListener.setLoggedInUser(user); CometChatUIKit._loggedInUser.next(user);
            this.initiateAfterLogin(); return resolve(user);
          })
          .catch((error: CometChat.CometChatException) => reject(error));
      });
    });
  }
  login(uid: string): Promise<CometChat.User> { return CometChatUIKit.login(uid); }

  static loginWithAuthToken(authToken: string): Promise<CometChat.User> {
    return new Promise((resolve, reject) => {
      if (!CometChatUIKit.checkAuthSettings()) return reject('uiKitSettings not available');
      CometChat.login(authToken)
        .then((user: CometChat.User) => {
          CometChatUIKitLoginListener.setLoggedInUser(user); CometChatUIKit._loggedInUser.next(user);
          this.initiateAfterLogin(); return resolve(user);
        })
        .catch((error: CometChat.CometChatException) => reject(error));
    });
  }
  loginWithAuthToken(authToken: string): Promise<CometChat.User> { return CometChatUIKit.loginWithAuthToken(authToken); }

  static getLoggedinUser(): Promise<CometChat.User | null> {
    return new Promise((resolve, reject) => {
      if (!CometChatUIKit.checkAuthSettings()) return reject('uiKitSettings not available');
      CometChat.getLoggedinUser()
        .then((user: CometChat.User | null) => {
          if (user) { CometChatUIKitLoginListener.setLoggedInUser(user); CometChatUIKit._loggedInUser.next(user); }
          return resolve(user);
        })
        .catch((error: CometChat.CometChatException) => reject(error));
    });
  }
  getLoggedinUser(): Promise<CometChat.User | null> { return CometChatUIKit.getLoggedinUser(); }

  static logout(): Promise<LogoutResult> {
    return new Promise((resolve, reject) => {
      if (!CometChatUIKit.checkAuthSettings()) {
        return reject({ code: 'ERROR_UIKIT_NOT_INITIALISED', message: 'UIKItSettings not available' });
      }
      // A call that rings or runs ends first, while the Calls SDK still has the user to end it as
      // (waiting at most 3 s). Without calling there is no call to end.
      const endCalls: Promise<void> | null = CometChatUIKit.isCallingEnabled()
        ? endRingingCallsForLogout()
        : null;
      (endCalls ? endCalls.then(() => CometChat.logout()) : CometChat.logout())
        .then(async (message: object) => {
          // Chat SDK first, then the Calls SDK. By then the Chat SDK's stored user is gone, so the
          // Calls SDK has nothing of the Chat SDK's to remove and other tabs see one logout.
          await CometChatUIKit.logoutCalling();
          // The next user's first call must not wait on a session of this user's.
          resetTrackedSessions();
          ChatSdkEventInitializer.detachListeners();
          CometChatUIKitLoginListener.removeLoggedInUser();
          CometChatUIKit._loggedInUser.next(null);
          return resolve({ message: (message as { message?: string })?.message || 'Logout successful' });
        })
        .catch(async (error: CometChat.CometChatException) => {
          // Offline, the Chat SDK ends the session on the device and then rejects: the Calls SDK
          // logs out with it, so the next user's calls aren't placed as this one.
          const user = await CometChat.getLoggedinUser().catch(() => null);
          if (!user) {
            await CometChatUIKit.logoutCalling();
            resetTrackedSessions();
          }
          reject(error);
        });
    });
  }
  logout(): Promise<LogoutResult> { return CometChatUIKit.logout(); }

  /**
   * Signs the Calls SDK out after the Chat SDK has logged out, ignoring its errors: it throws when
   * it holds no user, and the Chat SDK is logged out either way. With the stored-user fix (Calls
   * SDK 5.1) it only retires a login of its own, in the storage that login was saved in, so this
   * is safe in both storage modes.
   */
  private static async logoutCalling(): Promise<void> {
    if (!CometChatUIKit.isCallingEnabled()) return;
    try {
      const callsSDK = CometChatUIKitCalls ?? (await getCometChatCalls());
      // Bounded, so a Calls SDK that never answers can't keep the user from logging out.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>(resolve => {
        timer = setTimeout(resolve, LOGOUT_CALL_WAIT_MS);
      });
      try {
        await Promise.race([Promise.resolve(callsSDK?.logout?.()), timeout]);
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // No Calls user to log out.
    }
  }

  static checkAuthSettings(): boolean {
    return CometChatUIKit.uiKitSettings != null && CometChatUIKit.uiKitSettings!.appId != null;
  }

  // ── User Management ───────────────────────────────────────────────────────

  static createUser(user: CometChat.User): Promise<CometChat.User> {
    if (!CometChatUIKit.checkAuthSettings()) return Promise.reject('uiKitSettings not available');
    return createUser(user, CometChatUIKit.uiKitSettings!.authKey!);
  }
  createUser(user: CometChat.User): Promise<CometChat.User> { return CometChatUIKit.createUser(user); }

  static updateUser(user: CometChat.User): Promise<CometChat.User> {
    if (!CometChatUIKit.checkAuthSettings()) return Promise.reject('uiKitSettings not available');
    return updateUser(user, CometChatUIKit.uiKitSettings!.authKey!);
  }
  updateUser(user: CometChat.User): Promise<CometChat.User> { return CometChatUIKit.updateUser(user); }

  // ── Message Sending ───────────────────────────────────────────────────────

  static sendTextMessage(message: CometChat.TextMessage): Promise<CometChat.BaseMessage> {
    return sendTextMessage(message);
  }
  sendTextMessage(message: CometChat.TextMessage): Promise<CometChat.BaseMessage> { return CometChatUIKit.sendTextMessage(message); }

  static sendMediaMessage(message: CometChat.MediaMessage): Promise<CometChat.BaseMessage> {
    return sendMediaMessage(message);
  }
  sendMediaMessage(message: CometChat.MediaMessage): Promise<CometChat.BaseMessage> { return CometChatUIKit.sendMediaMessage(message); }

  static sendCustomMessage(message: CometChat.CustomMessage): Promise<CometChat.BaseMessage> {
    return sendCustomMessage(message);
  }
  sendCustomMessage(message: CometChat.CustomMessage): Promise<CometChat.BaseMessage> { return CometChatUIKit.sendCustomMessage(message); }
}
