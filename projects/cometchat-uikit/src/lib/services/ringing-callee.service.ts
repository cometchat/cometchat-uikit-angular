/**
 * The callee's side of the Calls SDK 5.1 ringing flow (the caller's side is `RingingCallService`).
 *
 * `CallListener.onIncomingCallReceived` is still the only way an incoming call reaches a web tab,
 * and it is `IncomingCallService` that hears it. This service takes it from there:
 * - ignores the user's own call and one that is too old to still be ringing;
 * - answers a 1:1 call that arrives during a call with `busy`, without showing it;
 * - stops ringing for a 1:1 call when its caller places a new one (`endRingReplacedBy`);
 * - prepares the session while the call rings (`connect`), with settings fixed at that moment;
 * - closes the card when the caller gives up: the call's status is read every 3 s, and the
 *   prepared session closing counts too. With Connect legacy ringing off the Chat SDK reports
 *   neither a cancel nor a ring-out;
 * - gives up after 60 s;
 * - on answer hands the prepared session to the call store, which draws the ongoing screen, and
 *   ends a 1:1 call here if the caller doesn't join it (as when the answer crossed a cancel); on
 *   decline ends the call as `rejected`, which also tears the prepared session down.
 *
 * A group that another app rings is shown like a 1:1 call, but its session is not a peer call, and
 * declining it is local: the session is left and nothing is sent.
 */
import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatLogger } from '../utils/CometChatLogger';
import { CometChatUIKitCalls, getCometChatCalls } from '../CometChatCalls';
import { CometChatUIKit } from '../cometchat-uikit';
import { injectCallStore, isCallInProgress, type CallScreenOptions, type RingingSession } from './call-store.service';
import { announceRingEnd, listenForRingEnd, onRingingLogout, type RingEndKind } from './ringing-lifecycle';
import { announceRingingCallEnded } from './ringing-call-end';
import { hasDirectSession, releaseSession, trackRingingSessionId, trackSession, waitForClosingSessions } from './ringing-sessions';
import {
  RING_OVER_STATUSES,
  STATUS_POLL_MS,
  canRingIncomingCalls,
  currentRingingContext,
  kitError,
  leaveSession,
  readCallStatus,
  ringingSDK,
  ringingSessionSettings,
  settleWithin,
} from './ringing-call.service';

/** How long a call rings for the callee, as the docs say. */
export const CALLEE_RING_TIMEOUT_MS = 60_000;

/** How long an answer waits for the call's status before it joins anyway. */
export const ANSWER_STATUS_WAIT_MS = 2_000;

/**
 * How long an answer waits for the session prepared while the call rang. It is normally ready
 * long before; one that never settles doesn't hold the answer up, and the call is joined directly.
 */
export const ANSWER_PREPARE_WAIT_MS = 10_000;

/** How long the callee waits, once it answered a 1:1 call, for the caller to join it. */
export const CALLER_JOIN_WAIT_MS = 15_000;

/** The store's owner id for a call answered from the incoming call card. */
export const INCOMING_CALL_OWNER = 'incoming-call';

/**
 * The callee service of the running app, or null outside an injection context (a unit test that
 * builds a service by hand).
 *
 * @internal
 */
export function injectRingingCalleeService(): RingingCalleeService | null {
  try {
    return inject(RingingCalleeService);
  } catch {
    return null;
  }
}

/** The session of the ringing-flow call that rings in this tab, or null. */
const ringingHere = signal<string | null>(null);

/**
 * Whether a ringing-flow call rings in this tab now, however its ring later ends. The Chat SDK
 * reports no cancel or ring-out for one, so the call buttons follow this instead.
 *
 * @internal
 */
export const incomingRingingHere = computed(() => ringingHere() !== null);

/** What to do with a call the Chat SDK reported as incoming. */
export type IncomingRingDecision = 'ring' | 'ignore' | 'busy';

/** Seconds-since-epoch `initiatedAt` of `call`, or 0 when it has none. */
function initiatedAtMs(call: CometChat.Call): number {
  const at = Number(call.getInitiatedAt?.() ?? 0);
  return at > 0 ? at * 1000 : 0;
}

