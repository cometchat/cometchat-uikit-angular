/**
 * Keeps track of the Calls SDK sessions the ringing flow prepared, so a new call never prepares
 * while the last one is still closing.
 *
 * A prepared session closes some time after it is left: the Calls SDK reports that with
 * `onConnectionClosed`. A call placed or answered within moments of the last one used to reuse the
 * old prepare (and fail with `SESSION_ALREADY_PREPARED`, or join the room being torn down). So every
 * session is tracked from the moment the flow gets it, marked released when the flow lets go of it
 * (it was left, or the call ended), and the next prepare waits for the released ones to report that
 * they closed, for at most {@link SESSION_CLOSE_WAIT_MS}.
 *
 * @internal
 */
import { CometChatUIKitCalls } from '../CometChatCalls';
import type { RingingSession } from './call-store.service';

/** The longest a new prepare waits for the previous session to report that it closed. */
export const SESSION_CLOSE_WAIT_MS = 5_000;

interface TrackedSession {
  released: boolean;
  closed: Promise<void>;
  stopListening: (() => void) | undefined;
}

const tracked = new Map<RingingSession, TrackedSession>();

/** How long a ringing-flow call's session id is remembered as the flow's own. */
const REMEMBER_RINGING_SESSION_MS = 10 * 60_000;

/** Sessions of the ringing-flow calls this tab placed or rang for, and when. */
const ringingSessionIds = new Map<string, number>();

/**
 * Starts tracking `session` until it reports `onConnectionClosed`. Tracking a session twice, or one
 * that is not there, does nothing.
 */
export function trackSession(session: RingingSession | null | undefined): void {
  if (!session || tracked.has(session)) return;
  let resolveClosed!: () => void;
  const closed = new Promise<void>(resolve => {
    resolveClosed = resolve;
  });
  const entry: TrackedSession = { released: false, closed, stopListening: undefined };
  tracked.set(session, entry);
  entry.stopListening = session.addEventListener('onConnectionClosed', () => {
    entry.stopListening?.();
    tracked.delete(session);
    resolveClosed();
  });
}

/**
 * Marks `session` as let go of, so the next prepare waits for it to close. A session the flow is
 * still using (an answered, joined call) is not released until its call ends.
 */
export function releaseSession(session: RingingSession | null | undefined): void {
  if (!session) return;
  const entry = tracked.get(session);
  if (entry) entry.released = true;
}

/** Whether a released session is still waiting to report that it closed. */
export function hasClosingSessions(): boolean {
  return [...tracked.values()].some(entry => entry.released);
}

/**
 * Resolves once every released session has closed, or after `timeoutMs`, whichever is first. With
 * none closing it resolves at once, so an ordinary call is not delayed. A session still not closed
 * at the timeout is forgotten, so one that never reports it delays one call, not every call after.
 */
export async function waitForClosingSessions(timeoutMs: number = SESSION_CLOSE_WAIT_MS): Promise<void> {
  const closing = [...tracked.entries()].filter(([, entry]) => entry.released);
  if (closing.length === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const timeout = new Promise<void>(resolve => {
    timer = setTimeout(() => {
      timedOut = true;
      resolve();
    }, timeoutMs);
  });
  try {
    await Promise.race([Promise.all(closing.map(([, entry]) => entry.closed)), timeout]);
  } finally {
    clearTimeout(timer);
  }
  if (!timedOut) return;
  for (const [session, entry] of closing) {
    if (tracked.get(session) !== entry) continue;
    entry.stopListening?.();
    tracked.delete(session);
  }
}

/** Forgets every tracked session. For tests and for a logout, which ends all calls. */
export function resetTrackedSessions(): void {
  tracked.forEach(entry => entry.stopListening?.());
  tracked.clear();
  ringingSessionIds.clear();
}

// ==================== Whose session is live ====================

/** Notes a ringing-flow call placed or ringing here, so its live session is not taken for a direct one. */
export function trackRingingSessionId(sessionId: string | null | undefined): void {
  if (!sessionId) return;
  const now = Date.now();
  for (const [id, at] of ringingSessionIds) {
    if (now - at >= REMEMBER_RINGING_SESSION_MS) ringingSessionIds.delete(id);
  }
  ringingSessionIds.set(sessionId, now);
}

/** Whether `sessionId` is a ringing-flow call placed or ringing here. */
export function isRingingSessionId(sessionId: string | null | undefined): boolean {
  return !!sessionId && ringingSessionIds.has(sessionId);
}

/**
 * Whether the Calls SDK has a live session that is not one of the ringing flow's: one an app (or
 * the kit's own meeting screen) joined directly. A call that rings here then finds the user busy.
 * A ringing-flow call's own session does not count: it stays live for a moment after its call
 * ended, and a call placed again at once would be answered busy.
 */
export function hasDirectSession(): boolean {
  const sdk = CometChatUIKitCalls as { getActiveSession?: () => RingingSession | null } | null | undefined;
  const active = typeof sdk?.getActiveSession === 'function' ? sdk.getActiveSession() : null;
  return !!active && active.isSessionActive?.() !== false && !isRingingSessionId(active.sessionId);
}
