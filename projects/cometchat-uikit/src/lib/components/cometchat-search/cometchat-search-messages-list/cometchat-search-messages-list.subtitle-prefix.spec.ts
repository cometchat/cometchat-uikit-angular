// The calls SDK reaches for JitsiMeetJS at import time, which does not exist in jsdom.
vi.mock('@cometchat/calls-sdk-javascript', () => ({
  CometChatCalls: { init: vi.fn().mockResolvedValue(true), generateToken: vi.fn().mockResolvedValue({ token: 't' }) },
}));

/**
 * The search result's "Name:" prefix in a rich-text subtitle renders only with a message after it,
 * in its own span: an empty subtitle would otherwise leave a bare "Name:" in the row.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { CometChatSearchMessagesListComponent } from './cometchat-search-messages-list.component';
import { SearchMessagesService } from '../../../services/search-messages.service';
import { States } from '../../../Enums/Enums';

class MockSearchMessagesService {
  reconnectSearchError$ = new Subject<unknown>();
  connectToSearch = () => false;
  messages = signal<unknown[]>([]);
  fetchState = signal(States.loaded);
  hasMore = signal(false);
  hasMoreResults = () => false;
  search = vi.fn().mockResolvedValue(undefined);
  loadMore = vi.fn().mockResolvedValue(undefined);
  reset = vi.fn();
}

const message = {
  getId: () => 1,
  getSentAt: () => 1_700_000_000,
  getText: () => 'hi',
  getType: () => 'text',
  getCategory: () => 'message',
  getSender: () => ({ getUid: () => 'alice', getName: () => 'Alice', getAvatar: () => '' }),
  getReceiverType: () => 'user',
  getReceiver: () => ({ getUid: () => 'me', getName: () => 'Me' }),
  getMetadata: () => ({}),
  getData: () => ({}),
};

describe('search result subtitle: the sender prefix sits with its message', () => {
  let render: (html: string) => HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CometChatSearchMessagesListComponent],
      providers: [{ provide: SearchMessagesService, useClass: MockSearchMessagesService }],
    }).compileComponents();
    render = (html: string) => {
      const fixture = TestBed.createComponent(CometChatSearchMessagesListComponent);
      const component = fixture.componentInstance;
      vi.spyOn(component, 'subtitleHasHtml').mockReturnValue(true);
      vi.spyOn(component, 'getMessageSubtitleHtml').mockReturnValue(html);
      vi.spyOn(component, 'getSubtitleSenderPrefix').mockReturnValue('Alice:');
      (component.service as unknown as MockSearchMessagesService).messages.set([message]);
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('.cometchat-search-messages__list-item-subtitle') as HTMLElement;
    };
  });

  it('shows "Name:" in its own span, before the message', () => {
    const subtitle = render('<b>hi</b>');
    const spans = Array.from(subtitle.querySelectorAll(':scope > span'));
    expect(spans.map((span) => span.className)).toEqual([
      'cometchat-search__messages-subtitle-sender',
      'cometchat-search__messages-list-item-subtitle-content',
    ]);
    expect(spans[0]?.textContent).toBe('Alice:');
    expect(spans[1]?.innerHTML).toBe('<b>hi</b>');
  });

  it('shows no bare "Name:" when there is no message text', () => {
    const subtitle = render('');
    expect(subtitle.querySelector('.cometchat-search__messages-subtitle-sender')).toBeNull();
    expect(subtitle.textContent?.trim()).toBe('');
  });
});