/** Whether `call` is a group call (which the web kit never rings itself, but another app may). */
export function isGroupCall(call: CometChat.Call): boolean {
  return call.getReceiverType?.() === CometChat.RECEIVER_TYPE.GROUP;
}

interface RingWatch {
  call: CometChat.Call;
  session: RingingSession | null;
  /** Set once the call is over for this tab, so late results are dropped. */
  closed: boolean;
  /** Set when the session now belongs to the answer (or to an app's own accept handler). */
  claimed: boolean;
  /** Set when another tab of this user answered or declined, which also closes the session. */
  endedElsewhere: boolean;
  /** Prepare in flight, so a close while preparing can leave the session when it lands. */
  preparing: Promise<void> | null;
  /** Reads the call's status, and ends the ring if the call is over. Resolves whether it did. */
  endIfOver: () => Promise<boolean>;
  /** Ends the ring as over, as a status read that finds the caller gave up does. */
  endAsOver: () => void;
  stop: () => void;
}

/** @internal The callee's side of the ringing flow. */
@Injectable({ providedIn: 'root' })
export class RingingCalleeService implements OnDestroy {
  private readonly store = injectCallStore();
  private current: RingWatch | null = null;
  /**
   * The call answered here while its session settles: it no longer rings, and isn't on the call
   * store yet, but this tab is busy with it.
   */
  private answering: string | null = null;

  private readonly unregisterLogout: () => void;

  constructor() {
    // Logging out leaves the call this tab answered. (Declining one that still rings is the
    // incoming call card's job, which knows what the card shows.)
    this.unregisterLogout = onRingingLogout(() => this.endForLogout());
  }

  ngOnDestroy(): void {
    this.unregisterLogout();
  }

  /** Whether incoming calls can ring here: the Calls SDK has the callee's ringing methods (5.1 or later). */
  isEnabled(): boolean {
    return canRingIncomingCalls();
  }

  /**
   * Whether the ringing call should be shown, ignored, or answered `busy`.
   * `ringingElsewhere` is true while this tab already shows an incoming call.
   */
  decide(call: CometChat.Call, ringingElsewhere: boolean, now: number = Date.now()): IncomingRingDecision {
    const myUid = CometChatUIKit.getLoggedInUser()?.getUid();
    // The Chat SDK reports a 1:1 call to its own caller as incoming too.
    if (myUid && call.getSender?.()?.getUid?.() === myUid) return 'ignore';
    // The same call again: reported twice, or this tab's own call when the check above misses it,
    // because another tab has since logged in as someone else. Answering it busy would end it.
    if (this.knownHere(call.getSessionId())) return 'ignore';
    // An `initiated` can arrive late after a reconnect, long after the caller gave up.
    const at = initiatedAtMs(call);
    if (at && now - at >= CALLEE_RING_TIMEOUT_MS) return 'ignore';
    // A session the Calls SDK joined directly (an app's own, or a meeting) is a call too.
    if (ringingElsewhere || this.store.inProgress() || hasDirectSession()) {
      // 1:1 calls get the busy reply; a group ring is dropped quietly.
      return isGroupCall(call) ? 'ignore' : 'busy';
    }
    return 'ring';
  }

  /** Stop the ring when `call` is a newer 1:1 call from its caller, who gave up on the ringing one. */
  endRingReplacedBy(call: CometChat.Call): void {
    const ringing = this.current;
    if (!ringing || ringing.closed || isGroupCall(call) || isGroupCall(ringing.call)) return;
    if (ringing.call.getSessionId() === call.getSessionId()) return;
    const caller = call.getSender?.()?.getUid?.();
    if (!caller || ringing.call.getSender?.()?.getUid?.() !== caller) return;
    // An `initiated` for an older call, delivered late, replaces nothing.
    if (initiatedAtMs(call) < initiatedAtMs(ringing.call)) return;
    ringing.endAsOver();
  }

