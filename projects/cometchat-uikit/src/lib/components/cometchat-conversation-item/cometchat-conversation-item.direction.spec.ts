/**
 * CometChatConversationItem — the subtitle's text direction (RTL plan NG3.2).
 *
 * The last message carries its own dir (first letter), so an English message reads correctly in a
 * right-to-left list and the other way round. The "Name:" prefix reads in the UI language's
 * direction, with the name isolated when right-to-left text is involved, so the colon stays after
 * it. All-left-to-right text in a left-to-right kit is unchanged.
 *
 * RTL QA: an action preview ("Carol added Layla") reads in the UI language's direction (bug 2);
 * names keep their own direction so a long one is cut at its own end (bug 1); the unread badge
 * is in the locale's digits (bug 4).
 */
vi.mock('@cometchat/calls-sdk-javascript', () => {
  class CallSettingsBuilder {
    enableDefaultLayout() { return this; }
    setIsAudioOnlyCall() { return this; }
    setCallListener() { return this; }
    build() { return {}; }
  }
  class OngoingCallListener {
    constructor(callbacks: unknown) { Object.assign(this as object, { callbacks }); }
  }
  return {
    CometChatCalls: {
      init: vi.fn().mockResolvedValue(true),
      generateToken: vi.fn().mockResolvedValue({ token: 'mock-token' }),
      startSession: vi.fn(),
      endSession: vi.fn(),
      CallSettingsBuilder,
      OngoingCallListener,
    },
  };
});

import { describe, it, expect, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ChangeDetectorRef } from '@angular/core';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatConversationItemComponent } from './cometchat-conversation-item.component';
import { FormatterConfigService } from '../../services/formatter-config.service';
import { HtmlSanitizerService } from '../../services/html-sanitizer.service';
import { CometChatLocalize } from '../../resources/CometChatLocalize/cometchat-localize';
import { setGlobalLayoutDirection } from '../../utils/layout-direction';

function build(): any {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({});
  const formatterConfig = TestBed.inject(FormatterConfigService);
  const sanitizer = TestBed.inject(HtmlSanitizerService);
  formatterConfig.setDefaultFormatters([]);
  const c = TestBed.runInInjectionContext(
    () => new CometChatConversationItemComponent(formatterConfig, sanitizer)
  ) as any;
  c.textFormatters = [];
  return c;
}

function user(uid: string, name: string): CometChat.User {
  const u = new CometChat.User(uid);
  u.setName(name);
  return u;
}

function inGroup(c: any, message: unknown, unread = 0): any {
  c.loggedInUser = user('me', 'Me');
  c.conversation = {
    getConversationWith: () => new CometChat.Group('g1', 'Team', CometChat.GROUP_TYPE.PUBLIC, ''),
    getLastMessage: () => message,
    getUnreadMessageCount: () => unread,
    isPinned: () => 0,
  } as unknown as CometChat.Conversation;
  return c;
}

/** "Carol qartl1 added ليلى عبد الرحمن": the first name is Latin, the sentence is the UI language's. */
function addedAction(): unknown {
  return {
    getId: () => 2,
    getType: () => 'groupMember',
    getCategory: () => 'action',
    getAction: () => 'added',
    getActionBy: () => user('carol', 'Carol qartl1'),
    getActionOn: () => user('layla', 'ليلى عبد الرحمن'),
    getDeletedAt: () => 0,
    getSentAt: () => 1700000000,
    getDeliveredAt: () => 0,
    getReadAt: () => 0,
    getSender: () => user('carol', 'Carol qartl1'),
    getMetadata: () => undefined,
  };
}

function withGroupMessage(c: any, text: string, senderName: string): any {
  const message = {
    getId: () => 1,
    getType: () => 'text',
    getCategory: () => 'message',
    getDeletedAt: () => 0,
    getSentAt: () => 1700000000,
    getDeliveredAt: () => 0,
    getReadAt: () => 0,
    getSender: () => user('them', senderName),
    getText: () => text,
    getMentionedUsers: () => [],
    getMetadata: () => undefined,
  };
  c.loggedInUser = user('me', 'Me');
  c.conversation = {
    getConversationWith: () => new CometChat.Group('g1', 'Team', CometChat.GROUP_TYPE.PUBLIC, ''),
    getLastMessage: () => message,
    getUnreadMessageCount: () => 0,
    isPinned: () => 0,
  } as unknown as CometChat.Conversation;
  return c;
}

