import { Injectable, Injector, inject, signal } from '@angular/core';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CallWorkflow } from '../Enums/Enums';
import { CometChatCallEvents } from '../events/CometChatCallEvents';
import { CometChatUIKit } from '../cometchat-uikit';
import { CometChatLogger } from '../utils/CometChatLogger';
import { CometChatUIKitCalls } from '../CometChatCalls';
import { isAlreadyPrepared, makeWayForJoin } from './ringing-prepared-session';
import { CallStoreService } from './call-store.service';
import { COMETCHAT_GLOBAL_CONFIG } from './global-config.service';
import { callSessionSettings } from './ringing-call.service';
import { isGroupCall } from './ringing-callee.service';

/**
 * OngoingCallService manages ongoing call session state and configuration.
 * Handles session ID, call workflow type, call activity status, and call settings.
 * @Injectable providedIn: 'root'
 */
@Injectable({ providedIn: 'root' })
export class OngoingCallService {
  private _sessionID = signal<string>('');
  readonly sessionID = this._sessionID.asReadonly();

  private _callWorkflow = signal<CallWorkflow>(CallWorkflow.defaultCalling);
  readonly callWorkflow = this._callWorkflow.asReadonly();

  private _isCallActive = signal<boolean>(false);
  readonly isCallActive = this._isCallActive.asReadonly();

  private _callSettingsBuilder = signal<Record<string, any> | null>(null);
  readonly callSettingsBuilder = this._callSettingsBuilder.asReadonly();

  private _isAudioOnly = signal<boolean>(false);
  readonly isAudioOnly = this._isAudioOnly.asReadonly();
  /** Whether the call's type is known; until it is, the app's own `sessionType` is kept. */
  private callTypeKnown = false;

  /** Null outside an injection context (a unit test that builds the service by hand). */
  private readonly injector: Injector | null = (() => {
    try {
      return inject(Injector);
    } catch {
      return null;
    }
  })();

  /** Sets the current call session ID. @see Requirement 1.6 */
  setSessionID(sessionID: string): void { this._sessionID.set(sessionID); }

  /** Sets the call workflow type. @see Requirement 1.6 */
  setCallWorkflow(workflow: CallWorkflow): void { this._callWorkflow.set(workflow); }

  /** Sets a custom session settings object. @see Requirement 1.6 */
  setCallSettingsBuilder(builder: Record<string, any> | null): void { this._callSettingsBuilder.set(builder); }

  /**
   * Sets whether the current call is audio-only, which sets the session type over the app's.
   * `null` when the call's type is not known, so the app's own `sessionType` is kept.
   */
  setIsAudioOnly(isAudioOnly: boolean | null): void {
    this._isAudioOnly.set(isAudioOnly === true);
    this.callTypeKnown = isAudioOnly !== null;
  }

  /**
   * Builds and returns a v5 SessionSettings plain object: the custom settings, else the global
   * config's, laid over the defaults, with the call's type. @see Requirements 3.1, 3.2
   */
  getCallSettings(sessionID: string, _onError?: Function): any {
    const appSettings =
      this._callSettingsBuilder() ??
      this.injector?.get(COMETCHAT_GLOBAL_CONFIG, null)?.callSettingsBuilder;
    const type = this.callTypeKnown ? (this._isAudioOnly() ? 'audio' : 'video') : null;
    return callSessionSettings(type, appSettings, this.ringingPeerCall(sessionID));
  }

  /**
   * A ringing-flow call the call store holds joins here directly when its session could not be
   * prepared, with the `isPeerCall` its prepare would have used. Undefined for any other call.
   */
  private ringingPeerCall(sessionID: string): boolean | undefined {
    const state = this.injector?.get(CallStoreService, null)?.getState();
    const call = state?.flow === 'ringing' ? state.activeCall : null;
    return call && call.getSessionId?.() === sessionID ? !isGroupCall(call) : undefined;
  }

  private _eventUnsubscribers: Array<() => void> = [];
  private _chatCallListenerId = '';
  /** Stops the connection-closed backstop, which is armed once the join went through. */
  private _stopConnectionBackstop: (() => void) | null = null;
  /** Whether the backstop already ended this call, so `onSessionLeft` does not end it a second time. */
  private _endedByBackstop = false;

