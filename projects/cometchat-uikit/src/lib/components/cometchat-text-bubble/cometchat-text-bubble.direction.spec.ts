/**
 * CometChatTextBubble — message text keeps its own direction (RTL plan NG3.2).
 *
 * The text element has dir="auto" (plus `unicode-bidi: plaintext` in CSS), so an English message
 * in a right-to-left chat reads "Hello?" rather than "?Hello", while the bubble stays on the
 * sender's side. Email addresses are isolated left to right.
 */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { ensureSdkReady, sdkCleanup, flushPromises } from '../../testing';
import { CometChatTextBubbleComponent } from './cometchat-text-bubble.component';

function createTextMessage(text: string): CometChat.TextMessage {
  return new CometChat.TextMessage('superhero2', text, CometChat.RECEIVER_TYPE.USER);
}

async function render(text: string): Promise<HTMLElement> {
  const fixture: ComponentFixture<CometChatTextBubbleComponent> =
    TestBed.createComponent(CometChatTextBubbleComponent);
  fixture.componentInstance.message = createTextMessage(text);
  fixture.detectChanges();
  await flushPromises();
  await new Promise(r => setTimeout(r, 50));
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('CometChatTextBubbleComponent — text direction', () => {
  beforeAll(async () => {
    await ensureSdkReady();
  }, 30_000);

  afterAll(async () => {
    await sdkCleanup();
  }, 15_000);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CometChatTextBubbleComponent] }).compileComponents();
  });

  it('gives the message text dir="auto"', async () => {
    const el = await render('Hello how are you?');
    const text = el.querySelector('.cometchat-text-bubble__text');
    expect(text?.getAttribute('dir')).toBe('auto');
  });

  it('wraps an email address in <bdi dir="ltr">', async () => {
    const el = await render('اكتب لي على george.alan@example.com');
    const bdi = el.querySelector('.cometchat-text-bubble__text bdi');
    expect(bdi?.getAttribute('dir')).toBe('ltr');
    expect(bdi?.textContent).toBe('george.alan@example.com');
  });

  it('leaves text with no address unchanged', async () => {
    const el = await render('Hello there');
    expect(el.querySelector('.cometchat-text-bubble__text bdi')).toBeNull();
    expect(el.querySelector('.cometchat-text-bubble__text')?.textContent).toContain('Hello there');
  });
});
