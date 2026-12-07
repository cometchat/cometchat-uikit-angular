/**
 * A direct join (`joinSession`) while the Calls SDK holds a prepared session is refused with
 * `SESSION_ALREADY_PREPARED`. On the ringing flow that happens when an app's own `onAccept` joins
 * the call it was handed, or when the user joins a group call from its message while a call rings.
 *
 * @internal
 */
import type { Injector } from '@angular/core';
import { CometChatUIKitCalls } from '../CometChatCalls';
import { CallStoreService, type RingingSession } from './call-store.service';
import { IncomingCallService } from './incoming-call.service';
import { RingingCalleeService } from './ringing-callee.service';
import { RingingCallService, leaveSession } from './ringing-call.service';
import { waitForClosingSessions } from './ringing-sessions';

/** The error a direct join gets while a session is prepared. */
export const SESSION_ALREADY_PREPARED = 'SESSION_ALREADY_PREPARED';

/** Whether a join's result says a prepared session is in the way. */
export function isAlreadyPrepared(result: unknown): boolean {
  const error = (result as { error?: { name?: unknown; code?: unknown } | null } | null | undefined)?.error;
  return error?.name === SESSION_ALREADY_PREPARED || error?.code === SESSION_ALREADY_PREPARED;
}

/**
 * Make way for joining `sessionId` directly. Resolves with the prepared session to join instead
 * when it is that call's, or null once another call's prepare is gone: the user chose this call, so
 * the call ringing here stops (an outgoing one is cancelled, an incoming one only stops ringing
 * here).
 */
export async function makeWayForJoin(sessionId: string, injector: Injector): Promise<RingingSession | null> {
  const sdk = CometChatUIKitCalls as { getActiveSession?: () => RingingSession | null } | null | undefined;
  const active = typeof sdk?.getActiveSession === 'function' ? sdk.getActiveSession() : null;
  if (!active || active.isSessionActive?.() === false) return null;
  if (active.sessionId === sessionId) return active;

  const placed = injector.get(CallStoreService).getState();
  const incoming = injector.get(IncomingCallService);
  const ringing = incoming.incomingCall();
  if (placed.flow === 'ringing' && placed.showOutgoingCallScreen) {
    await injector.get(RingingCallService).endRingingCall('cancelled');
  } else if (ringing && incoming.isRingingCall(ringing)) {
    // Stops ringing here and leaves the session it prepared; nobody is told, since the user's other
    // devices may still answer.
    incoming.stopIncomingSound();
    incoming.setIncomingCall(null);
    await injector.get(RingingCalleeService).dismiss(ringing);
  } else {
    await leaveSession(active, active.sessionId ?? '');
  }
  await waitForClosingSessions();
  return null;
}