  /** Registers v5 granular event listeners for the current call session. */
  private registerSessionEventListeners(sessionID: string, onError?: Function): void {
    const unsubSessionLeft = CometChatUIKitCalls.addEventListener('onSessionLeft', () => {
      // The connection closing also ends the call: it is told once.
      if (this._endedByBackstop) return;
      if (this._callWorkflow() === CallWorkflow.defaultCalling) {
        CometChat.clearActiveCall();
        CometChatCallEvents.ccCallEnded.next(null as any);
      }
      this._isCallActive.set(false);
      this.removeChatCallListener();
    });

    const unsubLeaveBtn = CometChatUIKitCalls.addEventListener('onLeaveSessionButtonClicked', () => {
      if (this._callWorkflow() === CallWorkflow.defaultCalling) {
        CometChat.endCall(sessionID)
          .then((call: CometChat.Call) => {
            CometChatUIKitCalls.leaveSession();
            CometChatCallEvents.ccCallEnded.next(call);
            this._isCallActive.set(false);
            this.removeChatCallListener();
          })
          .catch((err: CometChat.CometChatException) => {
            const exception = this.toCometchatException(err, 'onLeaveSessionButtonClicked');
            CometChatLogger.error('OngoingCallService', 'onLeaveSessionButtonClicked:', err);
            if (onError) onError(exception);
          });
      } else {
        CometChatCallEvents.ccCallEnded.next(null as any);
        CometChatUIKitCalls.leaveSession();
        this._isCallActive.set(false);
        this.removeChatCallListener();
      }
    });

    // When the other participant leaves a 1:1 default call, end the session for this user too.
    // For group/direct calls, participants can leave independently without ending the session.
    const unsubParticipantLeft = CometChatUIKitCalls.addEventListener('onParticipantLeft', (_participant: any) => {
      if (this._isCallActive() && this._callWorkflow() === CallWorkflow.defaultCalling) {
        CometChatUIKitCalls.leaveSession();
        CometChat.clearActiveCall();
        CometChatCallEvents.ccCallEnded.next(null as any);
        this._isCallActive.set(false);
        this.removeChatCallListener();
        this.removeSessionEventListeners();
      }
    });

    // Session timed out due to inactivity
    const unsubSessionTimedOut = CometChatUIKitCalls.addEventListener('onSessionTimedOut', () => {
      if (this._isCallActive()) {
        if (this._callWorkflow() === CallWorkflow.defaultCalling) {
          CometChat.clearActiveCall();
        }
        CometChatCallEvents.ccCallEnded.next(null as any);
        this._isCallActive.set(false);
        this.removeChatCallListener();
      }
    });

    if (typeof unsubSessionLeft === 'function') this._eventUnsubscribers.push(unsubSessionLeft);
    if (typeof unsubLeaveBtn === 'function') this._eventUnsubscribers.push(unsubLeaveBtn);
    if (typeof unsubParticipantLeft === 'function') this._eventUnsubscribers.push(unsubParticipantLeft);
    if (typeof unsubSessionTimedOut === 'function') this._eventUnsubscribers.push(unsubSessionTimedOut);

    // Also register a Chat SDK CallListener to detect when the remote
    // user ends the call. Handles 1:1 calls ended via CometChat.endCall().
    this._chatCallListenerId = 'ongoing_call_' + Date.now();
    CometChat.addCallListener(
      this._chatCallListenerId,
      new CometChat.CallListener({
        onIncomingCallCancelled: (call: CometChat.Call) => {
          if (this._isCallActive() && call.getSessionId() === sessionID) {
            CometChatUIKitCalls.leaveSession();
            CometChat.clearActiveCall();
            CometChatCallEvents.ccCallEnded.next(null as any);
            this._isCallActive.set(false);
            this.removeChatCallListener();
            this.removeSessionEventListeners();
          }
        },
        onCallEndedMessageReceived: (call: CometChat.Call) => {
          if (this._isCallActive() && call.getSessionId() === sessionID) {
            CometChatUIKitCalls.leaveSession();
            CometChat.clearActiveCall();
            CometChatCallEvents.ccCallEnded.next(call);
            this._isCallActive.set(false);
            this.removeChatCallListener();
            this.removeSessionEventListeners();
          }
        },
      })
    );
  }

  private removeSessionEventListeners(): void {
    for (const unsub of this._eventUnsubscribers) {
      try { unsub(); } catch { /* ignore */ }
    }
    this._eventUnsubscribers = [];
  }

  private removeChatCallListener(): void {
    if (this._chatCallListenerId) {
      CometChat.removeCallListener(this._chatCallListenerId);
      this._chatCallListenerId = '';
    }
  }

  /** Starts an ongoing call session. @see Requirements 1.2, 11.1, 11.2 */
  async startCall(callScreenFrame: HTMLElement, onError?: Function): Promise<void> {
    try {
      await CometChatUIKit.callingReady;
      this._endedByBackstop = false;
      const sessionID = this._sessionID();
      this.registerSessionEventListeners(sessionID, onError);
      const sessionSettings = this.getCallSettings(sessionID, onError);
      const loggedInUser = CometChatUIKit.getLoggedInUser();
      const tokenResponse = await CometChatUIKitCalls.generateToken(sessionID, loggedInUser?.getAuthToken());
      const joined = await CometChatUIKitCalls.joinSession(tokenResponse.token, sessionSettings, callScreenFrame);
      await this.finishRingingJoin(joined, sessionID, tokenResponse.token, sessionSettings, callScreenFrame);
      this._isCallActive.set(true);
    } catch (error) {
      this.removeSessionEventListeners();
      const exception = this.toCometchatException(error, 'startCall');
      CometChatLogger.error('OngoingCallService', 'startCall:', error);
      if (onError) onError(exception);
      throw exception;
    }
  }

