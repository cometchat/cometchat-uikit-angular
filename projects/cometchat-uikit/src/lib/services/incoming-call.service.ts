import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatSoundManager } from '../resources/CometChatSoundManager/CometChatSoundManager';
import { CometChatCallEvents } from '../events/CometChatCallEvents';
import { CometChatUIEvents } from '../events/CometChatUIEvents';
import { CometChatLogger } from '../utils/CometChatLogger';
import { injectCallStore, type CallScreenOptions } from './call-store.service';
import { RingingCalleeService, injectRingingCalleeService } from './ringing-callee.service';
import { asException, canRingIncomingCalls, isRingingFlowCall, kitError } from './ringing-call.service';
import { announceRingingCallEnded } from './ringing-call-end';
import { onRingingLogout } from './ringing-lifecycle';
import { COMETCHAT_GLOBAL_CONFIG, type GlobalConfig } from './global-config.service';

/**
 * IncomingCallService
 *
 * Injectable service managing incoming call state, sound playback,
 * CometChat call listener registration, and active call tracking.
 *
 * ## Overview
 *
 * This service provides a single source of truth for incoming call state.
 * It registers a CometChat CallListener to receive real-time call events,
 * manages sound playback for incoming calls, and tracks active calls to
 * auto-reject with "busy" when the user is already on a call.
 *
 * ## Architecture
 *
 * - **Signals**: Provide synchronous, fine-grained reactivity for call state
 * - **CallListener**: Receives real-time call events from CometChat SDK
 * - **CometChatCallEvents**: RxJS subjects for call lifecycle events
 * - **CometChatSoundManager**: Static class for sound playback
 *
 * ## Usage
 *
 * ```typescript
 * export class MyComponent {
 *   private incomingCallService = inject(IncomingCallService);
 *
 *   currentCall = this.incomingCallService.incomingCall;
 *
 *   async accept() {
 *     const call = this.currentCall();
 *     if (call) {
 *       await this.incomingCallService.acceptCall(call.getSessionId());
 *     }
 *   }
 * }
 * ```
 *
 * @Injectable providedIn: 'root'

 */
@Injectable({ providedIn: 'root' })
export class IncomingCallService implements OnDestroy {
  // ==================== State Signals ====================

  /**
   * The current incoming call.
   * Set when an incoming call is received via CallListener or programmatically.
   * Cleared when the call is accepted, declined, cancelled, or ended.
   */
  private _incomingCall = signal<CometChat.Call | null>(null);
  readonly incomingCall = this._incomingCall.asReadonly();

  /**
   * The currently active call (ongoing or outgoing).
   * Used to determine if the user is already on a call.
   * When set, new incoming calls are auto-rejected with "busy" status.
   */
  private _activeCall = signal<CometChat.Call | null>(null);
  readonly activeCall = this._activeCall.asReadonly();

  // ==================== Configuration Signals ====================

  /**
   * When true, incoming call ringtone is not played.
   */
  private _disableSoundForCalls = signal<boolean>(false);
  readonly disableSoundForCalls = this._disableSoundForCalls.asReadonly();

  /**
   * Custom sound URL for the incoming call ringtone.
   * When empty, the default ringtone is used.
   */
  private _customSoundForCalls = signal<string>('');
  readonly customSoundForCalls = this._customSoundForCalls.asReadonly();

  // ==================== Private State ====================

  private readonly store = injectCallStore();
  private calleeService: RingingCalleeService | null = injectRingingCalleeService();
  private readonly globalConfig: Partial<GlobalConfig> | null = this.injectGlobalConfig();
  /** What the incoming call card gives the answered call's screens (error callback). */
  private ringingScreenOptions: CallScreenOptions = {};
  /** The session whose answer or decline is working, so a second click does nothing more. */
  private ringingAction: string | null = null;
  /**
   * The session of the ringing-flow call answered here, which `_activeCall` mirrors. The call store
   * is what knows whether it still runs, so busy is read from there, never from `_activeCall`.
   */
  private ringingActiveSession: string | null = null;
  private readonly listenerId = 'incoming_call_listener_' + Date.now();
  private subscriptions: Subscription[] = [];

  // ==================== Constructor ====================

