/**
 * CometChatCallButtons and the call host: the buttons draw the call screens themselves, as before,
 * unless an app-level call host draws them; they never draw a call answered from the incoming card.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatCallButtonsComponent } from './cometchat-call-buttons.component';
import { CallStoreService } from '../../services/call-store.service';
import { CallButtonsService } from '../../services/call-buttons.service';
import { installRingingApp, removeRingingApp } from '../../testing/ringing-fakes';

function theCall(): CometChat.Call {
  return { getSessionId: () => 's1', getType: () => 'audio' } as unknown as CometChat.Call;
}

describe('CometChatCallButtonsComponent with the call host', () => {
  let fixture: ComponentFixture<CometChatCallButtonsComponent>;
  let component: CometChatCallButtonsComponent;
  let store: CallStoreService;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    vi.spyOn(CometChat, 'getLoggedinUser').mockResolvedValue(null);
    await TestBed.configureTestingModule({ imports: [CometChatCallButtonsComponent] }).compileComponents();
    store = TestBed.inject(CallStoreService);
    fixture = TestBed.createComponent(CometChatCallButtonsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('draws the outgoing screen itself when there is no host', () => {
    store.outgoingCallPlaced({ call: theCall(), owner: 'b1', screenOptions: {} });
    expect(component.showOutgoingCall()).toBe(true);
  });

  it('leaves the outgoing screen to the host once one is mounted', () => {
    store.outgoingCallPlaced({ call: theCall(), owner: 'b1', screenOptions: {} });
    const unregister = store.registerHost();
    expect(component.showOutgoingCall()).toBe(false);
    unregister();
    expect(component.showOutgoingCall()).toBe(true);
  });

  it('draws the ongoing screen itself when there is no host, and not with one', () => {
    store.groupCallStarted({ sessionId: 'guid', isGroupAudioCall: false, owner: 'b1', screenOptions: {} });
    expect(component.showOngoingCall()).toBe(true);
    const unregister = store.registerHost();
    expect(component.showOngoingCall()).toBe(false);
    unregister();
  });

  it('draws the prepared session of an answered outgoing ringing call', () => {
    const session = { join: vi.fn(), leave: vi.fn(), addEventListener: vi.fn() };
    store.outgoingCallPlaced({ call: theCall(), owner: 'b1', screenOptions: {}, flow: 'ringing', session });
    store.outgoingCallAccepted('s1');
    expect(component.showOngoingCall()).toBe(true);
    expect(component.preparedSession()).toBe(session);
  });

  it('does not draw a call that was answered from the incoming call card', () => {
    const session = { join: vi.fn(), leave: vi.fn(), addEventListener: vi.fn() };
    store.incomingCallAnswered({ call: theCall(), session, owner: 'incoming-call', screenOptions: {} });
    expect(component.showOngoingCall()).toBe(false);
  });

  it('does not draw a call placed from the call logs, which draw their own', () => {
    store.outgoingCallPlaced({ call: theCall(), owner: 'call-logs-1', screenOptions: {}, flow: 'ringing' });
    expect(component.showOutgoingCall()).toBe(false);
    store.outgoingCallAccepted('s1');
    expect(component.showOngoingCall()).toBe(false);
  });

  it('is disabled while any call is in the store', () => {
    installRingingApp();
    try {
      expect(component.isDisabled()).toBe(false);
      store.ringingCallPlacing('another-button', {});
      expect(component.isDisabled()).toBe(true);
    } finally {
      removeRingingApp();
    }
  });

  describe('destroyed while its call is on', () => {
    let end: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      end = vi.spyOn(TestBed.inject(CallButtonsService), 'endCallWithoutScreens').mockResolvedValue();
      store.outgoingCallPlaced({ call: theCall(), owner: 'b1', screenOptions: {}, flow: 'ringing' });
    });

    it('ends the call without a host, since its screens go with it', () => {
      fixture.destroy();
      expect(end).toHaveBeenCalledTimes(1);
    });

    it('leaves the call to the host that draws it', () => {
      store.registerHost();
      fixture.destroy();
      expect(end).not.toHaveBeenCalled();
    });

    it('leaves the call to other call buttons that still draw it, and ends it with the last', () => {
      const other = TestBed.createComponent(CometChatCallButtonsComponent);
      other.detectChanges();
      fixture.destroy();
      expect(end).not.toHaveBeenCalled();
      other.destroy();
      expect(end).toHaveBeenCalledTimes(1);
    });

    it('does not count call buttons that leave the screens to the app', () => {
      const hidden = TestBed.createComponent(CometChatCallButtonsComponent);
      hidden.componentInstance.hideOverlays = true;
      hidden.detectChanges();
      fixture.destroy();
      expect(end).toHaveBeenCalledTimes(1);
      hidden.destroy();
      expect(end).toHaveBeenCalledTimes(1);
    });

    it('leaves a call placed from the call logs alone', () => {
      store.outgoingCallPlaced({ call: theCall(), owner: 'call-logs-1', screenOptions: {}, flow: 'ringing' });
      fixture.destroy();
      expect(end).not.toHaveBeenCalled();
    });
  });

  it('is disabled by a group meeting in the store too', () => {
    store.groupCallStarted({ sessionId: 'guid', isGroupAudioCall: false, owner: 'b1', screenOptions: {} });
    expect(component.isDisabled()).toBe(true);
  });
});
