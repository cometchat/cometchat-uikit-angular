/**
 * What the ringing flow shares across the app and across browser tabs, outside any one service:
 * ending calls on logout, and telling the user's other tabs that a ring was answered or declined.
 *
 * @internal
 */

/** The longest a logout waits for ringing and joined calls to end. */
export const LOGOUT_CALL_WAIT_MS = 3_000;

type LogoutHandler = () => Promise<void> | void;

const logoutHandlers = new Set<LogoutHandler>();

/**
 * Registers what ends a call on logout. The handlers run together before the Chat SDK logs out,
 * while the user can still cancel or leave. Returns the function that unregisters it.
 */
export function onRingingLogout(handler: LogoutHandler): () => void {
  logoutHandlers.add(handler);
  return () => {
    logoutHandlers.delete(handler);
  };
}

/**
 * Runs the logout handlers: a ringing call is cancelled (or declined), a joined one is left. Never
 * rejects, and returns after at most `timeoutMs` even if a handler is still working, so a slow
 * network can't keep the user from logging out.
 */
export async function endRingingCallsForLogout(timeoutMs: number = LOGOUT_CALL_WAIT_MS): Promise<void> {
  if (logoutHandlers.size === 0) return;
  const running = [...logoutHandlers].map(async handler => {
    try {
      await handler();
    } catch {
      // Logging out matters more than ending the call cleanly.
    }
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>(resolve => {
    timer = setTimeout(resolve, timeoutMs);
  });
  try {
    await Promise.race([Promise.all(running), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// ==================== Other tabs ====================

/** How a ring ended in one tab. */
export type RingEndKind = 'answered' | 'declined';

interface RingEndMessage {
  kind: RingEndKind;
  sessionId: string;
  tab: string;
}

/** This tab's id, so a tab ignores its own messages. */
const TAB_ID = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function channelFor(userId: string, appId: string): BroadcastChannel | null {
  if (typeof BroadcastChannel !== 'function') return null;
  try {
    return new BroadcastChannel(`cometchat-ringing:${appId}:${userId}`);
  } catch {
    return null;
  }
}

/**
 * Tells the user's other tabs that this tab answered or declined the ring for `sessionId`, so they
 * stop ringing. Does nothing where `BroadcastChannel` is missing.
 */
export function announceRingEnd(kind: RingEndKind, sessionId: string, userId: string, appId: string): void {
  const channel = channelFor(userId, appId);
  if (!channel) return;
  try {
    const message: RingEndMessage = { kind, sessionId, tab: TAB_ID };
    channel.postMessage(message);
  } catch {
    // Not delivered: the other tabs still stop when the call's status says so.
  } finally {
    channel.close();
  }
}

/**
 * Calls `onEnded` when another tab of this user answers or declines the ring for `sessionId`.
 * Returns the function that stops listening, which is a no-op where `BroadcastChannel` is missing.
 */
export function listenForRingEnd(
  sessionId: string,
  userId: string,
  appId: string,
  onEnded: (kind: RingEndKind) => void
): () => void {
  const channel = channelFor(userId, appId);
  if (!channel) return () => undefined;
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const message = event.data as Partial<RingEndMessage> | null;
    if (!message || message.tab === TAB_ID || message.sessionId !== sessionId) return;
    if (message.kind === 'answered' || message.kind === 'declined') onEnded(message.kind);
  };
  return () => {
    channel.onmessage = null;
    channel.close();
  };
}
