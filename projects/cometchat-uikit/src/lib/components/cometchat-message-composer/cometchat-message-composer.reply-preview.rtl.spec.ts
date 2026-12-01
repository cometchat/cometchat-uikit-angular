/**
 * The reply and edit previews above the composer show the text in its own direction, as the
 * quote in the sent bubble does (RTL QA bug 7): "Many reactions on this one: ردود فعل كثيرة" read
 * "ردود فعل كثيرة :Many reactions on this one" in a right-to-left layout. The quoted sender's name
 * keeps its own direction too; the preview stays on the layout's start side.
 */
vi.mock('@cometchat/calls-sdk-javascript', () => ({
  CometChatCalls: {
    init: vi.fn().mockResolvedValue(true),
    generateToken: vi.fn().mockResolvedValue({ token: 'mock-token' }),
  },
}));

import { ComponentFixture, TestBed } from '@angular/core/testing';
import * as fs from 'fs';
import * as path from 'path';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { ensureSdkReady, sdkCleanup, fetchTestUser, flushPromises, createMockTextMessage, createMockUser } from '../../testing';
import { CometChatMessageComposerComponent } from './cometchat-message-composer.component';

describe('CometChatMessageComposer — reply and edit previews keep the text\'s own direction', () => {
  let fixture: ComponentFixture<CometChatMessageComposerComponent>;
  let component: CometChatMessageComposerComponent;
  let el: HTMLElement;
  let testUser: CometChat.User;

  beforeAll(async () => {
    await ensureSdkReady();
    testUser = await fetchTestUser('superhero1');
  }, 30_000);

  afterAll(async () => {
    await sdkCleanup();
  }, 15_000);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CometChatMessageComposerComponent] }).compileComponents();
    fixture = TestBed.createComponent(CometChatMessageComposerComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    component.user = testUser;
    fixture.detectChanges();
    await flushPromises();
    fixture.detectChanges();
  });

  const message = (text: string) =>
    createMockTextMessage({ text, sender: createMockUser({ uid: 'user-1', name: 'Bob qartl1' }) });

  async function reply(text: string): Promise<void> {
    component.enterReplyMode(message(text));
    fixture.detectChanges();
    await flushPromises();
    fixture.detectChanges();
  }

  const q = (sel: string) => el.querySelector(sel) as HTMLElement;

  it('gives the quoted text its own direction: English first is left to right', async () => {
    await reply('Many reactions on this one: ردود فعل كثيرة');
    expect(q('.cometchat-message-composer__reply-preview-subtitle').getAttribute('dir')).toBe('ltr');
  });

  it('gives the quoted text its own direction: Arabic first is right to left', async () => {
    await reply('رسالة عربية مع English words في الوسط');
    expect(q('.cometchat-message-composer__reply-preview-subtitle').getAttribute('dir')).toBe('rtl');
  });

  it('reads a quote with no letters left to right, so "123 + 456 = 579" is not reversed', async () => {
    await reply('123 + 456 = 579');
    const subtitle = q('.cometchat-message-composer__reply-preview-subtitle');
    expect(subtitle.textContent).toContain('123 + 456 = 579');
    expect(subtitle.getAttribute('dir')).toBe('ltr');
  });

  it('reads the text being edited left to right when it has no letters', async () => {
    const edited = message('👍 12');
    component.messageToEdit = edited as never;
    component.textMessageToEdit.set(edited as never);
    fixture.detectChanges();
    await flushPromises();
    fixture.detectChanges();
    expect(q('.cometchat-message-composer__edit-preview-subtitle').getAttribute('dir')).toBe('ltr');
  });

  it("gives the quoted sender's name its own direction", async () => {
    await reply('Hello');
    expect(q('.cometchat-message-composer__reply-preview-sender').getAttribute('dir')).toBe('auto');
  });

  it('gives the text being edited its own direction', async () => {
    const edited = message('مرحبا Bob');
    component.messageToEdit = edited as never;
    component.textMessageToEdit.set(edited as never);
    fixture.detectChanges();
    await flushPromises();
    fixture.detectChanges();
    expect(q('.cometchat-message-composer__edit-preview-subtitle').getAttribute('dir')).toBe('rtl');
  });

  it("aligns the sender's name from the layout's direction, not its own", () => {
    const css = fs
      .readFileSync(path.join(__dirname, 'cometchat-message-composer.component.css'), 'utf8')
      .replace(/\s+/g, ' ');
    expect(css).toContain(
      '.cometchat-message-composer__reply-preview-title:dir(ltr) > .cometchat-message-composer__reply-preview-sender { text-align: left; }'
    );
    expect(css).toContain(
      '.cometchat-message-composer__reply-preview-title:dir(rtl) > .cometchat-message-composer__reply-preview-sender { text-align: right; }'
    );
  });
});
