import { Injectable, computed, inject, signal } from '@angular/core';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { States } from '../Enums/Enums';
import { CometChatLogger } from '../utils/CometChatLogger';
import { CometChatUIKitCalls } from '../CometChatCalls';
import { CallButtonsService } from './call-buttons.service';
import { CALL_LOGS_OWNER, type CallScreenOptions } from './call-store.service';

let instanceCounter = 0;

/** The app's call buttons service, or one of its own outside an injection context. */
function injectCallButtons(): CallButtonsService {
  try {
    return inject(CallButtonsService);
  } catch {
    return new CallButtonsService();
  }
}

/**
 * CallLogsService manages call log fetching, pagination and call initiation for the
 * CometChatCallLogs component. Not providedIn: 'root' — each component gets its own instance.
 *
 * A call placed from the call logs rings through the Calls SDK 5.1 ringing flow, as the call
 * buttons' do, and lives in the call store. The call host draws its screens when the app has one;
 * otherwise the call logs that placed it do. The call signals here are views of that call, while
 * it is one these call logs placed.
 */
@Injectable()
export class CallLogsService {
  private _callLogs = signal<any[]>([]);
  readonly callLogs = this._callLogs.asReadonly();

  private _state = signal<States>(States.loading);
  readonly state = this._state.asReadonly();

  private _hasMore = signal<boolean>(true);
  readonly hasMore = this._hasMore.asReadonly();

  private readonly callButtons = injectCallButtons();
  private readonly store = this.callButtons.store;
  /** Names these call logs as the placer of a call in the call store. */
  private readonly placerId = `${CALL_LOGS_OWNER}-${++instanceCounter}`;
  /** Whether the call in the store is one these call logs placed. */
  private readonly ownsCall = computed(() => this.store.state().owner === this.placerId);

  readonly showOutgoingCallScreen = computed(() => this.ownsCall() && this.store.showOutgoingCallScreen());

  readonly showOngoingCall = computed(() => this.ownsCall() && this.store.showOngoingCall());

  readonly activeCallObject = computed<CometChat.Call | null>(() => (this.ownsCall() ? this.store.activeCall() : null));

  readonly sessionId = computed<string | null>(() => (this.ownsCall() ? this.store.callSessionId() || null : null));

  private callLogRequest: any = null;
  private callLogRequestBuilder: any = null;
  private loggedInUser: CometChat.User | null = null;
  private onError: ((error: CometChat.CometChatException) => void) | null = null;
  /** The session settings of a call placed from here, or undefined for the global config's. */
  private callSettings: unknown = undefined;
  private isFetching = false;

  /** Sets a custom CallLogRequestBuilder. @see Requirement 2.5 */
  setCallLogRequestBuilder(builder: any): void {
    this.callLogRequestBuilder = builder;
    this.callLogRequest = null;
  }

  /** Sets the logged-in user (needed for default request builder). */
  setLoggedInUser(user: CometChat.User): void { this.loggedInUser = user; }

  /** Sets the error callback. @see Requirements 7.1, 7.2 */
  setOnError(callback: ((error: CometChat.CometChatException) => void) | null): void { this.onError = callback; }

  /**
   * Sets the session settings a call placed from the call logs uses (the component's
   * `callSettingsBuilder`); undefined falls back to the global config's.
   *
   * @internal
   */
  setCallSettings(settings: unknown): void { this.callSettings = settings; }

  /** Sets the current state. */
  setState(state: States): void { this._state.set(state); }

