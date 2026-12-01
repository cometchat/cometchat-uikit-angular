/**
 * Names and titles keep their own direction, so a long one is cut at its own end (RTL QA bug 1).
 *
 * A long Latin name in a right-to-left list lost its start ("…rstonehaugh-Worthington the Third")
 * when it took the layout's direction. Each title element carries `dir="auto"`: an English name is
 * cut on its right, an Arabic one on its left, and the element still sits on the layout's start
 * side (it is a flex item sized to its text). The group preview's "Name:" keeps the colon in the
 * UI language's order; the name inside it is cut at its own end and takes at most half the row.
 */
vi.mock('@cometchat/calls-sdk-javascript', () => ({
  CometChatCalls: {
    init: vi.fn().mockResolvedValue(true),
    generateToken: vi.fn().mockResolvedValue({ token: 'mock-token' }),
  },
}));

import { TestBed } from '@angular/core/testing';
import { Type } from '@angular/core';
import * as fs from 'fs';
import * as path from 'path';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { ensureSdkReady, sdkCleanup, flushPromises } from './testing';
import { CometChatUserItemComponent } from './components/cometchat-user-item/cometchat-user-item.component';
import { CometChatGroupItemComponent } from './components/cometchat-group-item/cometchat-group-item.component';
import { CometChatGroupMemberItemComponent } from './components/cometchat-group-member-item/cometchat-group-member-item.component';
import { CometChatMessageHeaderComponent } from './components/cometchat-message-header/cometchat-message-header.component';

const LONG = 'Maximilian Alexander Featherstonehaugh-Worthington the Third';

describe('names keep their own direction (RTL)', () => {
  beforeAll(async () => {
    await ensureSdkReady();
  }, 30_000);

  afterAll(async () => {
    await sdkCleanup();
  }, 15_000);

  afterEach(() => TestBed.resetTestingModule());

  async function render<T>(component: Type<T>, inputs: Record<string, unknown>): Promise<HTMLElement> {
    TestBed.configureTestingModule({ imports: [component] });
    const fixture = TestBed.createComponent(component);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    await flushPromises();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const user = () => {
    const u = new CometChat.User('long');
    u.setName(LONG);
    return u;
  };
  const group = () => new CometChat.Group('g1', LONG, CometChat.GROUP_TYPE.PUBLIC, '');
  const member = () => {
    const m = new CometChat.GroupMember('long', CometChat.GROUP_MEMBER_SCOPE.PARTICIPANT);
    m.setName(LONG);
    return m;
  };

  it.each([
    ['user item', CometChatUserItemComponent as Type<unknown>, { user: user() }, '.cometchat-user-item__title-text'],
    ['group item', CometChatGroupItemComponent as Type<unknown>, { group: group() }, '.cometchat-group-item__title-text'],
    ['group member item', CometChatGroupMemberItemComponent as Type<unknown>, { member: member() }, '.cometchat-group-member-item__title-text'],
    ['message header', CometChatMessageHeaderComponent as Type<unknown>, { user: user() }, '.cometchat-message-header__title'],
  ])('the %s title', async (_name, component, inputs, selector) => {
    const title = (await render(component, inputs)).querySelector(selector) as HTMLElement;
    expect(title.textContent?.trim()).toBe(LONG);
    expect(title.getAttribute('dir')).toBe('auto');
  });

  it("the group preview's sender: at most half the row, the name cut at its own end", () => {
    const css = fs
      .readFileSync(
        path.join(__dirname, 'components/cometchat-conversation-item/cometchat-conversation-item.component.css'),
        'utf8'
      )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    const rule = (selector: string) => new RegExp(`${selector.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
    const sender = rule('.cometchat-conversation-item__subtitle-sender');
    expect(sender).toContain('flex-shrink: 0;');
    expect(sender).toContain('max-width: 50%;');
    expect(sender).toContain('min-width: 0;');
    const name = rule('.cometchat-conversation-item__subtitle-sender-name');
    expect(name).toContain('overflow: hidden;');
    expect(name).toContain('text-overflow: ellipsis;');
    expect(name).toContain('white-space: nowrap;');
  });
});