  constructor() {
    this.registerCallListener();
    this.subscribeToCallEvents();
    this.unregisterLogout = onRingingLogout(() => this.stopRingingCallsForLogout());
    this.unsubscribeStore = this.store.subscribe(() => this.releaseEndedRingingCall());
  }

  private unregisterLogout: (() => void) | null = null;
  private unsubscribeStore: (() => void) | null = null;

  /**
   * Logout while a call rings: the ring stops here and the session prepared for it is left, but
   * nothing declines it: it would be wrong to tell the caller that someone declined who only signed
   * out. Leaving a 1:1 call's prepared session still closes its room, so the call ends for the
   * caller and the user's other devices too (this kit's caller ends it as `unanswered`). Only a
   * ringing-flow call is touched.
   *
   * What the service holds of an answered ringing call goes too: the call store is reset by the
   * logout, but nothing publishes `ccCallEnded` for it, and a call still held here would answer
   * the next user's calls busy.
   */
  private async stopRingingCallsForLogout(): Promise<void> {
    const call = this._incomingCall();
    this.clearRingingActiveCall();
    if (!call || !this.isRingingCall(call)) return;
    this.stopIncomingSound();
    this._incomingCall.set(null);
    await this.callee.dismiss(call);
  }

  private injectGlobalConfig(): Partial<GlobalConfig> | null {
    try {
      return inject(COMETCHAT_GLOBAL_CONFIG, { optional: true });
    } catch {
      return null;
    }
  }

  private get callee(): RingingCalleeService {
    return (this.calleeService ??= new RingingCalleeService());
  }

  /**
   * @internal Whether incoming calls can ring on the Calls SDK 5.1 ringing flow: the Calls SDK has
   * the callee's ringing methods.
   */
  isRingingFlow(): boolean {
    return canRingIncomingCalls();
  }

  /**
   * Whether `call` is handled by the ringing flow: the Calls SDK can ring it and the call was placed
   * on that flow. A call an older app placed through the Chat SDK's flow is not: it is accepted and
   * rejected through the Chat SDK.
   *
   * @internal
   */
  isRingingCall(call: CometChat.Call | null | undefined): boolean {
    return this.isRingingFlow() && isRingingFlowCall(call);
  }

  /** Whether the call that rings for `sessionId` is one the Chat SDK flow places (not the ringing flow). */
  private isLegacyRing(sessionId: string): boolean {
    const call = this._incomingCall();
    return !!call && call.getSessionId() === sessionId && !isRingingFlowCall(call);
  }

  /**
   * What the incoming call card gives the screens of the call it answers (the error callback).
   * Used only by the ringing flow.
   *
   * @internal
   */
  setRingingScreenOptions(options: CallScreenOptions): void {
    this.ringingScreenOptions = options;
  }

  // ==================== Public Setters ====================

  /**
   * Sets the current incoming call.
   * @param call - The incoming call object, or null to clear
   */
  setIncomingCall(call: CometChat.Call | null): void {
    this._incomingCall.set(call);
  }

  /**
   * Sets the active call (ongoing or outgoing).
   * @param call - The active call object, or null to clear
   */
  setActiveCall(call: CometChat.Call | null): void {
    this._activeCall.set(call);
  }

  /**
   * Enables or disables the incoming call ringtone.
   * @param disable - True to disable sound, false to enable
   */
  setDisableSoundForCalls(disable: boolean): void {
    this._disableSoundForCalls.set(disable);
  }

  /**
   * Sets a custom sound URL for the incoming call ringtone.
   * @param url - The custom sound URL, or empty string for default
   */
  setCustomSoundForCalls(url: string): void {
    this._customSoundForCalls.set(url);
  }

  // ==================== Sound Management ====================

  /**
   * Plays the incoming call ringtone (looping).
   * Respects the disableSoundForCalls and customSoundForCalls configuration.
   *
   * @see Requirement 2.1 - Play ringtone when call is set and sound is enabled
   * @see Requirement 2.2 - Use custom sound URL when configured
   * @see Requirement 2.3 - Skip playback when sound is disabled
   */
  playIncomingSound(): void {
    if (this._disableSoundForCalls()) {
      return;
    }
    const customUrl = this._customSoundForCalls();
    CometChatSoundManager.play('incomingCall', customUrl || null);
  }