  /** Fetches the initial page of call logs. @see Requirements 1.1, 1.4-1.6 */
  async fetchCallLogs(): Promise<void> {
    try {
      this._callLogs.set([]);
      this._state.set(States.loading);
      this.isFetching = true;

      const startTime = Date.now();
      const MIN_SHIMMER_TIME = 1000;

      if (this.callLogRequestBuilder) {
        this.callLogRequest = this.callLogRequestBuilder.build();
      } else {
        const authToken = this.loggedInUser?.getAuthToken();
        this.callLogRequest = new CometChatUIKitCalls.CallLogRequestBuilder()
          .setLimit(30)
          .setCallCategory('call')
          .setAuthToken(authToken!)
          .build();
      }

      const calls: any[] = await this.callLogRequest.fetchNext();

      // Ensure shimmer is visible for at least MIN_SHIMMER_TIME
      const elapsed = Date.now() - startTime;
      const remainingTime = Math.max(0, MIN_SHIMMER_TIME - elapsed);
      await new Promise<void>(resolve => setTimeout(resolve, remainingTime));

      if (calls && calls.length > 0) {
        this._callLogs.set(calls);
        this._state.set(States.loaded);
      } else {
        this._callLogs.set([]);
        this._state.set(States.empty);
        this._hasMore.set(false);
      }
    } catch (err: unknown) {
      this._state.set(States.error);
      this.handleError(err);
    } finally {
      this.isFetching = false;
    }
  }

  /** Fetches the next page of call logs. @see Requirement 1.3 */
  async fetchNextCallLogs(): Promise<boolean> {
    if (!this.callLogRequest || this.isFetching) return false;
    this.isFetching = true;

    try {
      const calls: any[] = await this.callLogRequest.fetchNext();
      if (calls && calls.length > 0) {
        this._callLogs.set([...this._callLogs(), ...calls]);
        this._hasMore.set(true);
        if (this._state() !== States.loaded) this._state.set(States.loaded);
        return true;
      } else {
        this._hasMore.set(false);
        return false;
      }
    } catch (err: unknown) {
      if (this._callLogs().length === 0) this._state.set(States.error);
      this.handleError(err);
      return false;
    } finally {
      this.isFetching = false;
    }
  }

  /**
   * Calls the specified user: the call rings through the Calls SDK 5.1 ringing flow, as one placed
   * from the call buttons does. `receiver` gives the outgoing call screen the user's name and
   * avatar; without it only the UID is known. A failure goes to the error callback.
   *
   * @see Requirements 3.1, 3.3
   */
  async initiateCall(type: string, uid: string, receiver?: CometChat.User): Promise<void> {
    try {
      const callType = type === CometChat.CALL_TYPE.VIDEO ? CometChat.CALL_TYPE.VIDEO : CometChat.CALL_TYPE.AUDIO;
      await this.callButtons.placeUserCall(receiver ?? new CometChat.User(uid), callType, {
        owner: this.placerId,
        screenOptions: this.screenOptions(),
      });
    } catch (err: unknown) {
      this.handleError(err);
    }
  }

  /** Cancels the outgoing call these call logs placed. @see Requirement 3.4 */
  async cancelOutgoingCall(): Promise<void> {
    if (!this.showOutgoingCallScreen()) return;
    await this.callButtons.cancelPlacedCall(error => this.handleError(error));
  }

  /**
   * Makes sure the call buttons' listeners are on, as the call host does: the call logs' calls are
   * the call store's, like the call buttons'. @see Requirements 4.1-4.3
   */
  initialize(): void {
    this.callButtons.initialize();
  }

  /**
   * The call logs are going away. Without a call host to draw it, the call they placed can't go on
   * without them: a ringing call is cancelled, and one that runs is left. @see Requirement 4.4
   */
  cleanup(): void {
    if (!this.ownsCall() || this.store.hasHost()) return;
    if (this.store.showOutgoingCallScreen()) {
      void this.callButtons.cancelPlacedCall();
    } else {
      this.store.reset();
    }
  }

  /** What the call screens of a call placed from here need. */
  private screenOptions(): CallScreenOptions {
    return {
      callSettings: this.callSettings,
      onError: (error: CometChat.CometChatException) => this.handleError(error),
    };
  }

  private handleError(err: unknown): void {
    let exception: CometChat.CometChatException;
    if (err instanceof CometChat.CometChatException) {
      exception = err;
    } else if (err instanceof Error) {
      exception = new CometChat.CometChatException({ code: 'CALL_LOGS_ERROR', message: err.message, details: err.stack || '' });
    } else {
      exception = new CometChat.CometChatException({ code: 'CALL_LOGS_ERROR', message: String(err), details: '' });
    }
    if (this.onError) this.onError(exception);
    CometChatLogger.error('CometChatCallLogs', 'Error:', err);
  }
}
