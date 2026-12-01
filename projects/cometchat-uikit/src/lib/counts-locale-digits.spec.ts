/**
 * Counts and badges are written in the UI locale's digits ("٥" in Arabic), as the kit's dates,
 * times, "٥ ردود" and poll counts already are (RTL QA bug 4); a "+N" overflow keeps its sign in
 * front in a right-to-left layout (bug 5: the image grid read "1+").
 */
vi.mock('@cometchat/calls-sdk-javascript', () => ({
  CometChatCalls: {
    init: vi.fn().mockResolvedValue(true),
    generateToken: vi.fn().mockResolvedValue({ token: 'mock-token' }),
  },
}));

import { TestBed } from '@angular/core/testing';
import { Type, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { ensureSdkReady, sdkCleanup, flushPromises } from './testing';
import { CometChatLocalize } from './resources/CometChatLocalize/cometchat-localize';
import { CometChatReactionsComponent } from './components/cometchat-reactions/cometchat-reactions.component';
import { CometChatReactionListComponent } from './components/cometchat-reaction-list/cometchat-reaction-list.component';
import { CometChatFlagMessageDialogComponent } from './components/base-elements/cometchat-flag-message-dialog/cometchat-flag-message-dialog.component';
import { CometChatImageBubbleComponent } from './components/cometchat-image-bubble/cometchat-image-bubble.component';
import { CometChatVideoBubbleComponent } from './components/cometchat-video-bubble/cometchat-video-bubble.component';
import { CometChatAudioBubbleComponent } from './components/cometchat-audio-bubble/cometchat-audio-bubble.component';
import { BadgeCountPipe } from './components/cometchat-notification-feed/cometchat-notification-feed.pipes';
import { CometChatMessageListComponent } from './components/cometchat-message-list/cometchat-message-list.component';
import { CometChatSearchMessagesListComponent } from './components/cometchat-search/cometchat-search-messages-list/cometchat-search-messages-list.component';
import { SearchMessagesService } from './services/search-messages.service';

const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👏', '🎉'];

function reactionsMessage(): CometChat.BaseMessage {
  const counts = EMOJIS.map((emoji, i) => ({
    getReaction: () => emoji,
    getCount: () => i + 2,
    getReactedByMe: () => false,
  }));
  return {
    getReactions: () => counts,
    getId: () => 1,
    getSender: () => ({ getUid: () => 'user-1', getName: () => 'Test User' }),
    getReceiverType: () => 'user',
    getReceiver: () => ({ getUid: () => 'user-2' }),
    getType: () => 'text',
    getCategory: () => 'message',
  } as unknown as CometChat.BaseMessage;
}

function mediaMessage(type: 'image' | 'video' | 'audio', count: number): unknown {
  const ext = { image: 'jpg', video: 'mp4', audio: 'mp3' }[type];
  const attachments = Array.from({ length: count }, (_, i) => ({
    name: `${type}-${i + 1}.${ext}`,
    url: `https://example.com/${type}-${i + 1}.${ext}`,
    mimeType: `${type}/${ext}`,
    extension: ext,
    size: 1024,
    metadata: { duration: 30 },
  }));
  return {
    getAttachments: () => attachments,
    getAttachment: () => attachments[0],
    getText: () => '',
    getData: () => ({}),
    getMetadata: () => ({}),
    getSender: () => ({ getUid: () => 'superhero1', getName: () => 'Hero', getAvatar: () => '' }),
    getReceiverType: () => 'user',
    getReceiver: () => 'superhero2',
    getType: () => type,
    getId: () => 1,
    getSentAt: () => 0,
  };
}

describe('counts in the UI locale\'s digits (RTL)', () => {
  beforeAll(async () => {
    await ensureSdkReady();
  }, 30_000);

  afterAll(async () => {
    await sdkCleanup();
  }, 15_000);

  beforeEach(() => CometChatLocalize.setCurrentLanguage('ar'));

  afterEach(() => {
    CometChatLocalize.setCurrentLanguage('en-US');
    TestBed.resetTestingModule();
  });

  async function render<T>(component: Type<T>, inputs: Record<string, unknown>): Promise<HTMLElement> {
    TestBed.configureTestingModule({ imports: [component] });
    const fixture = TestBed.createComponent(component);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    await flushPromises();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const texts = (el: HTMLElement, selector: string) =>
    Array.from(el.querySelectorAll(selector)).map((e) => e.textContent?.trim());

  it('reaction chips and their "+N"', async () => {
    const el = await render(CometChatReactionsComponent, { message: reactionsMessage() });
    expect(texts(el, '.cometchat-reactions__reaction-count')).toEqual(['٢', '٣', '٤', '٥']);
    const more = el.querySelector('.cometchat-reactions__more-reaction-count') as HTMLElement;
    expect(more.textContent?.trim()).toBe('+٤');
    expect(more.getAttribute('dir')).toBe('ltr');
  });

  it('reaction list tab counts', async () => {
    const reactions = ['👍', '👍', '❤️'].map((emoji, i) => ({
      getReaction: () => emoji,
      getReactedBy: () => ({ getUid: () => `u${i}`, getName: () => `User ${i}`, getAvatar: () => '' }),
      getUid: () => `u${i}`,
      getMessageId: () => 1,
      getReactedAt: () => 0,
      getId: () => `${i}`,
    }));
    const builder = { build: () => ({ fetchNext: () => Promise.resolve(reactions) }) };
    const el = await render(CometChatReactionListComponent, {
      message: reactionsMessage(),
      reactionsRequestBuilder: builder,
    });
    expect(texts(el, '.cometchat-reaction-list__tabs-tab-count')).toEqual(['٣', '٢', '١']);
  });

  it("the report dialog's character counter", async () => {
    const el = await render(CometChatFlagMessageDialogComponent, {});
    expect(el.querySelector('.cometchat-flag-message-dialog__remark-counter')?.textContent?.trim()).toBe('٥٠٠ / ٥٠٠');
  });

  it.each([
    ['image grid', CometChatImageBubbleComponent as Type<unknown>, 'image', '.cometchat-image-bubble__overflow-text'],
    ['video grid', CometChatVideoBubbleComponent as Type<unknown>, 'video', '.cometchat-video-bubble__overflow-text'],
  ] as const)('the %s "+N", left to right so the sign stays in front (bug 5)', async (_name, component, type, selector) => {
    const el = await render(component, { message: mediaMessage(type, 6) });
    const overflow = el.querySelector(selector) as HTMLElement;
    expect(overflow.textContent?.trim()).toBe('+٢');
    expect(overflow.getAttribute('dir')).toBe('ltr');
    CometChatLocalize.setCurrentLanguage('en-US');
    TestBed.resetTestingModule();
    expect((await render(component, { message: mediaMessage(type, 6) })).querySelector(selector)?.textContent?.trim()).toBe('+2');
  });

  it('the audio list\'s "+N"', async () => {
    const el = await render(CometChatAudioBubbleComponent, { message: mediaMessage('audio', 3) });
    expect(el.querySelector('.cometchat-audio-bubble__expand-indicator')?.textContent?.trim()).toBe('+٢');
  });

  it("the message list's unread badge", async () => {
    TestBed.configureTestingModule({ imports: [CometChatMessageListComponent] });
    const fixture = TestBed.createComponent(CometChatMessageListComponent);
    fixture.detectChanges();
    await flushPromises();
    fixture.componentInstance.showScrollToBottom.set(true);
    fixture.componentInstance.newMessagesCount.set(5);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.cometchat-message-list__unread-badge')?.textContent?.trim()).toBe('٥');
  });

  it("the search result's \"+N\" overflow", async () => {
    const image = new CometChat.MediaMessage('superhero2', 'https://example.com/a.jpg', 'image', 'user');
    image.setAttachments(
      ['a', 'b', 'c'].map(
        (n) => new CometChat.Attachment({ name: `${n}.jpg`, url: `https://example.com/${n}.jpg`, extension: 'jpg', mimeType: 'image/jpeg', size: 1 })
      )
    );
    const sender = new CometChat.User('superhero1');
    sender.setName('Hero');
    image.setSender(sender);
    image.setSentAt(1700000000);
    const service = {
      messages: signal<unknown[]>([image]),
      fetchState: signal('loaded'),
      hasMoreResults: () => false,
      loadMore: vi.fn().mockResolvedValue(undefined),
      reset: vi.fn(),
      // The offline search's reconnect errors (dev-v5), as its own specs mock them.
      reconnectSearchError$: new Subject<unknown>(),
    };
    TestBed.configureTestingModule({
      imports: [CometChatSearchMessagesListComponent],
      providers: [{ provide: SearchMessagesService, useValue: service }],
    });
    const fixture = TestBed.createComponent(CometChatSearchMessagesListComponent);
    fixture.detectChanges();
    const overlay = (fixture.nativeElement as HTMLElement).querySelector('.cometchat-search__messages-trailing-overlay');
    expect(overlay?.textContent?.trim()).toBe('+٢');
  });

  it('the notification feed badge', () => {
    const pipe = new BadgeCountPipe();
    expect(pipe.transform(7)).toBe('٧');
    expect(pipe.transform(120)).toBe('٩٩+');
    CometChatLocalize.setCurrentLanguage('en-US');
    expect(pipe.transform(120)).toBe('99+');
  });
});