  /**
   * Stops the currently playing incoming call ringtone.
   *
   * @see Requirement 2.4 - Pause ringtone on accept, decline, cancel, or destroy
   */
  stopIncomingSound(): void {
    CometChatSoundManager.pause();
  }

  // ==================== Call Actions ====================

  /**
   * Accepts an incoming call.
   *
   * Calls CometChat.acceptCall() with the session ID, emits ccCallAccepted
   * via CometChatCallEvents, emits ccShowOngoingCall via CometChatUIEvents,
   * sets the active call, and clears the incoming call.
   *
   * @param sessionId - The call session ID
   * @returns The accepted call object
   * @throws CometChat.CometChatException on SDK error
   *
   * @see Requirement 3.3 - Default accept behavior
   * @see Requirement 5.2 - Set active call after accept
   */
  async acceptCall(sessionId: string): Promise<CometChat.Call> {
    if (this.isRingingFlow() && !this.isLegacyRing(sessionId)) return this.acceptRingingCall(sessionId);
    try {
      const call = await CometChat.acceptCall(sessionId);

      CometChatCallEvents.ccCallAccepted.next(call);

      CometChatUIEvents.ccShowOngoingCall.next({
        child: call,
      });

      this._activeCall.set(call);
      this._incomingCall.set(null);

      return call;
    } catch (error) {
      CometChatLogger.error('IncomingCallService', 'Error accepting call:', error);
      throw error;
    }
  }

  /**
   * Declines an incoming call.
   *
   * Calls CometChat.rejectCall() with the session ID and "rejected" status,
   * emits ccCallRejected via CometChatCallEvents, and clears the incoming call.
   *
   * @param sessionId - The call session ID
   * @throws CometChat.CometChatException on SDK error
   *
   * @see Requirement 4.3 - Default decline behavior
   */
  async declineCall(sessionId: string): Promise<void> {
    if (this.isRingingFlow() && !this.isLegacyRing(sessionId)) return this.declineRingingCall(sessionId);
    try {
      const call = await CometChat.rejectCall(sessionId, CometChat.CALL_STATUS.REJECTED);

      CometChatCallEvents.ccCallRejected.next(call);

      this._incomingCall.set(null);
    } catch (error) {
      CometChatLogger.error('IncomingCallService', 'Error declining call:', error);
      throw error;
    }
  }

  // ==================== Private: Call Listener ====================

  /**
   * Registers a CometChat CallListener to receive real-time call events.
   *
   * @see Requirement 5.1 - Register CallListener on init
   */
  private registerCallListener(): void {
    CometChat.addCallListener(
      this.listenerId,
      new CometChat.CallListener({
        /**
         * Handle incoming call received.
         * If no active call, set as incoming and play sound.
         * If active call exists, auto-reject with "busy".
         *
         * @see Requirement 5.2 - Set incoming call when no active call
         * @see Requirement 5.3 - Auto-reject with busy when active call exists
         */
        onIncomingCallReceived: (call: CometChat.Call) => {
          this.handleIncomingCall(call);
        },

        /**
         * Handle incoming call cancelled by the caller.
         * Clear state and pause sound.
         *
         * @see Requirement 5.4 - Clear state on cancel
         */
        onIncomingCallCancelled: (call: CometChat.Call) => {
          this.handleIncomingCallCancelled(call);
        },

        /**
         * Handle outgoing call accepted by the recipient.
         * Pause the ringtone.
         */
        onOutgoingCallAccepted: (_call: CometChat.Call) => {
          this.stopIncomingSound();
        },

        /**
         * Handle outgoing call rejected by the recipient.
         * Pause the ringtone.
         */
        onOutgoingCallRejected: (_call: CometChat.Call) => {
          this.stopIncomingSound();
        },
      })
    );
  }

