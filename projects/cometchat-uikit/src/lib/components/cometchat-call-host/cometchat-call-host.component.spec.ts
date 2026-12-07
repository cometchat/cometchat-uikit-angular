/**
 * CometChatCallHostComponent tests: it draws the call's outgoing and ongoing screens from the call
 * store, so they outlive the button that placed the call.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Component, EventEmitter, Input, Output, TemplateRef } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatCallHostComponent } from './cometchat-call-host.component';
import { TranslatePipe } from '../../resources/CometChatLocalize/translate.pipe';
import { CallStoreService } from '../../services/call-store.service';
import { CallButtonsService } from '../../services/call-buttons.service';
import { CallWorkflow } from '../../Enums/Enums';
import { CometChatCallEvents } from '../../events/CometChatCallEvents';

@Component({
  selector: 'cometchat-outgoing-call',
  standalone: true,
  imports: [NgTemplateOutlet],
  template: '<button class="cancel" (click)="callCanceled.emit()">Cancel</button><ng-container *ngTemplateOutlet="subtitleView"></ng-container>',
})
class StubOutgoing {
  @Input() call: CometChat.Call | null = null;
  @Input() disableSoundForCalls = false;
  @Input() customSoundForCalls = '';
  @Input() subtitleView: TemplateRef<unknown> | null = null;
  @Output() callCanceled = new EventEmitter<void>();
}

@Component({ selector: 'cometchat-ongoing-call', standalone: true, template: '' })
class StubOngoing {
  @Input() sessionID = '';
  @Input() callWorkflow = '';
  @Input() callSettingsBuilder: unknown = null;
  @Input() isAudioOnly = false;
  @Input() onError: unknown = null;
}

@Component({ selector: 'cometchat-prepared-call', standalone: true, template: '' })
class StubPrepared {
  @Input() session: unknown = null;
  @Input() call: CometChat.Call | null = null;
  @Input() onError: unknown = null;
  @Input() onCallEnded: unknown = null;
}

function theCall(type = 'video'): CometChat.Call {
  return { getSessionId: () => 's1', getType: () => type } as unknown as CometChat.Call;
}

describe('CometChatCallHostComponent', () => {
  let fixture: ComponentFixture<CometChatCallHostComponent>;
  let store: CallStoreService;
  const callButtons = { initialize: vi.fn(), cancelPlacedCall: vi.fn().mockResolvedValue(undefined) };

  const el = () => fixture.nativeElement as HTMLElement;
  const has = (selector: string) => !!el().querySelector(selector);
  const stub = <T>(type: new () => T): T =>
    fixture.debugElement.query(By.directive(type)).componentInstance as T;
  const flush = () => {
    TestBed.tick();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    TestBed.resetTestingModule();
    vi.clearAllMocks();
    // The real screens are covered by their own specs; stubs with the same selectors and inputs
    // show which one the host draws and what it hands them, through the host's real template.
    TestBed.overrideComponent(CometChatCallHostComponent, {
      set: { imports: [StubOutgoing, StubOngoing, StubPrepared, TranslatePipe] },
    });
    await TestBed.configureTestingModule({
      imports: [CometChatCallHostComponent],
      providers: [{ provide: CallButtonsService, useValue: callButtons }],
    }).compileComponents();
    store = TestBed.inject(CallStoreService);
    fixture = TestBed.createComponent(CometChatCallHostComponent);
    fixture.detectChanges();
  });

  it('is the screens\' host while it is mounted, and not after', () => {
    expect(store.hasHost()).toBe(true);
    fixture.destroy();
    expect(store.hasHost()).toBe(false);
  });

  it('turns the call buttons\' listeners on, since the button that placed the call may be gone', () => {
    expect(callButtons.initialize).toHaveBeenCalled();
  });

  it('draws nothing with no call', () => {
    expect(has('.outgoing')).toBe(false);
    expect(has('cometchat-ongoing-call')).toBe(false);
  });

  it('draws the outgoing screen for a ringing call, with the placing button\'s sound options', () => {
    store.outgoingCallPlaced({ call: theCall(), owner: 'b1', screenOptions: { disableSoundForCalls: true } });
    flush();
    expect(has('cometchat-outgoing-call')).toBe(true);
    expect(stub(StubOutgoing).disableSoundForCalls).toBe(true);
    expect(stub(StubOutgoing).call).toBeTruthy();
  });

  it('says "Ringing..." on the outgoing screen once the callee\'s device rings a ringing-flow call', () => {
    store.outgoingCallPlaced({ call: theCall(), owner: 'b1', screenOptions: {}, flow: 'ringing' });
    flush();
    expect(stub(StubOutgoing).subtitleView).toBeNull();
    store.outgoingCallRinging(store.activeCall()!.getSessionId());
    flush();
    expect(stub(StubOutgoing).subtitleView).toBeTruthy();
    expect(el().querySelector('.cometchat-outgoing-call__subtitle')?.textContent).toContain('Ringing...');
  });

  it('uses the placing button\'s own call sound for the outgoing screen', () => {
    store.outgoingCallPlaced({ call: theCall(), owner: 'b1', screenOptions: { customSoundForCalls: 'ring.mp3' } });
    flush();
    expect(stub(StubOutgoing).customSoundForCalls).toBe('ring.mp3');
  });

  it('keeps a ringing call when a call ends that is not an ongoing one', () => {
    store.outgoingCallPlaced({ call: theCall(), owner: 'b1', screenOptions: {} });
    CometChatCallEvents.ccCallEnded.next(theCall());
    flush();
    expect(store.showOutgoingCallScreen()).toBe(true);
  });

  it('swaps the outgoing screen for the ongoing one when the call is answered', () => {
    store.outgoingCallPlaced({ call: theCall('audio'), owner: 'b1', screenOptions: {} });
    flush();
    store.outgoingCallAccepted('s1');
    flush();
    expect(has('cometchat-outgoing-call')).toBe(false);
    expect(has('cometchat-ongoing-call')).toBe(true);
    expect(stub(StubOngoing).isAudioOnly).toBe(true);
    expect(stub(StubOngoing).sessionID).toBe('s1');
    expect(stub(StubOngoing).callWorkflow).toBe(CallWorkflow.defaultCalling);
  });

  it('draws the prepared screen for an answered ringing-flow call', () => {
    const session = { join: vi.fn(), leave: vi.fn(), addEventListener: vi.fn() };
    store.incomingCallAnswered({ call: theCall(), session, owner: 'incoming-call', screenOptions: {} });
    flush();
    expect(has('cometchat-prepared-call')).toBe(true);
    expect(has('cometchat-ongoing-call')).toBe(false);
    expect(stub(StubPrepared).session).toBe(session);
  });

  it('draws the ongoing screen for a group call the moment it starts', () => {
    store.groupCallStarted({ sessionId: 'guid', isGroupAudioCall: false, owner: 'b1', screenOptions: {} });
    flush();
    expect(has('cometchat-ongoing-call')).toBe(true);
    expect(stub(StubOngoing).callWorkflow).toBe(CallWorkflow.directCalling);
  });

  it('keeps drawing when the placing button is gone (nothing but the store holds the call)', () => {
    store.outgoingCallPlaced({ call: theCall(), owner: 'destroyed-button', screenOptions: {} });
    flush();
    expect(has('cometchat-outgoing-call')).toBe(true);
  });

  it('cancels through the call buttons service, with the placing button\'s error callback', () => {
    const onError = vi.fn();
    store.outgoingCallPlaced({ call: theCall(), owner: 'b1', screenOptions: { onError } });
    flush();
    (el().querySelector('.cancel') as HTMLElement).click();
    expect(callButtons.cancelPlacedCall).toHaveBeenCalledWith(onError);
  });

  it('clears an ongoing call when it ends, even with no button to hear it', () => {
    store.groupCallStarted({ sessionId: 'guid', isGroupAudioCall: false, owner: 'b1', screenOptions: {} });
    CometChatCallEvents.ccCallEnded.next(theCall());
    flush();
    expect(store.inProgress()).toBe(false);
    expect(has('cometchat-ongoing-call')).toBe(false);
  });
});