  /** Whether `sessionId` is the call ringing, being answered, placed or running in this tab. */
  private knownHere(sessionId: string | undefined): boolean {
    if (!sessionId) return false;
    if (this.current?.call.getSessionId() === sessionId || this.answering === sessionId) return true;
    const placed = this.store.getState();
    return (
      isCallInProgress(placed) &&
      (placed.callSessionId === sessionId || placed.activeCall?.getSessionId() === sessionId)
    );
  }

  /** Tell the caller this tab is busy. The call is never shown. */
  async replyBusy(call: CometChat.Call): Promise<void> {
    await this.endCall(call.getSessionId(), 'busy');
    // The lists fetch how it went, as after a decline.
    announceRingingCallEnded(call);
  }

  /**
   * Start watching a call that rings for this user: prepare its session, follow its status and
   * give up after 60 s. `onClosed` runs once if the ring ends without this tab answering or
   * declining (the caller gave up, it timed out, the prepared session closed).
   */
  watch(
    call: CometChat.Call,
    options: { callSettings?: unknown; onClosed: (call: CometChat.Call) => void }
  ): void {
    this.abandon(this.current);
    const sessionId = call.getSessionId();
    trackRingingSessionId(sessionId);
    // `stop` is set just below, once the cleanups it runs exist.
    const watch = {
      call,
      session: null,
      closed: false,
      claimed: false,
      endedElsewhere: false,
      preparing: null,
    } as unknown as RingWatch;
    this.current = watch;
    ringingHere.set(sessionId);

    const cleanups: (() => void)[] = [];
    watch.stop = () => {
      if (watch.closed) return;
      watch.closed = true;
      if (ringingHere() === sessionId) ringingHere.set(null);
      cleanups.forEach(cleanup => cleanup());
      // A newer watch stops this one before it takes over, so this is still the current one.
      this.current = null;
    };
    const closeRinging = (): void => {
      if (watch.closed) return;
      watch.stop();
      void this.dropSession(watch);
      options.onClosed(call);
      // The caller gave up, it rang out or the room closed: the lists fetch how it went.
      announceRingingCallEnded(call);
    };
    watch.endAsOver = closeRinging;

    const age = initiatedAtMs(call) ? Date.now() - initiatedAtMs(call) : 0;
    const timeout = setTimeout(closeRinging, Math.max(0, CALLEE_RING_TIMEOUT_MS - age));
    cleanups.push(() => clearTimeout(timeout));

    const context = currentRingingContext();
    // Another tab or device of this user answered or declined: stop ringing, and leave the prepared
    // session alone, since that tab owns the call now (and a leave from here could end it).
    const endedElsewhere = (): void => {
      if (watch.closed) return;
      watch.endedElsewhere = true;
      watch.stop();
      releaseSession(watch.session);
      options.onClosed(call);
    };
    const myUid = CometChatUIKit.getLoggedInUser()?.getUid();
    if (myUid) {
      // Stopping the watch also stops this listener, so it only hears while the ring is open.
      cleanups.push(listenForRingEnd(sessionId, myUid, context.appId, endedElsewhere));
    }
    // A read already in flight is shared by the next tick and by an answer, so a slow network
    // doesn't stack reads up.
    let reading: Promise<boolean> | null = null;
    watch.endIfOver = () => {
      reading ??= readAndEndIfOver().finally(() => {
        reading = null;
      });
      return reading;
    };
    const readAndEndIfOver = async (): Promise<boolean> => {
      const status = await readCallStatus(sessionId, context);
      if (!status || watch.closed) return false;
      if (status === 'ongoing') {
        // A 1:1 call that is ongoing, when this tab has not answered it, was answered somewhere
        // else. A group call is ongoing as soon as any member joins, which says nothing about
        // this user, so a group ring goes on until the timer, a decline or a final status.
        if (isGroupCall(call)) return false;
        endedElsewhere();
        return true;
      }
      if (!RING_OVER_STATUSES.has(status)) return false;
      closeRinging();
      return true;
    };
    const poll = setInterval(() => {
      void watch.endIfOver();
    }, STATUS_POLL_MS);
    cleanups.push(() => clearInterval(poll));

    const type = call.getType?.() === 'audio' ? 'audio' : 'video';
    const settings = ringingSessionSettings(type, options.callSettings, !isGroupCall(call));
    watch.preparing = this.prepare(watch, settings, closeRinging, cleanups);
  }

