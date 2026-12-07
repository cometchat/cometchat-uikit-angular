import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatSoundManager } from '../resources/CometChatSoundManager/CometChatSoundManager';
import { CometChatCallEvents } from '../events/CometChatCallEvents';
import { CometChatUIEvents } from '../events/CometChatUIEvents';
import { CometChatMessageEvents } from '../events/CometChatMessageEvents';
import { CometChatUIKitConstants } from '../constants';
import { CometChatUIKitUtility } from '../CometChatUIKitUtility';
import { MessageStatus } from '../Enums/Enums';
import { CometChatLogger } from '../utils/CometChatLogger';
import { injectCallStore, storeField, type CallScreenOptions } from './call-store.service';
import {
  RingingCallService,
  canRingIncomingCalls,
  currentRingingContext,
  injectRingingCallService,
  isRingingFlowCall,
  leaveSession,
} from './ringing-call.service';
import { incomingRingingHere } from './ringing-callee.service';
import { CometChatUIKit } from '../cometchat-uikit';
import { hasMessageId } from '../utils/to-call';
import { COMETCHAT_GLOBAL_CONFIG, type GlobalConfig } from './global-config.service';

/** The call store's owner when a call is placed without a call buttons component naming itself. */
const DEFAULT_PLACER = 'call-buttons';

/**
 * CallButtonsService manages call state, call initiation, call listener registration,
 * event subscriptions, and button disabled state for the call buttons component.
 * @Injectable providedIn: 'root'
 */
@Injectable({ providedIn: 'root' })
export class CallButtonsService implements OnDestroy {
  // The call itself lives in the call store, shared by every call button and drawn by the call host
  // (or by the button that placed it). These signals are views of it, so they can still be written
  // here as before.
  /** @internal The call store of the ringing flow, read by the call host and the call buttons. */
  readonly store = injectCallStore();

  private _activeCall = storeField(this.store, 'activeCall');
  readonly activeCall = this._activeCall.asReadonly();

  private _sessionId = storeField(this.store, 'callSessionId');
  readonly sessionId = this._sessionId.asReadonly();

  // An incoming call ringing, or an app-side reason to keep the buttons off.
  private _buttonsDisabled = signal<boolean>(false);
  // True while an incoming call rings, and for every call in the store: a 1:1 call being placed,
  // ringing or running, and a group meeting. (A plain comment: the member keeps its place in the
  // API report.)
  readonly buttonsDisabled = computed(
    () => this._buttonsDisabled() || this.store.inProgress() || incomingRingingHere()
  );

  private _showOutgoingCallScreen = storeField(this.store, 'showOutgoingCallScreen');
  readonly showOutgoingCallScreen = this._showOutgoingCallScreen.asReadonly();

  private _showOngoingCall = storeField(this.store, 'showOngoingCall');
  readonly showOngoingCall = this._showOngoingCall.asReadonly();

  private _loggedInUser = signal<CometChat.User | null>(null);
  readonly loggedInUser = this._loggedInUser.asReadonly();

  private _activeUser = signal<CometChat.User | null>(null);
  readonly activeUser = this._activeUser.asReadonly();

  private _activeGroup = signal<CometChat.Group | null>(null);
  readonly activeGroup = this._activeGroup.asReadonly();

  private _isGroupAudioCall = storeField(this.store, 'isGroupAudioCall');
  readonly isGroupAudioCall = this._isGroupAudioCall.asReadonly();

  private _isDirectCalling = storeField(this.store, 'isDirectCalling');
  readonly isDirectCalling = this._isDirectCalling.asReadonly();

  /** The ringing flow's caller side; null only for a service built by hand outside the app. */
  private ringingService: RingingCallService | null = injectRingingCallService();
  private readonly globalConfig: Partial<GlobalConfig> | null = this.injectGlobalConfig();

  /** What the placing button gives the call screens, read when a call is placed. */
  private screenOptions: CallScreenOptions = {};
  private placer = DEFAULT_PLACER;

  private readonly listenerId = 'callbuttons_' + Date.now();
  private subscriptions: Subscription[] = [];
  private initialized = false;

  /** Initializes the service. Should be called once when the component initializes. @see Requirement 6.1 */
  initialize(): void {
    if (this.initialized) return;
    this.initialized = true;

    CometChat.getLoggedinUser().then(
      (user: CometChat.User | null) => { this._loggedInUser.set(user); },
      (error: unknown) => { CometChatLogger.error('CallButtonsService', 'Error fetching logged-in user:', error); }
    );

    this.registerCallListener();
    this.subscribeToCallEvents();
  }

  private injectGlobalConfig(): Partial<GlobalConfig> | null {
    try {
      return inject(COMETCHAT_GLOBAL_CONFIG, { optional: true });
    } catch {
      return null;
    }
  }

