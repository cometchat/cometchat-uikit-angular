/**
 * The Calls SDK 5.1 ringing flow, which every 1:1 call placed from the kit rings on. This file is
 * the caller's side; `RingingCalleeService` is the callee's.
 *
 * The Calls SDK places the call and prepares the caller's session, but on the web nothing else runs
 * the call: no ring timeout, and with Connect legacy ringing off (the backend default) the Chat SDK
 * hears nothing after `initiated`. So, for the call in `CallStoreService`, this service:
 * - ends it as `unanswered` 45 s after it was placed;
 * - takes the callee joining the prepared session (`onParticipantJoined`) as the answer;
 * - reads the call's status every 3 s for a decline, busy or ring-out, which no event reports;
 * - closes it when the prepared session closes before anyone joined, and ends it as `unanswered`
 *   unless its status shows how it went;
 * - lets a cancel win over a late answer, and leaves the session when the call is dropped.
 *
 * Only 1:1 calls ring. Group calls keep the meeting message.
 */
import { Injectable, OnDestroy, inject } from '@angular/core';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatUIKitCalls, getCometChatCalls } from '../CometChatCalls';
import { CometChatUIKit } from '../cometchat-uikit';
import { CometChatUIEvents } from '../events/CometChatUIEvents';
import { toCall, type InitiatedCallData } from '../utils/to-call';
import { injectCallStore, type CallScreenOptions, type RingingSession } from './call-store.service';
import { onRingingLogout } from './ringing-lifecycle';
import { announceRingingCallEnded } from './ringing-call-end';
import { releaseSession, trackRingingSessionId, trackSession, waitForClosingSessions } from './ringing-sessions';

/** How long the caller rings before giving up, as the docs and Android's kit use. */
export const RING_TIMEOUT_MS = 45_000;
/** How often the caller reads the call's status while it rings. */
export const STATUS_POLL_MS = 3_000;
/** How long one status read may take before it counts as unread, so a stuck request can't stop the reads. */
export const STATUS_READ_TIMEOUT_MS = 10_000;
/** How long placing a call may take before it counts as failed, so a stuck request can't keep every call button off. */
export const PLACE_CALL_WAIT_MS = 15_000;

/** Statuses after which nobody will answer. */
export const RING_OVER_STATUSES: ReadonlySet<string> = new Set([
  'rejected',
  'busy',
  'cancelled',
  'unanswered',
  'ended',
]);

/** Where the call's status is read, and who is calling. */
export interface RingingCallContext {
  appId: string;
  region: string;
  /** The Calls SDK's custom `host` (from `UIKitSettings.callAppSettings`), if the app set one. */
  host?: string | null;
  /** The logged-in user, as the call's initiator. */
  sender: CometChat.User | null;
}

/** The Calls SDK methods the ringing flow uses (5.1 or later). */
export interface RingingSDK {
  initiateCall(
    receiver: string,
    options: Record<string, unknown>
  ): Promise<{ data?: (InitiatedCallData & { session?: RingingSession }) | null; error?: unknown }>;
  endCall(sessionId: string, status: string): Promise<{ error?: unknown } | undefined>;
  connect?(sessionId: string, settings?: Record<string, unknown>): Promise<RingingSession>;
  getUserAuthToken?(): string | null;
  getLoggedInUser?(): unknown;
}

/** The Calls SDK, if it is one with the ringing methods (5.1 or later). */
export function ringingSDK(calls: unknown = CometChatUIKitCalls): RingingSDK | null {
  const sdk = calls as Partial<RingingSDK> | null | undefined;
  return sdk && typeof sdk.initiateCall === 'function' && typeof sdk.endCall === 'function'
    ? (sdk as RingingSDK)
    : null;
}

/**
 * Whether the Calls SDK can ring an incoming call: it has the callee's ringing methods (5.1 or
 * later). Without them a call is answered and declined through the Chat SDK.
 */
export function canRingIncomingCalls(): boolean {
  return typeof ringingSDK()?.connect === 'function';
}

/** What Chat API stamps as `ringingFlow` in the data of a call placed on the Calls SDK ringing flow. */
export const RINGING_FLOW_STAMP = 'v2';

