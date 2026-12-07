/**
 * Fakes for the Calls SDK 5.1 ringing flow's unit tests: a Calls SDK with the ringing methods, the
 * prepared session it hands out, and the call-status endpoint the flow polls.
 *
 * @module testing/ringing-fakes
 */
import { vi, type Mock } from 'vitest';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatUIKit } from '../cometchat-uikit';
import { UIKitSettingsBuilder } from '../UIKitSettings';
import { _setCallsSDKForTesting } from '../CometChatCalls';
import { resetTrackedSessions } from '../services/ringing-sessions';

type Listener = (...args: unknown[]) => void;

export interface FakeSession {
  session: {
    join: Mock;
    leave: Mock;
    isSessionActive: Mock;
    addEventListener: Mock;
    /** What the Calls SDK's one session object describes now; settable to re-point it. */
    sessionId?: string;
  };
  emit(event: string, ...args: unknown[]): void;
  listenerCount(event: string): number;
  setActive(value: boolean): void;
}

/** A prepared `CallSession`, with a way to fire its events. */
export function createFakeSession(
  options: { joinResult?: unknown; active?: boolean; sessionId?: string } = {}
): FakeSession {
  const listeners = new Map<string, Set<Listener>>();
  let active = options.active ?? true;
  const session: FakeSession['session'] = {
    ...(options.sessionId === undefined ? {} : { sessionId: options.sessionId }),
    join: vi.fn().mockResolvedValue(options.joinResult),
    leave: vi.fn().mockImplementation(async () => {
      active = false;
    }),
    isSessionActive: vi.fn(() => active),
    addEventListener: vi.fn((event: string, listener: Listener) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(listener);
      return () => {
        listeners.get(event)?.delete(listener);
      };
    }),
  };
  return {
    session,
    emit(event: string, ...args: unknown[]) {
      [...(listeners.get(event) ?? [])].forEach(listener => listener(...args));
    },
    listenerCount(event: string) {
      return listeners.get(event)?.size ?? 0;
    },
    setActive(value: boolean) {
      active = value;
    },
  };
}

export interface FakeSdkOptions {
  sessions?: FakeSession[];
  initiated?: Record<string, unknown>;
  authToken?: string | null;
}

export interface FakeCallsSdk {
  initiateCall: Mock;
  connect: Mock;
  endCall: Mock;
  getUserAuthToken: Mock;
  getLoggedInUser: Mock;
  logout: Mock;
  init: Mock;
  loginWithAuthToken: Mock;
}

/** A Calls SDK with `initiateCall`, `connect` and `endCall`, installed as the kit's Calls SDK. */
export function installFakeCallsSdk(options: FakeSdkOptions = {}): { sdk: FakeCallsSdk; sessions: FakeSession[] } {
  // Sessions a test left closing must not make this test's first prepare wait.
  resetTrackedSessions();
  const prepared = options.sessions ?? [createFakeSession()];
  let next = 0;
  const sdk = {
    initiateCall: vi.fn(async (receiver: string, opts: { type?: string }) => ({
      data: {
        sessionId: 'sess-1',
        messageId: '77',
        conversationId: `me_user_${receiver}`,
        sender: 'me',
        receiver,
        receiverType: 'user',
        type: opts?.type ?? 'video',
        status: 'initiated',
        initiatedAt: Math.floor(Date.now() / 1000),
        session: prepared[Math.min(next++, prepared.length - 1)].session,
        ...options.initiated,
      },
      error: null,
    })),
    connect: vi.fn(async () => prepared[Math.min(next++, prepared.length - 1)].session),
    endCall: vi.fn(async () => ({ data: undefined, error: null })),
    getUserAuthToken: vi.fn(() => (options.authToken === undefined ? 'calls-token' : options.authToken)),
    getLoggedInUser: vi.fn(() => ({ uid: 'me' })),
    logout: vi.fn(async () => 'Logout successful'),
    init: vi.fn(async () => ({ success: true, error: null })),
    loginWithAuthToken: vi.fn(async () => ({})),
  };
  _setCallsSDKForTesting(sdk);
  return { sdk, sessions: prepared };
}

/**
 * Makes the next `initiateCall` wait until `land()` is called, so a test can change things while
 * the request is out. It then answers as it always does.
 */
export function holdNextInitiateCall(sdk: FakeCallsSdk): { land: () => void } {
  const original = sdk.initiateCall.getMockImplementation() as (...args: unknown[]) => Promise<unknown>;
  let land: () => void = () => undefined;
  const gate = new Promise<void>(resolve => {
    land = resolve;
  });
  sdk.initiateCall.mockImplementationOnce(async (...args: unknown[]) => {
    await gate;
    return original(...args);
  });
  return { land };
}

/** Lets the awaits of a call being placed run, up to the request going out. */
export async function letRequestGoOut(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

export function removeFakeCallsSdk(): void {
  resetTrackedSessions();
  _setCallsSDKForTesting(null);
}

/** The settings and logged-in user of the app the flow runs in. */
export function installRingingApp(options: { host?: string } = {}) {
  const builder = new UIKitSettingsBuilder().setAppId('app1').setRegion('us').setCallingEnabled(true);
  if (options.host) builder.setCallAppSettings({ appId: 'app1', region: 'us', host: options.host });
  CometChatUIKit.uiKitSettings = builder.build();
  const me = new CometChat.User('me');
  me.setName('Me');
  me.setAuthToken('chat-token');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (CometChatUIKit as any)._loggedInUser.next(me);
  return me;
}

export function removeRingingApp(): void {
  CometChatUIKit.uiKitSettings = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (CometChatUIKit as any)._loggedInUser.next(null);
}

/**
 * Stubs `fetch` as the call-status endpoint. `status` is what the next reads return (a function
 * can vary it per read); `null` makes the endpoint fail.
 */
export function stubCallStatus(initial: string | null | (() => string | null) = 'initiated'): {
  fetch: Mock;
  set(value: string | null | (() => string | null)): void;
} {
  let status = initial;
  const fetchMock = vi.fn(async () => {
    const value = typeof status === 'function' ? status() : status;
    if (value === null) return { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => ({ data: [{ status: value }] }) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    fetch: fetchMock,
    set(value: string | null | (() => string | null)) {
      status = value;
    },
  };
}

/** A Chat SDK call as the CallListener reports it. */
export function createChatCall(options: {
  sessionId?: string;
  from?: string;
  type?: string;
  receiverType?: string;
  initiatedAt?: number;
  /** Whether Chat API stamped the call as placed on the ringing flow (`ringingFlow: 'v2'`). Default true. */
  ringingFlow?: boolean;
} = {}): CometChat.Call {
  const caller = new CometChat.User(options.from ?? 'caller');
  caller.setName(`Name ${options.from ?? 'caller'}`);
  const call = new CometChat.Call('me', options.type ?? 'video', options.receiverType ?? 'user');
  call.setSessionId(options.sessionId ?? 'in-1');
  call.setSender(caller);
  call.setCallInitiator(caller);
  call.setInitiatedAt(options.initiatedAt ?? Math.floor(Date.now() / 1000));
  if (options.ringingFlow ?? true) stampRingingFlow(call);
  return call;
}

/** Stamps `call` as Chat API does one placed on the ringing flow: `ringingFlow: 'v2'` in the call's data. */
export function stampRingingFlow(call: CometChat.Call): CometChat.Call {
  (call as unknown as { setData(data: object): void }).setData({
    entities: { on: { entity: { data: { ringingFlow: 'v2' } } } },
  });
  return call;
}