  /**
   * Subscribes to CometChatCallEvents for call lifecycle events.
   *
   * @see Requirement 5.5 - Clear state on ccCallEnded
   * @see Requirement 5.6 - Track outgoing call as active
   */
  private subscribeToCallEvents(): void {
    // When a call ends, clear both active and incoming call state
    this.subscriptions.push(
      CometChatCallEvents.ccCallEnded.subscribe((_call: CometChat.Call) => {
        this._activeCall.set(null);
        this.ringingActiveSession = null;
        this._incomingCall.set(null);
        this.stopIncomingSound();
      })
    );

    // Track outgoing calls as active to prevent incoming calls during outgoing
    this.subscriptions.push(
      CometChatCallEvents.ccOutgoingCall.subscribe((call: CometChat.Call) => {
        // A ringing-flow call is tracked by the call store, which knows when it ends; no event
        // follows every way a ring can end, so marking it active here could stick.
        if (this.store.flow() === 'ringing') return;
        this._activeCall.set(call);
      })
    );

    // Handle call rejection events — clear both active and incoming state
    this.subscriptions.push(
      CometChatCallEvents.ccCallRejected.subscribe((_call: CometChat.Call) => {
        this._activeCall.set(null);
        this.ringingActiveSession = null;
        this._incomingCall.set(null);
        this.stopIncomingSound();
      })
    );
  }

  // ==================== Private: Event Handlers ====================

  /**
   * Handles an incoming call received via CallListener.
   *
   * If no active call exists, sets the incoming call and plays the ringtone.
   * If an active call exists, auto-rejects the new call with "busy" status.
   *
   * @param call - The incoming call object
   */
  private handleIncomingCall(call: CometChat.Call): void {
    if (this.isRingingCall(call)) {
      this.handleIncomingRingingCall(call);
      return;
    }
    // A call that is not the ringing flow's (an older app placed it through the Chat SDK) still
    // finds this tab busy while a call in the call store rings or runs.
    if (this._activeCall() || this._incomingCall() || (this.isRingingFlow() && this.store.inProgress())) {
      // Already on a call or have a pending incoming call — auto-reject with busy
      CometChat.rejectCall(call.getSessionId(), CometChat.CALL_STATUS.BUSY).catch(
        (error: unknown) => {
          CometChatLogger.error(
            'IncomingCallService',
            'Error auto-rejecting call with busy:',
            error
          );
        }
      );
      return;
    }

    this._incomingCall.set(call);
    this.playIncomingSound();
  }

  /**
   * Handles an incoming call cancelled by the caller.
   * Clears the incoming call state and pauses the ringtone.
   *
   * @param call - The cancelled call object
   */
  private handleIncomingCallCancelled(call: CometChat.Call): void {
    const currentIncoming = this._incomingCall();
    if (currentIncoming && currentIncoming.getSessionId() === call.getSessionId()) {
      // Heard only with Connect legacy ringing on; the ring watch would also notice.
      if (this.isRingingCall(currentIncoming)) void this.callee.release(currentIncoming);
      this._incomingCall.set(null);
      this.stopIncomingSound();
    }
  }

  // ==================== Ringing flow (callee) ====================

  /**
   * An incoming call under the Calls SDK 5.1 ringing flow: the user's own call and one too old to
   * still be ringing are ignored, a 1:1 call that arrives while this tab is busy is answered
   * `busy` without being shown, and any other rings: the card shows, the ring tone plays, and
   * the session is prepared while the call rings.
   */
  private handleIncomingRingingCall(call: CometChat.Call): void {
    // A new 1:1 call from the caller whose call rings here replaces that ring, before the busy check.
    this.callee.endRingReplacedBy(call);
    // A ring or a call placed through today's flow is held here; a ringing-flow call is the call
    // store's, which `decide` reads. `_activeCall` mirrors the answered ringing call and can outlive
    // it (a logout resets the store without any call event), so it only counts for the other flow.
    const active = this._activeCall();
    const legacyActive = !!active && active.getSessionId() !== this.ringingActiveSession;
    const decision = this.callee.decide(call, !!this._incomingCall() || legacyActive);
    if (decision === 'ignore') return;
    if (decision === 'busy') {
      void this.callee.replyBusy(call);
      return;
    }

    this._incomingCall.set(call);
    this.playIncomingSound();
    this.callee.watch(call, {
      callSettings: this.globalConfig?.callSettingsBuilder,
      onClosed: closed => {
        // The caller gave up, the ring timed out or the prepared session closed.
        if (this._incomingCall()?.getSessionId() !== closed.getSessionId()) return;
        this._incomingCall.set(null);
        this.stopIncomingSound();
      },
    });
  }