  /**
   * The end of a direct join: a session the ringing flow prepared while a call rang may be in the
   * way, so join it if it is this call's (an app's own accept), or end that ring and join this
   * call. A join that failed fails the call. Only once the join went through is the
   * connection-closed backstop armed: the Calls SDK has one event bus, so a connection closing
   * before then may be the prepared session that was just left to make way, and not this call.
   */
  private async finishRingingJoin(
    joined: unknown,
    sessionID: string,
    token: string,
    sessionSettings: unknown,
    callScreenFrame: HTMLElement
  ): Promise<void> {
    let result = joined;
    if (isAlreadyPrepared(result) && this.injector) {
      const prepared = await makeWayForJoin(sessionID, this.injector);
      result = prepared
        ? await prepared.join(callScreenFrame)
        : await CometChatUIKitCalls.joinSession(token, sessionSettings, callScreenFrame);
    }
    const error = (result as { error?: unknown } | null | undefined)?.error;
    if (error) throw error;
    this.armConnectionBackstop();
  }

  /**
   * The backend can close the room (a hang-up for both) without this side hearing `onSessionLeft`:
   * the connection closing ends the call too, once. So does a connection the Calls SDK gave up on:
   * a 1:1 session the ringing flow prepared (an app's own accept joins one) then tries to end the
   * room over that dead connection, which fails, and never reports leaving.
   */
  private armConnectionBackstop(): void {
    this._stopConnectionBackstop?.();
    const endOnce = (leave: boolean): void => {
      if (!this._isCallActive() || this._endedByBackstop) return;
      this._endedByBackstop = true;
      this._isCallActive.set(false);
      this._stopConnectionBackstop?.();
      if (leave) CometChatUIKitCalls.leaveSession();
      if (this._callWorkflow() === CallWorkflow.defaultCalling) CometChat.clearActiveCall();
      CometChatCallEvents.ccCallEnded.next(null as any);
      this.removeChatCallListener();
    };
    const unsubscribers = [
      CometChatUIKitCalls.addEventListener('onConnectionClosed', () => endOnce(false)),
      CometChatUIKitCalls.addEventListener('onConnectionFailed', (failure: unknown) => {
        if ((failure as { recoverable?: unknown } | null | undefined)?.recoverable === false) endOnce(true);
      }),
    ].filter((unsubscribe): unsubscribe is () => void => typeof unsubscribe === 'function');
    this._stopConnectionBackstop = unsubscribers.length
      ? () => unsubscribers.forEach(unsubscribe => unsubscribe())
      : null;
  }

  /** Ends the current call session (local cleanup only). @see Requirement 1.3 */
  endSession(): void {
    this._stopConnectionBackstop?.();
    this._stopConnectionBackstop = null;
    CometChatUIKitCalls.leaveSession();
    this.removeSessionEventListeners();
    this.removeChatCallListener();
    this._isCallActive.set(false);
    this._sessionID.set('');
  }

  /** Ends the current call and cleans up the session. @see Requirements 1.4, 1.5, 11.3 */
  async endCall(onError?: Function): Promise<void> {
    const workflow = this._callWorkflow();
    const sessionID = this._sessionID();

    if (workflow === CallWorkflow.defaultCalling) {
      try {
        const endedCall = await CometChat.endCall(sessionID);
        this.endSession();
        CometChatCallEvents.ccCallEnded.next(endedCall as CometChat.Call);
      } catch (error) {
        const exception = this.toCometchatException(error, 'endCall');
        CometChatLogger.error('OngoingCallService', 'endCall:', error);
        if (onError) onError(exception);
        throw exception;
      }
    } else {
      CometChatCallEvents.ccCallEnded.next({} as CometChat.Call);
      this.endSession();
    }
  }

  private toCometchatException(error: unknown, context: string): CometChat.CometChatException {
    if (error instanceof CometChat.CometChatException) return error;
    if (error instanceof Error) {
      return new CometChat.CometChatException({ code: 'ONGOING_CALL_ERROR', message: `${context}: ${error.message}`, details: error.stack || '' });
    }
    let errorMessage: string;
    try { errorMessage = String(error); } catch { errorMessage = '[non-stringifiable error]'; }
    return new CometChat.CometChatException({ code: 'ONGOING_CALL_ERROR', message: `${context}: ${errorMessage}`, details: '' });
  }
}