  /**
   * The ring ended with an answer from this tab: stop watching, and hand the prepared session to
   * the call store, which draws the ongoing screen and joins it. Resolves false, and joins
   * nothing, when the status read finds the call over (the caller gave up a moment ago, say).
   */
  async answer(call: CometChat.Call, screenOptions: CallScreenOptions): Promise<boolean> {
    // The callee hears of a cancel only from the status read, so a call the caller gave up on a
    // moment ago still rings here. A read that doesn't come back in time doesn't hold the answer up.
    const ringing = this.current?.call.getSessionId() === call.getSessionId() ? this.current : null;
    if (ringing) {
      let wait: ReturnType<typeof setTimeout> | undefined;
      const over = await Promise.race([
        ringing.endIfOver(),
        new Promise<false>(resolve => {
          wait = setTimeout(() => resolve(false), ANSWER_STATUS_WAIT_MS);
        }),
      ]);
      clearTimeout(wait);
      // Over, or the ring ended some other way (another tab, the timer) while the status was read.
      if (over || ringing.closed) return false;
    }
    this.announce('answered', call);
    const watch = this.takeWatch(call);
    if (watch) watch.claimed = true;
    this.answering = call.getSessionId();
    let session: RingingSession | null;
    try {
      const ready = (async (): Promise<RingingSession | null> => {
        if (watch?.preparing) await watch.preparing;
        return watch?.session ?? (await this.prepareNow(call, screenOptions));
      })();
      const prepared = await settleWithin(ready, ANSWER_PREPARE_WAIT_MS);
      if (!prepared.settled) {
        // The prepare never settled: the call is joined directly, as when the prepare fails.
        void ready.then(late => this.leaveWhenOver(late, call.getSessionId()));
      }
      session = prepared.settled ? prepared.value : null;
    } finally {
      this.answering = null;
    }
    this.store.incomingCallAnswered({ call, session, owner: INCOMING_CALL_OWNER, screenOptions });
    if (!isGroupCall(call)) this.waitForCaller(call.getSessionId(), session);
    return true;
  }

  /**
   * After a 1:1 answer, end the call here if the caller hasn't joined within `CALLER_JOIN_WAIT_MS`,
   * or sooner once its status shows it over. An answer that crosses the caller's cancel would
   * otherwise join an empty room that nobody ends (the backend then reports the call `ongoing`).
   */
  private waitForCaller(sessionId: string, session: RingingSession | null): void {
    const sdk = CometChatUIKitCalls as {
      addEventListener?: (event: string, listener: () => void) => () => void;
      getActiveSession?: () => RingingSession | null;
    } | null;
    // Without the SDK's events, the caller's join can't be seen.
    if (typeof sdk?.addEventListener !== 'function') return;
    const context = currentRingingContext();
    const cleanups: (() => void)[] = [];
    let waiting = true;
    const stop = (): void => {
      if (!waiting) return;
      waiting = false;
      cleanups.forEach(cleanup => cleanup());
    };
    const onScreen = (): boolean => {
      const state = this.store.getState();
      return (
        state.flow === 'ringing' &&
        state.direction === 'incoming' &&
        state.showOngoingCall &&
        state.callSessionId === sessionId
      );
    };
    const giveUp = (): void => {
      if (!waiting) return;
      stop();
      if (!onScreen()) return;
      // Joined directly when there was no prepared session: the SDK's session is that call.
      const joined = session ?? sdk.getActiveSession?.() ?? null;
      // Resetting the store ends the screen; the session is left here too, as on a logout.
      this.store.reset();
      void leaveSession(joined, sessionId);
    };

    // On a 1:1 call the only other person who can join is the caller.
    cleanups.push(sdk.addEventListener('onParticipantJoined', stop));
    cleanups.push(
      this.store.subscribe(() => {
        if (!onScreen()) stop();
      })
    );
    const deadline = setTimeout(giveUp, CALLER_JOIN_WAIT_MS);
    cleanups.push(() => clearTimeout(deadline));
    // One read at a time, as while it rang.
    let reading = false;
    const poll = setInterval(() => {
      if (reading) return;
      reading = true;
      void readCallStatus(sessionId, context)
        .then(status => {
          if (status && RING_OVER_STATUSES.has(status)) giveUp();
        })
        .finally(() => {
          reading = false;
        });
    }, STATUS_POLL_MS);
    cleanups.push(() => clearInterval(poll));
  }