  private get ringing(): RingingCallService {
    return (this.ringingService ??= new RingingCallService());
  }

  /**
   * Records which call buttons component is about to place a call and what its call screens need
   * (settings, error callback, sounds). The call store keeps them, so the call host can draw the
   * screens when the component is gone.
   *
   * @internal
   */
  setScreenOptions(options: CallScreenOptions, placer: string = DEFAULT_PLACER): void {
    this.screenOptions = options;
    this.placer = placer;
  }

  /** Marks the call in the store as placed by the current placer, with its screen options. */
  private claim(): void {
    this.store.patch({ owner: this.placer, screenOptions: this.screenOptions });
  }

  /** Sets the active user target. Clears active group. @see Requirement 6.3 */
  setActiveUser(user: CometChat.User | null): void {
    this._activeUser.set(user);
    if (user) this._activeGroup.set(null);
  }

  /** Sets the active group target. Clears active user. @see Requirement 6.3 */
  setActiveGroup(group: CometChat.Group | null): void {
    this._activeGroup.set(group);
    if (group) this._activeUser.set(null);
  }

  /** Initiates an audio call. @see Requirements 2.1, 3.1 */
  async initiateAudioCall(): Promise<void> {
    const user = this._activeUser();
    const group = this._activeGroup();

    if (user) {
      this._isDirectCalling.set(false);
      await this.initiateUserCall(CometChatUIKitConstants.MessageTypes.audio);
    }

    if (group) {
      this._isDirectCalling.set(true);
      this._isGroupAudioCall.set(true);
      this._sessionId.set(group.getGuid());
      await this.sendCustomMeetingMessage(CometChatUIKitConstants.MessageTypes.audio);
      this.claim();
      this._showOngoingCall.set(true);
      CometChatUIEvents.ccShowOngoingCall.next({ child: group });
    }
  }

  /** Initiates a video call. @see Requirements 2.2, 3.2 */
  async initiateVideoCall(): Promise<void> {
    const user = this._activeUser();
    const group = this._activeGroup();

    if (user) {
      this._isDirectCalling.set(false);
      await this.initiateUserCall(CometChatUIKitConstants.MessageTypes.video);
    }

    if (group) {
      this._isDirectCalling.set(true);
      this._isGroupAudioCall.set(false);
      this._sessionId.set(group.getGuid());
      await this.sendCustomMeetingMessage(CometChatUIKitConstants.MessageTypes.video);
      this.claim();
      this._showOngoingCall.set(true);
      CometChatUIEvents.ccShowOngoingCall.next({ child: group });
    }
  }

  /** Cancels the current outgoing user call. @see Requirement 5.2 */
  async cancelOutgoingCall(): Promise<void> {
    await this.cancelPlacedCall();
  }

  /**
   * Cancels the current outgoing user call like `cancelOutgoingCall`, and reports an error from the
   * Calls SDK to `onError`. The call host and the call logs cancel through this, with the error
   * callback of the component that placed the call.
   *
   * @internal
   */
  async cancelPlacedCall(onError?: ((error: CometChat.CometChatException) => void) | null): Promise<void> {
    const call = this._activeCall();
    if (!call) return;

    CometChatSoundManager.pause();

    // The Calls SDK ends it as cancelled; the screen closes at once and a late answer is ignored.
    await this.ringing.endRingingCall('cancelled', onError);
    this._buttonsDisabled.set(false);
    CometChatCallEvents.ccCallRejected.next(call);
  }

  /**
   * The call buttons that drew this call's screens are gone, and no call host draws them: end the
   * call they showed, so the other person isn't left ringing, or talking to nobody, while this user
   * sees nothing. A ringing call is cancelled, an answered one is left, and a group meeting (whose
   * screen left its session as it went) is cleared.
   *
   * @internal
   */
  async endCallWithoutScreens(): Promise<void> {
    const state = this.store.getState();
    if (state.flow !== 'ringing') {
      this.resetCallState();
      return;
    }
    if (state.showOutgoingCallScreen) {
      await this.cancelPlacedCall();
      return;
    }
    if (state.showOngoingCall || state.activeCall) {
      this.resetCallState();
      await leaveSession(state.session, state.callSessionId || state.activeCall?.getSessionId());
      if (state.activeCall) CometChatCallEvents.ccCallEnded.next(state.activeCall);
      return;
    }
    // Still placing: the store drops it here, and the call is cancelled when its request lands.
    this.resetCallState();
  }

  /** Resets all call state to defaults. @see Requirement 4.5 */
  resetCallState(): void {
    this._buttonsDisabled.set(false);
    this.store.reset();
  }