/** The `ringingFlow` of a call's data (`calls.data` on the backend), or undefined. */
function stampOf(message: unknown): unknown {
  const entity = (message as { entities?: { on?: { entity?: { data?: { ringingFlow?: unknown } } } } } | null | undefined)
    ?.entities?.on?.entity;
  return entity?.data?.ringingFlow;
}

/**
 * Whether `call` was placed on the Calls SDK ringing flow, so the ringing path may take it. Chat
 * API stamps such a call with `ringingFlow: 'v2'` in the call's data, and the Chat SDK keeps the
 * message it received on the call: the data reads `data.entities.on.entity.data.ringingFlow`
 * (`getData()`, or the raw message). A call without the stamp was placed by an older app through
 * the Chat SDK's flow, which no ringing session exists for, so it goes through the Chat SDK's
 * accept and reject.
 */
export function isRingingFlowCall(call: CometChat.Call | null | undefined): boolean {
  if (!call) return false;
  const reader = call as unknown as {
    getData?: () => unknown;
    getRawMessage?: () => { data?: unknown } | null | undefined;
  };
  try {
    // The call's own data decides when it says anything; the raw message is the fallback.
    const fromData = stampOf(reader.getData?.());
    if (fromData !== undefined) return fromData === RINGING_FLOW_STAMP;
    return stampOf(reader.getRawMessage?.()?.data) === RINGING_FLOW_STAMP;
  } catch {
    return false;
  }
}

/**
 * An error in the shape the kit's `onError` callbacks expect. It is a real
 * `CometChat.CometChatException`, so the components' error handlers pass its code on rather than
 * wrapping it as an unknown error.
 */
export function kitError(code: string, message: string): CometChat.CometChatException {
  const error = new CometChat.CometChatException({ code, message, details: message });
  error.name = code;
  return error;
}