  /**
   * A prepared session that landed after the answer stopped waiting for it: left once the call is
   * over. Until then the call screen's direct join, refused while it is prepared, joins it instead.
   */
  private leaveWhenOver(session: RingingSession | null, sessionId: string): void {
    if (!session) return;
    const over = (): boolean => {
      const state = this.store.getState();
      return !(isCallInProgress(state) && state.callSessionId === sessionId);
    };
    if (over()) {
      void leaveSession(session, sessionId);
      return;
    }
    const unsubscribe = this.store.subscribe(() => {
      if (!over()) return;
      unsubscribe();
      void leaveSession(session, sessionId);
    });
  }

  /**
   * Decline the ringing call. A 1:1 call (or a group ring from this kit's peers) ends as
   * `rejected`, which also tears the prepared session down. A group ring from another app is
   * declined locally: the session is left and nothing is sent.
   */
  async decline(call: CometChat.Call): Promise<{ error?: unknown } | undefined> {
    this.announce('declined', call);
    const watch = this.takeWatch(call);
    if (isGroupCall(call)) {
      await this.dropSession(watch);
      return undefined;
    }
    const result = await this.endCall(call.getSessionId(), 'rejected');
    // Teardown by endCall covers a prepared session; this covers one that landed afterwards.
    void this.dropSession(watch);
    // The call's messages are written once the SDK has ended it: the lists fetch them.
    announceRingingCallEnded(call);
    return result;
  }

  /**
   * Stop ringing for this tab without ending the call as anything (a logout, say): leave the session
   * this kit prepared and send nothing. The user's other tabs are not told. Leaving a 1:1 call's
   * prepared session closes its room (the Calls SDK ends a 1:1 room when anyone leaves it), so the
   * call ends for the caller and the user's other devices too: this kit's caller ends it as
   * `unanswered`, unless its status already shows how it went.
   */
  async dismiss(call: CometChat.Call): Promise<void> {
    await this.dropSession(this.takeWatch(call));
  }

  /**
   * An app's own `onDecline` ran instead of the default: it owns telling the caller, but the
   * session this kit prepared is still ours to leave.
   */
  async release(call: CometChat.Call): Promise<void> {
    this.announce('declined', call);
    await this.dropSession(this.takeWatch(call));
  }

  /**
   * An app's own `onAccept` ran instead of the default: stop watching the ring, and keep the
   * prepared session for the app to join (it is `CometChatCalls.getActiveSession()`).
   */
  async handOver(call: CometChat.Call): Promise<void> {
    this.announce('answered', call);
    const watch = this.takeWatch(call);
    if (watch) watch.claimed = true;
    if (watch?.preparing) await watch.preparing;
  }

  /** Logout: leave the call this tab answered, so the caller isn't left talking to nobody. */
  async endForLogout(): Promise<void> {
    const state = this.store.getState();
    if (state.flow !== 'ringing' || state.direction !== 'incoming') return;
    if (!state.activeCall && !state.showOngoingCall) return;
    // Resetting the store ends the screen; the session is left here so the logout can wait for it.
    this.store.reset();
    await leaveSession(state.session, state.callSessionId || state.activeCall?.getSessionId());
  }

  /** Stop watching without touching the session (the ring card was destroyed or replaced). */
  stopWatching(call?: CometChat.Call | null): void {
    if (!this.current) return;
    if (call && this.current.call.getSessionId() !== call.getSessionId()) return;
    this.abandon(this.current);
  }