describe('CometChatConversationItemComponent — subtitle direction', () => {
  afterEach(() => {
    setGlobalLayoutDirection('auto');
    CometChatLocalize.setCurrentLanguage('en-US');
  });

  it("gives the last message its own direction", () => {
    expect(withGroupMessage(build(), 'Hello how are you?', 'George').subtitleDir).toBe('ltr');
    expect(withGroupMessage(build(), 'مرحبا، كيف حالك؟', 'George').subtitleDir).toBe('rtl');
    // No letters: left to right, as its bubble reads it, so "123 + 456 = 579" isn't reversed in
    // a right-to-left list.
    expect(withGroupMessage(build(), '👍 12', 'George').subtitleDir).toBe('ltr');
  });

  it('leaves an all-left-to-right prefix unchanged', () => {
    expect(withGroupMessage(build(), 'Hello', 'George Alan').senderNamePrefix).toBe('George Alan:');
  });

  it('returns plain text, with no isolation marks, as before RTL support (the template isolates)', () => {
    expect(withGroupMessage(build(), 'مرحبا', 'George Alan').senderNamePrefix).toBe('George Alan:');
    setGlobalLayoutDirection('rtl');
    expect(withGroupMessage(build(), 'Hello', 'George Alan').senderNamePrefix).toBe('George Alan:');
  });

  it("reads the prefix in the UI language's direction", () => {
    expect(build().labelDir).toBe('ltr');
    CometChatLocalize.setCurrentLanguage('ar');
    expect(build().labelDir).toBe('rtl');
  });

  it("reads an action preview in the UI language's direction, whatever its first name (QA bug 2)", () => {
    CometChatLocalize.setCurrentLanguage('ar');
    const c = inGroup(build(), addedAction());
    expect(c.subtitleText.startsWith('Carol qartl1')).toBe(true);
    expect(c.subtitleDir).toBe('rtl');
    CometChatLocalize.setCurrentLanguage('en-US');
    expect(inGroup(build(), addedAction()).subtitleDir).toBe('ltr');
  });

  it('gives the sender name on its own, for the template to show in its own direction (QA bug 1)', () => {
    const c = withGroupMessage(build(), 'مرحبا', 'George Alan');
    expect(c.senderName).toBe('George Alan');
    expect(c.senderNamePrefix).toBe('George Alan:');
  });
});

describe('CometChatConversationItemComponent — rendered names and badge (RTL QA)', () => {
  afterEach(() => CometChatLocalize.setCurrentLanguage('en-US'));

  function render(message: unknown, unread: number): HTMLElement {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [CometChatConversationItemComponent] });
    TestBed.inject(FormatterConfigService).setDefaultFormatters([]);
    const fixture = TestBed.createComponent(CometChatConversationItemComponent);
    inGroup(fixture.componentInstance, message, unread);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const groupText = (senderName: string) => withGroupMessage(build(), 'Hello', senderName).conversation.getLastMessage();

  it('gives the title its own direction, so a long Latin name is cut at its end in RTL (bug 1)', () => {
    const el = render(groupText('George Alan'), 0);
    expect(el.querySelector('.cometchat-conversation-item__title-text')?.getAttribute('dir')).toBe('auto');
  });

  it('shows the sender name in its own direction, the colon after it in the UI language (bug 1)', () => {
    const el = render(groupText('Maximilian Alexander Featherstonehaugh-Worthington the Third'), 0);
    const sender = el.querySelector('.cometchat-conversation-item__subtitle-sender') as HTMLElement;
    expect(sender.getAttribute('dir')).toBe('ltr');
    const name = sender.querySelector('.cometchat-conversation-item__subtitle-sender-name') as HTMLElement;
    expect(name.getAttribute('dir')).toBe('auto');
    expect(name.textContent).toBe('Maximilian Alexander Featherstonehaugh-Worthington the Third');
    expect(sender.textContent).toBe('Maximilian Alexander Featherstonehaugh-Worthington the Third:');
  });

  it("builds the subtitle once per check for its text and direction, not again through subtitleDir", () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [CometChatConversationItemComponent] });
    TestBed.inject(FormatterConfigService).setDefaultFormatters([]);
    const fixture = TestBed.createComponent(CometChatConversationItemComponent);
    withGroupMessage(fixture.componentInstance, 'مرحبا، كيف حالك؟', 'Kim');
    fixture.detectChanges();
    const subtitleReads = vi.spyOn(fixture.componentInstance as any, 'subtitleText', 'get');
    const dirReads = vi.spyOn(fixture.componentInstance as any, 'subtitleDir', 'get');
    fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
    // One read for the subtitle span (its text and its dir), one for the row's accessible label.
    expect(subtitleReads).toHaveBeenCalledTimes(2);
    expect(dirReads).not.toHaveBeenCalled();
    const text = (fixture.nativeElement as HTMLElement).querySelector('.cometchat-conversation-item__subtitle-text');
    expect(text?.getAttribute('dir')).toBe('rtl');
    expect(text?.textContent).toContain('مرحبا، كيف حالك؟');
  });

  it('renders a last message with no letters left to right in a right-to-left list', () => {
    setGlobalLayoutDirection('rtl');
    try {
      const el = render(withGroupMessage(build(), '123 + 456 = 579', 'Kim').conversation.getLastMessage(), 0);
      const text = el.querySelector('.cometchat-conversation-item__subtitle-text') as HTMLElement;
      expect(text.textContent).toContain('123 + 456 = 579');
      expect(text.getAttribute('dir')).toBe('ltr');
    } finally {
      setGlobalLayoutDirection('auto');
    }
  });

  it('writes the unread badge in Arabic-Indic digits in Arabic (bug 4)', () => {
    CometChatLocalize.setCurrentLanguage('ar');
    expect(render(groupText('Kim'), 12).querySelector('.cometchat-conversation-item__badge-count')?.textContent?.trim()).toBe('١٢');
    expect(render(groupText('Kim'), 120).querySelector('.cometchat-conversation-item__badge-count')?.textContent?.trim()).toBe('٩٩+');
    CometChatLocalize.setCurrentLanguage('en-US');
    expect(render(groupText('Kim'), 120).querySelector('.cometchat-conversation-item__badge-count')?.textContent?.trim()).toBe('99+');
  });
});
