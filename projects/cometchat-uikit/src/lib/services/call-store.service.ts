import { Injectable, Signal, computed, inject, signal } from '@angular/core';
import { CometChat } from '@cometchat/chat-sdk-javascript';

/**
 * How the call runs.
 * - `ringing`: a 1:1 call on the Calls SDK 5.1 ringing flow, placed or answered here (see
 *   `RingingCallService`).
 * - `legacy`: a group call, which sends the meeting message and joins its session directly.
 */
export type CallFlow = 'legacy' | 'ringing';

/** Which side of a 1:1 call this tab is on. */
export type CallDirection = 'outgoing' | 'incoming';

/**
 * The Calls SDK's `CallSession`, as far as the kit uses it. Typed here because the Calls SDK is an
 * optional peer, so the kit's types can't name its own.
 */
export interface RingingSession {
  join(container: HTMLElement): Promise<{ error?: unknown } | undefined | void>;
  leave(): Promise<void>;
  addEventListener(event: string, listener: (...args: unknown[]) => void): () => void;
  /** Whether a prepare, join or call is live. */
  isSessionActive?(): boolean;
  /**
   * The session this object describes now. The Calls SDK has one session object, which it
   * re-points at whatever session is live, so a handle kept from an earlier call may describe a
   * newer call by the time it is used.
   */
  sessionId?: string;
}

/** What the component that placed (or answered) the call gave its call screens. */
export interface CallScreenOptions {
  /** The session settings the call screen uses (a plain `SessionSettings` object). */
  callSettings?: any;
  onError?: ((error: CometChat.CometChatException) => void) | null;
  onCallEnded?: () => void;
  disableSoundForCalls?: boolean;
  customSoundForCalls?: string;
}

/** The one call this tab is placing, ringing or running. */
export interface PlacedCall {
  /** Who placed the call, or `''` with no call. A call is in progress while this is set. */
  owner: string;
  flow: CallFlow;
  direction: CallDirection;
  activeCall: CometChat.Call | null;
  showOutgoingCallScreen: boolean;
  showOngoingCall: boolean;
  callSessionId: string;
  isDirectCalling: boolean;
  isGroupAudioCall: boolean;
  /** The ringing flow's prepared session, which the call joins once it is answered. */
  session: RingingSession | null;
  screenOptions: CallScreenOptions;
  /** The callee's device rings: their device prepared the call's session. The caller's screen says "Ringing...". */
  calleeRinging: boolean;
}

export const noPlacedCall: PlacedCall = {
  owner: '',
  flow: 'legacy',
  direction: 'outgoing',
  activeCall: null,
  showOutgoingCallScreen: false,
  showOngoingCall: false,
  callSessionId: '',
  isDirectCalling: false,
  isGroupAudioCall: false,
  session: null,
  screenOptions: {},
  calleeRinging: false,
};

/**
 * The owner prefix of a call placed from the call logs. Without a call host, the call logs that
 * placed it draw its screens, so the call buttons leave it to them.
 */
export const CALL_LOGS_OWNER = 'call-logs';

/** Whether `state` is a call in progress. */
export function isCallInProgress(state: PlacedCall): boolean {
  return state.owner !== '' || !!state.activeCall || state.showOutgoingCallScreen || state.showOngoingCall;
}

/**
 * The call placed from, or answered in, this tab, shared by every call button.
 *
 * Each `CometChatCallButtons` used to keep its own copy, so a call died with the button that placed
 * it, and the other buttons didn't know a call was in progress. Keeping the call here fixes both,
 * and gives the Calls SDK 5.1 ringing flow one place for what belongs to the call rather than to a
 * button. Its screens are drawn by `CometChatCallHost` when the app has one, and by the call
 * buttons (or the incoming call card) otherwise.
 *
 * Whether an incoming call is ringing is not kept here: each button still tracks that itself, so a
 * button that mounts later never inherits a stale flag.
 *
 * @internal
 */
@Injectable({ providedIn: 'root' })
export class CallStoreService {
  private readonly _state = signal<PlacedCall>(noPlacedCall);
  readonly state = this._state.asReadonly();

  readonly activeCall = computed(() => this._state().activeCall);
  readonly showOutgoingCallScreen = computed(() => this._state().showOutgoingCallScreen);
  readonly showOngoingCall = computed(() => this._state().showOngoingCall);
  readonly callSessionId = computed(() => this._state().callSessionId);
  readonly isDirectCalling = computed(() => this._state().isDirectCalling);
  readonly isGroupAudioCall = computed(() => this._state().isGroupAudioCall);
  readonly flow = computed(() => this._state().flow);
  readonly direction = computed(() => this._state().direction);
  readonly session = computed(() => this._state().session);
  readonly screenOptions = computed(() => this._state().screenOptions);
  readonly calleeRinging = computed(() => this._state().calleeRinging);
  /** True while a call is being placed, ringing or running, so every button is disabled. */
  readonly inProgress = computed(() => isCallInProgress(this._state()));

  private readonly hosts = signal(0);
  /** Whether a `CometChatCallHost` is mounted and so draws the call screens. */
  readonly hasHost = computed(() => this.hosts() > 0);

  private readonly subscribers = new Set<() => void>();

  getState(): PlacedCall {
    return this._state();
  }

  /**
   * Calls `notify` synchronously after every change, which the ringing flow uses to react the
   * moment a call is answered or dropped. Returns the unsubscribe function.
   */
  subscribe(notify: () => void): () => void {
    this.subscribers.add(notify);
    return () => {
      this.subscribers.delete(notify);
    };
  }