  /**
   * Answer the ringing call: the call store takes it over, so the call host (or the incoming call
   * card, without one) draws the ongoing screen, which joins the session prepared while it rang.
   */
  private async acceptRingingCall(sessionId: string): Promise<CometChat.Call> {
    const call = this._incomingCall();
    if (!call || call.getSessionId() !== sessionId) {
      throw kitError('CALL_NOT_RINGING', 'That call is no longer ringing.');
    }
    // A second click while the first is working answers nothing twice.
    if (this.ringingAction === sessionId) return call;
    this.ringingAction = sessionId;
    let answered: boolean;
    try {
      answered = await this.answerRingingCall(call);
    } finally {
      this.ringingAction = null;
    }
    // The status read found the call over: its card closes, and nothing joins.
    if (!answered) throw kitError('CALL_NOT_RINGING', 'That call is no longer ringing.');
    return call;
  }

  private async answerRingingCall(call: CometChat.Call): Promise<boolean> {
    this.stopIncomingSound();
    const answered = await this.callee.answer(call, {
      callSettings: this.globalConfig?.callSettingsBuilder,
      onError: this.ringingScreenOptions.onError ?? null,
    });
    if (!answered) return false;
    CometChatCallEvents.ccCallAccepted.next(call);
    CometChatUIEvents.ccShowOngoingCall.next({ child: call });
    this._activeCall.set(call);
    this.ringingActiveSession = call.getSessionId();
    this._incomingCall.set(null);
    return true;
  }

  /** The call store dropped the answered ringing call (it ended, or a logout reset it): let go of it here too. */
  private releaseEndedRingingCall(): void {
    const session = this.ringingActiveSession;
    if (!session) return;
    const state = this.store.getState();
    if (state.flow === 'ringing' && state.direction === 'incoming' && state.callSessionId === session) return;
    const call = this._activeCall();
    this.clearRingingActiveCall();
    // Whoever hung up, and however it was joined: the call's messages are written now.
    if (call?.getSessionId() === session) announceRingingCallEnded(call);
  }

  private clearRingingActiveCall(): void {
    const session = this.ringingActiveSession;
    if (!session) return;
    this.ringingActiveSession = null;
    if (this._activeCall()?.getSessionId() === session) this._activeCall.set(null);
  }

  /**
   * Decline the ringing call: a 1:1 call ends as `rejected`, which also tears down the prepared
   * session; a group ring from another app is declined locally.
   */
  private async declineRingingCall(sessionId: string): Promise<void> {
    const call = this._incomingCall();
    if (!call || call.getSessionId() !== sessionId) return;
    // A second click, or a decline while the answer is working, does nothing more.
    if (this.ringingAction === sessionId) return;
    this.ringingAction = sessionId;
    let result: { error?: unknown } | undefined;
    try {
      result = await this.callee.decline(call);
    } finally {
      this.ringingAction = null;
    }
    CometChatCallEvents.ccCallRejected.next(call);
    this._incomingCall.set(null);
    if (result?.error) throw asException(result.error);
  }

  /**
   * An app's own `onAccept` ran instead of the default: the kit stops watching the ring and keeps
   * the prepared session for the app to join.
   *
   * @internal
   */
  async handOverRingingCall(call: CometChat.Call): Promise<void> {
    if (this.isRingingCall(call)) await this.callee.handOver(call);
  }

  /**
   * An app's own `onDecline` ran instead of the default: the kit still leaves the session it
   * prepared.
   *
   * @internal
   */
  async releaseRingingCall(call: CometChat.Call): Promise<void> {
    if (this.isRingingCall(call)) await this.callee.release(call);
  }

  // ==================== Lifecycle ====================

  /**
   * Removes the call listener and unsubscribes from all event subscriptions.
   *
   * @see Requirement 5.7 - Cleanup on destroy
   */
  ngOnDestroy(): void {
    CometChat.removeCallListener(this.listenerId);
    this.unregisterLogout?.();
    this.unregisterLogout = null;
    this.unsubscribeStore?.();
    this.unsubscribeStore = null;
    this.calleeService?.stopWatching();

    for (const sub of this.subscriptions) {
      sub.unsubscribe();
    }
    this.subscriptions = [];
  }
}