/** `promise`'s value if it settles within `ms`, or `{ settled: false }` once that time is up. */
export async function settleWithin<T>(
  promise: Promise<T>,
  ms: number
): Promise<{ settled: true; value: T } | { settled: false }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<{ settled: false }>(resolve => {
    timer = setTimeout(() => resolve({ settled: false }), ms);
  });
  try {
    return await Promise.race([promise.then(value => ({ settled: true as const, value })), late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * `error` as the `CometChat.CometChatException` the kit's `onError` callbacks expect. The Calls SDK
 * reports `{ name, message }` (or `{ errorCode, errorDescription }`) rather than throwing one.
 */
export function asException(error: unknown): CometChat.CometChatException {
  if (error instanceof CometChat.CometChatException) return error;
  const e = (error ?? {}) as Record<string, unknown>;
  const code = String(e['code'] ?? e['name'] ?? e['errorCode'] ?? 'CALL_ERROR');
  const message = String(e['message'] ?? e['errorDescription'] ?? (typeof error === 'string' ? error : code));
  return new CometChat.CometChatException({ code, message, details: String(e['details'] ?? message) });
}

/** Session settings the call screen uses when the app gave none. */
export function defaultSessionSettings(isAudioOnly: boolean): Record<string, unknown> {
  return {
    sessionType: isAudioOnly ? 'VOICE' : 'VIDEO',
    layout: 'TILE',
    startAudioMuted: false,
    startVideoPaused: false,
    hideControlPanel: false,
    hideLeaveSessionButton: false,
    hideToggleAudioButton: false,
    hideToggleVideoButton: false,
    hideRecordingButton: true,
    hideScreenSharingButton: false,
    hideChangeLayoutButton: false,
  };
}

/**
 * The settings every call the kit joins or prepares uses: the app's settings laid over the
 * defaults, never in their place. The call's type, when the kit knows it, sets `sessionType` over
 * the app's; with `type` null (an app's own call screen that doesn't say) the app's `sessionType`
 * is kept, else the default. `isPeerCall` is set only when given.
 */
export function callSessionSettings(
  type: 'audio' | 'video' | null,
  callSettings: unknown,
  isPeerCall?: boolean
): Record<string, unknown> {
  const custom =
    callSettings && typeof callSettings === 'object' ? (callSettings as Record<string, unknown>) : {};
  const settings: Record<string, unknown> = { ...defaultSessionSettings(type === 'audio'), ...custom };
  if (type) settings['sessionType'] = type === 'audio' ? 'VOICE' : 'VIDEO';
  if (isPeerCall !== undefined) settings['isPeerCall'] = isPeerCall;
  return settings;
}

/**
 * The settings the prepared session is frozen with: `session.join()` takes none, so the app's
 * call settings resolve here, at ring time, on top of the defaults the call screen uses. The call's
 * type sets `sessionType`, and `isPeerCall` makes a hang-up end the call for both people.
 *
 * @param isPeerCall `false` for a group ring from another app, where leaving must not end the
 * call for everyone else.
 */
export function ringingSessionSettings(
  type: 'audio' | 'video',
  callSettings: unknown,
  isPeerCall = true
): Record<string, unknown> {
  return callSessionSettings(type, callSettings, isPeerCall);
}

/** Where and as whom the call status is read, from the kit's settings and logged-in user. */
export function currentRingingContext(): RingingCallContext {
  const settings = CometChatUIKit.uiKitSettings;
  const callAppSettings = settings?.getCallAppSettings?.();
  const host =
    typeof callAppSettings?.getHost === 'function' ? callAppSettings.getHost() : callAppSettings?.host;
  return {
    appId: settings?.getAppId() ?? '',
    region: settings?.getRegion() ?? '',
    host: typeof host === 'string' && host ? host : null,
    sender: CometChatUIKit.getLoggedInUser(),
  };
}

/**
 * The call's status, from an endpoint the Calls SDK has no method for, or null when it can't be
 * read this time. The one place the ring is read, so it can move to an SDK method later.
 */
export async function readCallStatus(
  sessionId: string,
  context: RingingCallContext
): Promise<string | null> {
  const authToken = ringingSDK()?.getUserAuthToken?.() ?? CometChatUIKit.getLoggedInUser()?.getAuthToken();
  if (!authToken || typeof fetch !== 'function') return null;
  const base = (
    context.host ?? `https://${context.appId}.call-${context.region}.cometchat.io/v3.0`
  ).replace(/\/+$/, '');
  const abort = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => abort?.abort(), STATUS_READ_TIMEOUT_MS);
  try {
    // The endpoint lets the browser reuse a reply for 10 s (and longer while it revalidates), which
    // would hide a cancel or an answer elsewhere for that long.
    const response = await fetch(`${base}/calls/${encodeURIComponent(sessionId)}`, {
      headers: { accept: 'application/json', appid: context.appId, authtoken: authToken },
      cache: 'no-store',
      signal: abort?.signal,
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { data?: { status?: unknown }[] | { status?: unknown } };
    const record = Array.isArray(body.data) ? body.data[0] : body.data;
    return typeof record?.status === 'string' ? record.status : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const leaving = new WeakMap<RingingSession, Promise<void>>();

/**
 * Leave a prepared or joined session, ignoring a session that is already gone. Leaving twice at
 * once (a screen that is destroyed while a logout leaves the call) sends one `leave()`. The
 * session counts as let go of, so the next call waits for it to close before it prepares.
 *
 * `sessionId` is the call the caller means to leave. The Calls SDK has one session object, which
 * it re-points at whatever session is live, so a handle kept from an earlier call may be a newer
 * call's by now: a late leave for the old call then leaves that session alone, rather than
 * cancelling the newer call's prepare.
 */
export function leaveSession(session: RingingSession | null, sessionId?: string): Promise<void> {
  if (!session) return Promise.resolve();
  if (sessionId && typeof session.sessionId === 'string' && session.sessionId !== sessionId) {
    return Promise.resolve();
  }
  releaseSession(session);
  if (session.isSessionActive?.() === false) return Promise.resolve();
  const inFlight = leaving.get(session);
  if (inFlight) return inFlight;
  const left = (async (): Promise<void> => {
    try {
      await session.leave();
    } catch {
      // Already gone.
    }
  })().finally(() => leaving.delete(session));
  leaving.set(session, left);
  return left;
}

/** Leave a session joined directly (a group call or a meeting), which has no prepared session. */
async function leaveDirectSession(): Promise<void> {
  try {
    const sdk = (await getCometChatCalls()) as { leaveSession?: () => unknown } | null | undefined;
    await sdk?.leaveSession?.();
  } catch {
    // Already gone.
  }
}

export interface PlaceRingingCallOptions {
  receiver: CometChat.User;
  type: 'audio' | 'video';
  /** Who places the call (the call buttons instance). */
  owner: string;
  screenOptions: CallScreenOptions;
  /** The settings the call screen will use, frozen into the prepared session. */
  callSettings?: unknown;
  context: RingingCallContext;
}

export type PlaceRingingCallResult =
  | { status: 'placed'; call: CometChat.Call }
  | { status: 'failed'; error: unknown }
  /** Nothing to report: a call was already in progress, or this one was dropped while placing. */
  | { status: 'skipped' };

/**
 * @internal The caller's side of the ringing flow: place a call, watch it until it is answered or
 * over, and cancel it.
 */
@Injectable({ providedIn: 'root' })
export class RingingCallService implements OnDestroy {
  private readonly store = injectCallStore();

  /** Stops watching the ring in progress, if any. One ring is watched at a time. */
  private stopWatchingRing: (() => void) | null = null;
  /** The latest request to place a call. An older request that lands later is no longer placing. */
  private placements = 0;
  /** Calls this service is ending itself: it tells the lists when the SDK has answered, not before. */
  private readonly ending = new Set<string>();
  private readonly unregisterLogout: () => void;

  constructor() {
    // Logging out ends the call: a ring is cancelled, a joined call is left.
    this.unregisterLogout = onRingingLogout(() => this.endForLogout());
  }

  ngOnDestroy(): void {
    this.unregisterLogout();
  }

  /** Place a ringing 1:1 call, and watch it until it is answered or over. */
  async placeRingingCall(options: PlaceRingingCallOptions): Promise<PlaceRingingCallResult> {
    const { receiver, type, owner, screenOptions, context } = options;
    // A second click before the buttons re-render.
    if (this.store.inProgress()) return { status: 'skipped' };

    // Claim the store before awaiting anything, so a second click is refused from here on.
    this.store.ringingCallPlacing(owner, screenOptions);
    const ticket = ++this.placements;
    const placedAt = Date.now();

    // A new prepare while the last call's session is closing reuses it, so wait for it to close.
    await waitForClosingSessions();
    const sdk = ringingSDK(await getCometChatCalls());
    // Dropped while waiting (a logout, a reset): no call is placed for nobody to cancel.
    if (!this.isPlacing(owner, ticket)) return { status: 'skipped' };
    if (!sdk) {
      this.store.reset();
      return {
        status: 'failed',
        error: kitError(
          'CALLS_SDK_UNAVAILABLE',
          'Ringing calls need @cometchat/calls-sdk-javascript 5.1 or later.'
        ),
      };
    }

    type InitiateResult = Awaited<ReturnType<RingingSDK['initiateCall']>>;
    const request: Promise<InitiateResult> = Promise.resolve()
      .then(() =>
        sdk.initiateCall(receiver.getUid(), {
          type,
          receiverType: 'user',
          sessionSettings: ringingSessionSettings(type, options.callSettings),
        })
      )
      // initiateCall reports failures rather than throwing; this is for an SDK that doesn't.
      .catch((error: unknown) => ({ error }));
    // A request that never comes back doesn't keep every call button off: after a while it counts
    // as failed, and a call it places after all is cancelled, since nobody is calling any more.
    const placed = await settleWithin(request, PLACE_CALL_WAIT_MS);
    let result: InitiateResult;
    if (placed.settled) {
      result = placed.value;
    } else {
      result = { error: kitError('CALL_NOT_PLACED', 'The call could not be placed.') };
      void request.then(late => {
        if (!late.data) return;
        void sdk.endCall(late.data.sessionId, 'cancelled');
        void leaveSession(late.data.session ?? null, late.data.sessionId);
      });
    }

    const stillPlacing = this.isPlacing(owner, ticket);
    const initiated = result.data;
    trackSession(initiated?.session);
    trackRingingSessionId(initiated?.sessionId);
    if (result.error || !initiated) {
      if (stillPlacing) this.store.reset();
      return {
        status: 'failed',
        error: asException(result.error ?? kitError('CALL_NOT_PLACED', 'The call could not be placed.')),
      };
    }
    if (!stillPlacing) {
      // Dropped while the request was out, so the callee is ringing for nothing.
      void sdk.endCall(initiated.sessionId, 'cancelled');
      void leaveSession(initiated.session ?? null, initiated.sessionId);
      return { status: 'skipped' };
    }

    const session = initiated.session ?? null;
    const call = toCall(initiated, receiver, context.sender);
    this.store.outgoingCallPlaced({ call, owner, screenOptions, flow: 'ringing', session });
    this.watchRing(call, session, placedAt, context);
    return { status: 'placed', call };
  }

  /**
   * End the ringing call as `cancelled` or `unanswered`. The screen closes at once, so an answer
   * that lands meanwhile is ignored, and an error from the SDK goes to `onError`.
   */
  async endRingingCall(
    status: 'cancelled' | 'unanswered',
    onError?: ((error: CometChat.CometChatException) => void) | null
  ): Promise<void> {
    const state = this.store.getState();
    if (state.flow !== 'ringing' || !state.showOutgoingCallScreen || !state.activeCall) return;
    const call = state.activeCall;
    const sessionId = call.getSessionId();
    this.ending.add(sessionId);
    if (state.showOngoingCall && state.isDirectCalling) {
      // A meeting joined while the ring went on stays; only the ring goes.
      this.store.patch({ activeCall: null, showOutgoingCallScreen: false, flow: 'legacy', direction: 'outgoing', session: null });
    } else {
      this.store.reset();
    }

    const sdk = ringingSDK();
    if (!sdk) {
      this.ending.delete(sessionId);
      return;
    }
    let error: unknown;
    try {
      error = (await sdk.endCall(sessionId, status))?.error;
    } catch (thrown) {
      error = thrown;
    }
    this.ending.delete(sessionId);
    // The call's messages are written once the SDK has ended it: the lists fetch them now.
    announceRingingCallEnded(call);
    if (error) onError?.(asException(error));
  }

  /** End `call` as `unanswered` unless its status shows how it went, then tell the lists. */
  private async endUnlessOver(call: CometChat.Call, context: RingingCallContext): Promise<void> {
    const sessionId = call.getSessionId();
    try {
      const status = await readCallStatus(sessionId, context);
      if (status !== 'ongoing' && !(status && RING_OVER_STATUSES.has(status))) {
        await ringingSDK()?.endCall(sessionId, 'unanswered');
      }
    } catch {
      // The lists still fetch how it went.
    } finally {
      this.ending.delete(sessionId);
      announceRingingCallEnded(call);
    }
  }

  /**
   * Logout: cancel the call this tab is ringing, or leave the one it is in, so the other person is
   * not left ringing or talking to nobody. A group call or a joined meeting is left too: the call
   * host keeps drawing it otherwise, still joined, over the next user's sign-in.
   */
  async endForLogout(): Promise<void> {
    const state = this.store.getState();
    if (state.flow !== 'ringing') {
      if (state.showOngoingCall) {
        this.store.reset();
        await leaveDirectSession();
      }
      return;
    }
    if (state.direction === 'outgoing' && state.showOutgoingCallScreen) {
      await this.endRingingCall('cancelled');
      return;
    }
    if (state.activeCall || state.showOngoingCall) {
      // Resetting the store ends the screen; the session is left here so the logout can wait for it.
      this.store.reset();
      await leaveSession(state.session, state.callSessionId || state.activeCall?.getSessionId());
      return;
    }
    // Still placing: dropped here, and placeRingingCall cancels the call when its request lands.
    this.store.reset();
  }

  private isPlacing(owner: string, ticket: number): boolean {
    const state = this.store.getState();
    return ticket === this.placements && state.owner === owner && state.flow === 'ringing' && !state.activeCall;
  }

  private watchRing(
    call: CometChat.Call,
    session: RingingSession | null,
    placedAt: number,
    context: RingingCallContext
  ): void {
    const sessionId = call.getSessionId();
    this.stopWatchingRing?.();
    const cleanups: (() => void)[] = [];
    let watching = true;
    const stop = (): void => {
      if (!watching) return;
      watching = false;
      cleanups.forEach(cleanup => cleanup());
      // A newer ring stops this one before it takes over, so this is still the ring watched.
      this.stopWatchingRing = null;
    };
    this.stopWatchingRing = stop;

    const ringing = (): boolean => {
      const state = this.store.getState();
      return (
        state.flow === 'ringing' &&
        state.showOutgoingCallScreen &&
        state.activeCall?.getSessionId() === sessionId
      );
    };
    const answered = (): void => {
      if (ringing()) this.store.outgoingCallAccepted(sessionId);
    };
    const over = (): void => {
      if (ringing()) this.store.reset();
    };
    // A callee's device that leaves its prepared session (on a logout, say) closes the room: the
    // Calls SDK ends a 1:1 room when anyone leaves it. Nobody ended the call, so unless its status
    // shows how it went, it ends as `unanswered`: the callee's other devices stop ringing, and both
    // chats record it.
    const roomClosed = (): void => {
      if (!ringing()) return;
      this.ending.add(sessionId);
      this.store.reset();
      void this.endUnlessOver(call, context);
    };

    // However the ring ends, the store says so: answered, or dropped (cancelled, declined, timed
    // out, reset by an event). A dropped call leaves its prepared session, an answered one joins it.
    const unsubscribeStore = this.store.subscribe(() => {
      if (ringing()) return;
      stop();
      const state = this.store.getState();
      if (
        state.flow === 'ringing' &&
        state.showOngoingCall &&
        state.callSessionId === sessionId
      ) {
        // The app hears the call screen show, as it did when the callee accepted today's call.
        CometChatUIEvents.ccShowOngoingCall.next({ child: call });
        this.watchAnsweredCall(call, session);
      } else {
        void leaveSession(session, sessionId);
        // Declined, busy, cancelled or rung out: the lists fetch how it went (a cancel or ring-out
        // this service ended itself tells them once the SDK has answered).
        if (!this.ending.has(sessionId)) announceRingingCallEnded(call);
      }
    });
    cleanups.push(unsubscribeStore);

    const timeout = setTimeout(
      // The timer is cleared as soon as the ring ends, and endRingingCall checks the ring again.
      () => {
        void this.endRingingCall('unanswered');
      },
      Math.max(0, RING_TIMEOUT_MS - (Date.now() - placedAt))
    );
    cleanups.push(() => clearTimeout(timeout));

    if (session) {
      // The Calls SDK raises onParticipantConnected when the callee's device prepares the session,
      // that is, once the call rings there: the caller's screen then says "Ringing...".
      const calleeRinging = (participant?: unknown): void => {
        const uid = (participant as { uid?: unknown } | undefined)?.uid;
        if (typeof uid === 'string' && uid !== call.getReceiverId()) return;
        if (ringing()) this.store.outgoingCallRinging(sessionId);
      };
      cleanups.push(session.addEventListener('onParticipantConnected', calleeRinging));
      cleanups.push(session.addEventListener('onParticipantJoined', answered));
      cleanups.push(session.addEventListener('onConnectionClosed', roomClosed));
    }

    // One read at a time: on a slow network a tick skips while the last read is still out.
    let reading = false;
    const poll = setInterval(() => {
      if (reading) return;
      reading = true;
      void readCallStatus(sessionId, context)
        .then(status => {
          if (status === 'ongoing') answered();
          else if (status && RING_OVER_STATUSES.has(status)) over();
        })
        .finally(() => {
          reading = false;
        });
    }, STATUS_POLL_MS);
    cleanups.push(() => clearInterval(poll));
  }

  /**
   * Leave the answered call's session once the store drops it without the session having ended,
   * so a screen that is destroyed (or a reset from an event) doesn't leave the user in the room.
   * Done here rather than in the screen, which may be destroyed and created again.
   */
  private watchAnsweredCall(call: CometChat.Call, session: RingingSession | null): void {
    const sessionId = call.getSessionId();
    const unsubscribe = this.store.subscribe(() => {
      const state = this.store.getState();
      if (state.flow === 'ringing' && state.showOngoingCall && state.callSessionId === sessionId) return;
      unsubscribe();
      void leaveSession(session, sessionId);
      // Whoever hung up, the call's messages are written now: the lists fetch them.
      announceRingingCallEnded(call);
    });
  }
}

/**
 * The ringing call service of the running app, or null outside an injection context (a unit test
 * that builds a service by hand).
 *
 * @internal
 */
export function injectRingingCallService(): RingingCallService | null {
  try {
    return inject(RingingCallService);
  } catch {
    return null;
  }
}
