/**
 * CometChatPollBubble — the question and options keep their own order (RTL plan NG3.2).
 *
 * They are the sender's own text: each is in a <bdi>, so "Lunch on Friday?" doesn't read
 * "?Lunch on Friday" in a right-to-left layout, while the poll stays aligned to the layout.
 * Vote counts are written in the locale's digits.
 */
import { TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatPollBubbleComponent } from './cometchat-poll-bubble.component';
import { CometChatLocalize } from '../../resources/CometChatLocalize/cometchat-localize';

function pollMessage(): CometChat.CustomMessage {
  const poll = {
    id: 'poll-1',
    question: 'Lunch on Friday?',
    options: { '1': 'Yes!', '2': 'No.' },
    results: {
      total: 3,
      options: { '1': { count: 3, voters: {} }, '2': { count: 0, voters: {} } },
    },
  };
  return {
    getId: () => 1,
    getMetadata: () => ({ '@injected': { extensions: { polls: poll } } }),
    getType: () => 'extension_poll',
    getSender: () => ({ getUid: () => 'sender-1', getName: () => 'Sender' }),
  } as unknown as CometChat.CustomMessage;
}

describe('CometChatPollBubbleComponent — text direction', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CometChatPollBubbleComponent] }).compileComponents();
  });

  afterEach(() => CometChatLocalize.setCurrentLanguage('en-US'));

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(CometChatPollBubbleComponent);
    fixture.componentInstance.message = pollMessage();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('isolates the question and each option in a <bdi>', () => {
    const el = render();
    expect(el.querySelector('.cometchat-poll-bubble__question bdi')?.textContent).toBe('Lunch on Friday?');
    const options = Array.from(el.querySelectorAll('.cometchat-poll-bubble__option-text bdi')).map(
      b => b.textContent
    );
    expect(options).toEqual(['Yes!', 'No.']);
  });

  it('writes vote counts in Arabic-Indic digits in Arabic', () => {
    CometChatLocalize.setCurrentLanguage('ar');
    const el = render();
    const counts = Array.from(el.querySelectorAll('.cometchat-poll-bubble__vote-count')).map(c =>
      c.textContent?.trim()
    );
    expect(counts).toContain('٣');
  });
});