  /** Joins an ongoing group meeting from a call bubble message. */
  joinMeeting(sessionId: string, isAudioOnly?: boolean): void {
    if (!sessionId) return;
    this._sessionId.set(sessionId);
    // Meeting joins are always direct calling (no CometChat.endCall needed)
    this._isDirectCalling.set(true);
    this._isGroupAudioCall.set(isAudioOnly ?? false);
    this.claim();
    this._showOngoingCall.set(true);
    CometChatUIEvents.ccShowOngoingCall.next({
      child: null,
    });
  }

  // ==================== Private Methods ====================

  /**
   * Initiates a user-to-user call, which rings through the Calls SDK 5.1 ringing flow.
   *
   * @param type - The call type ('audio' or 'video')
   * @see Requirement 2.1 - Audio call
   * @see Requirement 2.2 - Video call
   */
  private async initiateUserCall(type: string): Promise<void> {
    const user = this._activeUser();
    if (!user) {
      return;
    }
    await this.placeUserCall(user, type);
  }

  /**
   * Rings `receiver` through the Calls SDK 5.1 ringing flow. The call lands in the call store,
   * which the ringing call service then watches, and `ccOutgoingCall` is published. A failure is
   * thrown to the caller of this method; a Calls SDK without the ringing methods fails with
   * `CALLS_SDK_UNAVAILABLE`.
   *
   * The call is placed as the current placer, with its screen options, unless `placedBy` names
   * another: the call logs place their calls through this as themselves.
   *
   * @internal
   */
  async placeUserCall(
    receiver: CometChat.User,
    type: string,
    placedBy?: { owner: string; screenOptions: CallScreenOptions }
  ): Promise<void> {
    const owner = placedBy?.owner ?? this.placer;
    const screenOptions = placedBy?.screenOptions ?? this.screenOptions;
    const result = await this.ringing.placeRingingCall({
      receiver,
      type: type === CometChatUIKitConstants.MessageTypes.audio ? 'audio' : 'video',
      owner,
      screenOptions,
      callSettings: screenOptions.callSettings ?? this.globalConfig?.callSettingsBuilder,
      context: currentRingingContext(),
    });
    if (result.status === 'failed') throw result.error;
    if (result.status === 'placed' && hasMessageId(result.call)) {
      CometChatCallEvents.ccOutgoingCall.next(result.call);
    }
  }

  /**
   * Sends a custom "meeting" message for group calls.
   * Creates a CustomMessage with meeting type, custom data containing
   * session ID and call type, metadata with incrementUnreadCount,
   * and emits ccMessageSent events.
   *
   * @param callType - The call type ('audio' or 'video')
   * @see Requirement 3.1 - Group audio call meeting message
   * @see Requirement 3.2 - Group video call meeting message
   * @see Requirement 3.3 - Meeting message structure
   */
  private async sendCustomMeetingMessage(callType: string): Promise<void> {
    const group = this._activeGroup();
    const loggedInUser = this._loggedInUser();
    if (!group) {
      return;
    }

    const sessionID = this._sessionId();
    const customData = {
      sessionID,
      sessionId: sessionID,
      callType,
    };

    const customType = CometChatUIKitConstants.calls.meeting;
    const conversationId = `group_${sessionID}`;

    const customMessage: CometChat.CustomMessage = new CometChat.CustomMessage(
      group.getGuid(),
      CometChatUIKitConstants.MessageReceiverType.group,
      customType,
      customData
    );

    customMessage.setMetadata({ incrementUnreadCount: true });
    customMessage.shouldUpdateConversation(true);
    if (loggedInUser) {
      customMessage.setSender(loggedInUser);
    }
    customMessage.setConversationId(conversationId);
    customMessage.setSentAt(CometChatUIKitUtility.getUnixTimestamp());
    customMessage.setMuid(CometChatUIKitUtility.ID());

    CometChatMessageEvents.ccMessageSent.next({
      message: customMessage,
      status: MessageStatus.inprogress,
    });

    try {
      const sentMessage = await CometChat.sendCustomMessage(customMessage);

      CometChatMessageEvents.ccMessageSent.next({
        message: sentMessage,
        status: MessageStatus.success,
      });
    } catch (error) {
      CometChatLogger.error('CallButtonsService', 'Error sending custom meeting message:', error);
    }
  }

  // ==================== Private: Call Listener ====================

