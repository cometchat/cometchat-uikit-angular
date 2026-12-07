/**
 * CallStoreService tests: the one call this tab places, rings or runs.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import {
  CallStoreService,
  injectCallStore,
  isCallInProgress,
  noPlacedCall,
  storeField,
} from './call-store.service';

function call(sessionId = 's1'): CometChat.Call {
  return { getSessionId: () => sessionId } as unknown as CometChat.Call;
}

describe('CallStoreService', () => {
  let store: CallStoreService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    store = TestBed.inject(CallStoreService);
  });

  it('starts with no call, so nothing is in progress', () => {
    expect(store.getState()).toBe(noPlacedCall);
    expect(store.inProgress()).toBe(false);
    expect(store.hasHost()).toBe(false);
  });

  it('is one store for every consumer', () => {
    expect(TestBed.inject(CallStoreService)).toBe(store);
  });

  it('counts a ringing request that is still out as a call in progress, so a second click is refused', () => {
    store.ringingCallPlacing('b1', {});
    expect(store.inProgress()).toBe(true);
    expect(store.flow()).toBe('ringing');
    expect(store.activeCall()).toBeNull();
    expect(store.showOutgoingCallScreen()).toBe(false);
  });

  it('shows the outgoing screen for a placed call', () => {
    const placed = call();
    store.outgoingCallPlaced({ call: placed, owner: 'b1', screenOptions: { disableSoundForCalls: true } });
    expect(store.activeCall()).toBe(placed);
    expect(store.showOutgoingCallScreen()).toBe(true);
    expect(store.flow()).toBe('legacy');
    expect(store.direction()).toBe('outgoing');
    expect(store.screenOptions().disableSoundForCalls).toBe(true);
  });

  it('keeps a prepared session with a ringing-flow call', () => {
    const session = { join: vi.fn(), leave: vi.fn(), addEventListener: vi.fn() };
    store.outgoingCallPlaced({ call: call(), owner: 'b1', screenOptions: {}, flow: 'ringing', session });
    expect(store.session()).toBe(session);
    expect(store.flow()).toBe('ringing');
  });

  it('moves a placed call to the ongoing screen when it is answered, once', () => {
    store.outgoingCallPlaced({ call: call('s1'), owner: 'b1', screenOptions: {} });
    store.outgoingCallAccepted('s1');
    expect(store.showOutgoingCallScreen()).toBe(false);
    expect(store.showOngoingCall()).toBe(true);
    expect(store.callSessionId()).toBe('s1');
    // A second answer (every tab's listener hears it) changes nothing.
    const after = store.getState();
    store.outgoingCallAccepted('other');
    expect(store.getState()).toBe(after);
  });

  it("notes the callee's device ringing once, for the call still ringing out", () => {
    store.outgoingCallPlaced({ call: call('s1'), owner: 'b1', screenOptions: {}, flow: 'ringing' });
    expect(store.calleeRinging()).toBe(false);
    store.outgoingCallRinging('other');
    expect(store.calleeRinging()).toBe(false);
    store.outgoingCallRinging('s1');
    expect(store.calleeRinging()).toBe(true);
    // Every tab of the callee prepares the session: the second one changes nothing.
    const after = store.getState();
    store.outgoingCallRinging('s1');
    expect(store.getState()).toBe(after);
    // Answered: the ongoing screen, then no call, start over.
    store.outgoingCallAccepted('s1');
    store.reset();
    expect(store.calleeRinging()).toBe(false);
  });

  it("ignores the callee's device ringing when there is no outgoing screen", () => {
    store.outgoingCallRinging('s1');
    expect(store.inProgress()).toBe(false);
  });

  it('ignores an answer when there is no outgoing screen', () => {
    store.outgoingCallAccepted('s1');
    expect(store.inProgress()).toBe(false);
  });

  it('runs a group call in the ongoing screen at once', () => {
    store.groupCallStarted({ sessionId: 'guid', isGroupAudioCall: true, owner: 'b1', screenOptions: {} });
    expect(store.showOngoingCall()).toBe(true);
    expect(store.isDirectCalling()).toBe(true);
    expect(store.isGroupAudioCall()).toBe(true);
    expect(store.callSessionId()).toBe('guid');
  });

  it('runs a joined group meeting in the ongoing screen, as a direct call', () => {
    store.meetingJoined('guid', true, 'b1', { onError: undefined });
    const state = store.getState();
    expect(state.showOngoingCall).toBe(true);
    expect(state.callSessionId).toBe('guid');
    expect(state.isDirectCalling).toBe(true);
    expect(state.isGroupAudioCall).toBe(true);
    expect(state.owner).toBe('b1');
    expect(store.inProgress()).toBe(true);
  });

  it('holds an answered incoming ringing call with its prepared session', () => {
    const session = { join: vi.fn(), leave: vi.fn(), addEventListener: vi.fn() };
    const incoming = call('in-1');
    store.incomingCallAnswered({ call: incoming, session, owner: 'incoming-call', screenOptions: {} });
    expect(store.direction()).toBe('incoming');
    expect(store.flow()).toBe('ringing');
    expect(store.showOngoingCall()).toBe(true);
    expect(store.callSessionId()).toBe('in-1');
    expect(store.session()).toBe(session);
    expect(store.activeCall()).toBe(incoming);
  });

  it('goes back to no call on reset, and reset with no call changes nothing', () => {
    store.reset();
    expect(store.getState()).toBe(noPlacedCall);
    store.outgoingCallPlaced({ call: call(), owner: 'b1', screenOptions: {} });
    store.reset();
    expect(store.getState()).toBe(noPlacedCall);
    expect(store.inProgress()).toBe(false);
  });

  it('notifies subscribers synchronously on every change, and stops after unsubscribe', () => {
    const seen: boolean[] = [];
    const unsubscribe = store.subscribe(() => seen.push(store.inProgress()));
    store.ringingCallPlacing('b1', {});
    store.reset();
    unsubscribe();
    store.ringingCallPlacing('b1', {});
    expect(seen).toEqual([true, false]);
  });

  it('lets a subscriber unsubscribe while being notified without skipping the next one', () => {
    const calls: string[] = [];
    const first = store.subscribe(() => {
      calls.push('first');
      first();
    });
    store.subscribe(() => calls.push('second'));
    store.ringingCallPlacing('b1', {});
    expect(calls).toEqual(['first', 'second']);
  });

  it('counts mounted hosts', () => {
    const a = store.registerHost();
    const b = store.registerHost();
    expect(store.hasHost()).toBe(true);
    a();
    a();
    expect(store.hasHost()).toBe(true);
    b();
    expect(store.hasHost()).toBe(false);
  });

  describe('isCallInProgress', () => {
    it('is true for any call-shaped state, owner or not', () => {
      expect(isCallInProgress(noPlacedCall)).toBe(false);
      expect(isCallInProgress({ ...noPlacedCall, owner: 'x' })).toBe(true);
      expect(isCallInProgress({ ...noPlacedCall, showOngoingCall: true })).toBe(true);
      expect(isCallInProgress({ ...noPlacedCall, showOutgoingCallScreen: true })).toBe(true);
      expect(isCallInProgress({ ...noPlacedCall, activeCall: call() })).toBe(true);
    });
  });

  describe('storeField', () => {
    it('reads and writes one field of the store', () => {
      const field = storeField(store, 'callSessionId');
      expect(field()).toBe('');
      field.set('abc');
      expect(store.callSessionId()).toBe('abc');
      field.update(value => value + 'd');
      expect(field()).toBe('abcd');
      expect(field.asReadonly()()).toBe('abcd');
    });
  });

  describe('injectCallStore', () => {
    it('gives the app store inside an injection context', () => {
      expect(TestBed.runInInjectionContext(() => injectCallStore())).toBe(store);
    });

    it('gives a store of its own outside one', () => {
      const a = injectCallStore();
      const b = injectCallStore();
      expect(a).not.toBe(store);
      expect(a).not.toBe(b);
    });
  });
});