  /** Registers a mounted `CometChatCallHost`. Returns the function that unregisters it. */
  registerHost(): () => void {
    this.hosts.update(count => count + 1);
    let registered = true;
    return () => {
      if (!registered) return;
      registered = false;
      this.hosts.update(count => Math.max(0, count - 1));
    };
  }

  private drawingButtons = 0;

  /**
   * Registers mounted call buttons that draw the call screens themselves (no `hideOverlays`).
   * Returns the function that unregisters them, which says whether they were the last.
   */
  registerDrawingButtons(): () => boolean {
    this.drawingButtons += 1;
    let registered = true;
    return () => {
      if (!registered) return false;
      registered = false;
      this.drawingButtons = Math.max(0, this.drawingButtons - 1);
      return this.drawingButtons === 0;
    };
  }

  // ==================== Transitions ====================

  /**
   * The ringing flow's request is out: no screen yet, but every button is disabled, so a second
   * click can't place a second call.
   */
  ringingCallPlacing(owner: string, screenOptions: CallScreenOptions): void {
    this.set({ ...noPlacedCall, owner, flow: 'ringing', screenOptions });
  }

  /** A 1:1 call was placed and is ringing. */
  outgoingCallPlaced(options: {
    call: CometChat.Call;
    owner: string;
    screenOptions: CallScreenOptions;
    flow?: CallFlow;
    session?: RingingSession | null;
  }): void {
    this.set({
      ...noPlacedCall,
      activeCall: options.call,
      showOutgoingCallScreen: true,
      owner: options.owner,
      screenOptions: options.screenOptions,
      flow: options.flow ?? 'legacy',
      session: options.session ?? null,
    });
  }

  /** A group call (meeting) was started; it runs in the ongoing call screen at once. */
  groupCallStarted(options: {
    sessionId: string;
    isGroupAudioCall: boolean;
    owner: string;
    screenOptions: CallScreenOptions;
  }): void {
    this.set({
      ...noPlacedCall,
      showOngoingCall: true,
      callSessionId: options.sessionId,
      isDirectCalling: true,
      isGroupAudioCall: options.isGroupAudioCall,
      owner: options.owner,
      screenOptions: options.screenOptions,
    });
  }

  /** A group meeting was joined from a call bubble. */
  meetingJoined(sessionId: string, isAudioOnly: boolean, owner: string, screenOptions: CallScreenOptions): void {
    this.set({
      ...noPlacedCall,
      showOngoingCall: true,
      callSessionId: sessionId,
      isDirectCalling: true,
      isGroupAudioCall: isAudioOnly,
      owner,
      screenOptions,
    });
  }

  /** The callee's device rings for the outgoing call `sessionId`, which is still ringing out. */
  outgoingCallRinging(sessionId: string): void {
    const state = this._state();
    if (!state.showOutgoingCallScreen || state.calleeRinging || state.activeCall?.getSessionId() !== sessionId) return;
    this.set({ ...state, calleeRinging: true });
  }

  /** The outgoing call was answered: show the ongoing screen. Only the first answer counts. */
  outgoingCallAccepted(sessionId: string): void {
    const state = this._state();
    if (!state.showOutgoingCallScreen) return;
    this.set({
      ...state,
      showOutgoingCallScreen: false,
      showOngoingCall: true,
      callSessionId: sessionId,
      isDirectCalling: false,
      isGroupAudioCall: false,
    });
  }

  /** An incoming ringing-flow call was answered: the ongoing screen joins its prepared session. */
  incomingCallAnswered(options: {
    call: CometChat.Call;
    session: RingingSession | null;
    owner: string;
    screenOptions: CallScreenOptions;
  }): void {
    this.set({
      ...noPlacedCall,
      owner: options.owner,
      flow: 'ringing',
      direction: 'incoming',
      activeCall: options.call,
      showOngoingCall: true,
      callSessionId: options.call.getSessionId(),
      session: options.session,
      screenOptions: options.screenOptions,
    });
  }

  /** Changes some fields of the call, for the call buttons' own writable signals. */
  patch(changes: Partial<PlacedCall>): void {
    this.set({ ...this._state(), ...changes });
  }

  /** Back to no call. */
  reset(): void {
    if (this._state() === noPlacedCall) return;
    this.set(noPlacedCall);
  }

  private set(next: PlacedCall): void {
    this._state.set(next);
    // Copied so a subscriber that unsubscribes while being notified doesn't skip another.
    [...this.subscribers].forEach(notify => notify());
  }
}

/** A signal backed by one field of the call store, which can also be written. */
export type StoreField<T> = Signal<T> & {
  set(value: T): void;
  update(updater: (value: T) => T): void;
  asReadonly(): Signal<T>;
};

/**
 * A writable signal over one field of the call store. `CallButtonsService` keeps its state in
 * these, so what it holds is the one call in the store.
 *
 * @internal
 */
export function storeField<K extends keyof PlacedCall>(
  store: CallStoreService,
  key: K
): StoreField<PlacedCall[K]> {
  const field = computed(() => store.state()[key]) as StoreField<PlacedCall[K]>;
  field.set = (value: PlacedCall[K]) => store.patch({ [key]: value } as Partial<PlacedCall>);
  field.update = (updater: (value: PlacedCall[K]) => PlacedCall[K]) => field.set(updater(store.getState()[key]));
  field.asReadonly = () => field;
  return field;
}

/**
 * The call store of the running app. Outside an injection context (a unit test that builds a
 * service by hand) it gives a store of its own, so such a service stays isolated.
 *
 * @internal
 */
export function injectCallStore(): CallStoreService {
  try {
    return inject(CallStoreService);
  } catch {
    return new CallStoreService();
  }
}