  /**
   * Registers a CometChat CallListener to receive real-time call events.
   *
   * @see Requirement 6.1 - Register CallListener on init
   */
  private registerCallListener(): void {
    CometChat.addCallListener(
      this.listenerId,
      new CometChat.CallListener({
        /**
         * Handle incoming call received.
         * Disable buttons to prevent initiating calls during an incoming call.
         *
         * @see Requirement 4.2 - Disable buttons on incoming call
         */
        onIncomingCallReceived: (call: CometChat.Call) => {
          // The Chat SDK reports the caller's own 1:1 call to them as incoming too. On the ringing
          // flow no cancel follows to undo it, so the buttons would stay disabled after the call.
          if (this.isOwnCall(call)) return;
          // A ringing-flow call disables the buttons while it rings here (`incomingRingingHere`):
          // the Chat SDK reports no cancel or ring-out for it, so nothing here would re-enable them.
          if (canRingIncomingCalls() && isRingingFlowCall(call)) return;
          this._buttonsDisabled.set(true);
        },

        /**
         * Handle incoming call cancelled by the caller.
         * Re-enable buttons.
         *
         * @see Requirement 4.4 - Enable buttons on incoming call cancelled
         */
        onIncomingCallCancelled: (_call: CometChat.Call) => {
          this._buttonsDisabled.set(false);
        },

        /**
         * Handle outgoing call accepted by the recipient: the ongoing call screen shows. Only
         * heard with Connect legacy ringing on. The ringing flow also learns of the answer from its
         * prepared session, so this only moves this call, and only once: the callee's own tabs
         * hear their acceptance too, and another call's acceptance is not this one's.
         *
         * @see Requirement 5.3 - Transition to ongoing call on acceptance
         * @see Requirement 5.5 - Ignore if sender is self or session mismatch
         */
        onOutgoingCallAccepted: (call: CometChat.Call) => {
          if (call.getSender()?.getUid() === this._loggedInUser()?.getUid()) return;
          if (call.getSessionId() !== this._activeCall()?.getSessionId()) return;
          CometChatSoundManager.pause();
          this.store.outgoingCallAccepted(call.getSessionId());
        },

        /**
         * Handle outgoing call rejected by the recipient: the call is reset. Only heard with
         * Connect legacy ringing on, and then a busy reply to someone else's call reaches every
         * tab too, so it must be this call's.
         *
         * @see Requirement 5.4 - Reset state on outgoing call rejected
         */
        onOutgoingCallRejected: (call: CometChat.Call) => {
          if (!call || call.getSessionId() !== this._activeCall()?.getSessionId()) return;
          CometChatSoundManager.pause();
          this.resetCallState();
        },
      })
    );
  }

  // ==================== Private: Event Subscriptions ====================

  /**
   * Subscribes to CometChatCallEvents for call lifecycle events.
   *
   * @see Requirement 4.3 - Enable buttons on ccCallRejected
   * @see Requirement 4.1 - Disable buttons on ccOutgoingCall
   * @see Requirement 4.5 - Reset state on ccCallEnded
   */
  private subscribeToCallEvents(): void {
    this.subscriptions.push(
      CometChatCallEvents.ccCallRejected.subscribe((call: CometChat.Call) => {
        // A cancel's event lands after its request, by when the user may have placed another call.
        // That call is not the one the event is about, so it is left alone.
        if (this.store.flow() === 'ringing' && this.store.inProgress()) {
          const active = this.store.activeCall();
          if (!active || active.getSessionId() !== call?.getSessionId?.()) return;
        }
        this.resetCallState();
      })
    );

    this.subscriptions.push(
      CometChatCallEvents.ccOutgoingCall.subscribe((_call: CometChat.Call) => {
        // A ringing-flow call disables the buttons through the call store, which also re-enables
        // them when it ends; nothing publishes an event for every way a ring can end.
        if (this.store.flow() === 'ringing') return;
        this._buttonsDisabled.set(true);
      })
    );

    this.subscriptions.push(
      CometChatCallEvents.ccCallEnded.subscribe((_call: CometChat.Call) => {
        // Use resetCallState() to ensure all state is properly cleared,
        // including _isDirectCalling which is needed for workflow switching
        this.resetCallState();
      })
    );

    // Safety reset: when the active chat changes (user navigates to a different
    // conversation), clear any stale disabled state left over from a previous
    // call that may not have fired ccCallEnded properly.
    this.subscriptions.push(
      CometChatUIEvents.ccActiveChatChanged.subscribe(() => {
        if (this._buttonsDisabled() && !this._showOngoingCall() && !this._showOutgoingCallScreen()) {
          this.resetCallState();
        }
      })
    );
  }

  /** Whether the Chat SDK's `call` was placed by the logged-in user. */
  private isOwnCall(call: CometChat.Call): boolean {
    const myUid = this._loggedInUser()?.getUid() ?? CometChatUIKit.getLoggedInUser()?.getUid();
    return !!myUid && call.getSender?.()?.getUid?.() === myUid;
  }

  // ==================== Lifecycle ====================

  /**
   * Removes the call listener and unsubscribes from all event subscriptions.
   *
   * @see Requirement 6.2 - Cleanup on destroy
   */
  ngOnDestroy(): void {
    CometChat.removeCallListener(this.listenerId);

    for (const sub of this.subscriptions) {
      sub.unsubscribe();
    }
    this.subscriptions = [];
  }
}