  // ==================== Private ====================

  /** Tells this user's other tabs that the ring was answered or declined here. */
  private announce(kind: RingEndKind, call: CometChat.Call): void {
    const myUid = CometChatUIKit.getLoggedInUser()?.getUid();
    if (!myUid) return;
    announceRingEnd(kind, call.getSessionId(), myUid, currentRingingContext().appId);
  }

  /**
   * Stop the ring being watched when nobody answered or declined it (its card was cleared,
   * destroyed or replaced), and leave the session it prepared. A call answered here, taken over by
   * an app's handler or answered by another tab is no longer the current watch, so it never gets here.
   */
  private abandon(watch: RingWatch | null): void {
    if (!watch) return;
    watch.stop();
    void this.dropSession(watch);
  }

  private takeWatch(call: CometChat.Call): RingWatch | null {
    const watch = this.current;
    if (!watch || watch.call.getSessionId() !== call.getSessionId()) return null;
    watch.stop();
    return watch;
  }

  private async prepare(
    watch: RingWatch,
    settings: Record<string, unknown>,
    closeRinging: () => void,
    cleanups: (() => void)[]
  ): Promise<void> {
    try {
      const sdk = ringingSDK(await getCometChatCalls());
      if (!sdk?.connect) return;
      // A new prepare while the last call's session is closing reuses it, so wait for it to close.
      await waitForClosingSessions();
      // The ring ended while this waited (declined, cancelled, answered elsewhere): nothing to prepare.
      if (watch.closed && !watch.claimed) return;
      const session = await sdk.connect(watch.call.getSessionId(), settings);
      trackSession(session);
      if (watch.closed && !watch.claimed) {
        // Declined or dropped while preparing; another tab's answer closes the session itself.
        if (watch.endedElsewhere) releaseSession(session);
        else await leaveSession(session, watch.call.getSessionId());
        return;
      }
      watch.session = session;
      if (!watch.closed) {
        cleanups.push(session.addEventListener('onConnectionClosed', closeRinging));
      }
    } catch (error) {
      // A failed prepare isn't fatal: the call still rings, and an answer joins directly.
      CometChatLogger.error('RingingCalleeService', 'Could not prepare the ringing call:', error);
    }
  }

  /** Prepare a session at answer time, for a call whose ring-time prepare failed. */
  private async prepareNow(call: CometChat.Call, screenOptions: CallScreenOptions): Promise<RingingSession | null> {
    try {
      const sdk = ringingSDK(await getCometChatCalls());
      if (!sdk?.connect) return null;
      const type = call.getType?.() === 'audio' ? 'audio' : 'video';
      await waitForClosingSessions();
      const session = await sdk.connect(
        call.getSessionId(),
        ringingSessionSettings(type, screenOptions.callSettings, !isGroupCall(call))
      );
      trackSession(session);
      return session;
    } catch (error) {
      screenOptions.onError?.(error as CometChat.CometChatException);
      return null;
    }
  }

  private async dropSession(watch: RingWatch | null): Promise<void> {
    if (!watch) return;
    // A prepare still in flight leaves its own session when it lands (the watch is closed by now),
    // so a decline never waits for it.
    // The watch was just taken (not claimed, not ended elsewhere), so its session is the kit's to leave.
    await leaveSession(watch.session, watch.call.getSessionId());
    watch.session = null;
  }

  private async endCall(sessionId: string, status: 'rejected' | 'busy'): Promise<{ error?: unknown } | undefined> {
    const sdk = ringingSDK(await getCometChatCalls());
    if (!sdk) return { error: kitError('CALLS_SDK_UNAVAILABLE', 'Ringing calls need Calls SDK 5.1 or later.') };
    try {
      const result = await sdk.endCall(sessionId, status);
      if (result?.error) CometChatLogger.error('RingingCalleeService', `endCall(${status}) failed:`, result.error);
      return result;
    } catch (error) {
      CometChatLogger.error('RingingCalleeService', `endCall(${status}) threw:`, error);
      return { error };
    }
  }
}

