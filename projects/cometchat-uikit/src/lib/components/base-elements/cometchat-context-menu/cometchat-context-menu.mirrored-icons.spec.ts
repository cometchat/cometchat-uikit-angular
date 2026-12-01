/**
 * RTL (NG2.1): the kit's own directional menu icons (reply, reply in thread, copy, send
 * privately) and the group chevron carry the mirror class; other icons, and an app's own
 * icon, are left as drawn.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CometChatContextMenuComponent } from './cometchat-context-menu.component';
import { CometChatActionsIcon } from '../../../modals';

const MIRROR = 'cometchat-icon--mirror';

const icon = (id: string, iconURL: string, children?: CometChatActionsIcon[]): CometChatActionsIcon => {
  const item = new CometChatActionsIcon({ id, title: id, iconURL, onClick: () => {} });
  if (children) (item as CometChatActionsIcon & { children?: CometChatActionsIcon[] }).children = children;
  return item;
};

describe('CometChatContextMenu — mirrored icons in RTL', () => {
  let fixture: ComponentFixture<CometChatContextMenuComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CometChatContextMenuComponent] }).compileComponents();
    fixture = TestBed.createComponent(CometChatContextMenuComponent);
    el = fixture.nativeElement;
    fixture.componentRef.setInput('topMenuSize', 2);
    fixture.componentRef.setInput('data', [
      icon('reply', 'assets/reply.svg'),
      icon('react', 'assets/add_reaction_icon.svg'),
      icon('replyInThread', 'assets/reply_in_thread.svg'),
      icon('copy', 'assets/Copy.svg'),
      icon('organise', 'assets/keep.svg', [icon('pin', 'assets/keep.svg'), icon('save', 'assets/bookmark.svg')]),
      icon('privately', 'assets/send_message_privately.svg'),
      icon('delete', 'assets/delete.svg'),
      icon('custom', 'https://example.com/reply.svg'),
    ]);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  const mainIcon = (id: string): HTMLElement =>
    el.querySelector(`.cometchat-menu-list__main-menu-item-icon-${id}`) as HTMLElement;
  const subIcon = (id: string): HTMLElement =>
    el.querySelector(`.cometchat-menu-list__sub-menu-list-item-icon-${id}`) as HTMLElement;

  it('mirrors the reply icon in the quick (hover) options, not the reaction icon', () => {
    // topMenuSize 2 keeps one quick option; the rest go to the menu.
    expect(mainIcon('reply').classList).toContain(MIRROR);
    expect(subIcon('react').classList).not.toContain(MIRROR);
  });

  it('mirrors reply in thread, copy and send privately in the menu', () => {
    for (const id of ['replyInThread', 'copy', 'privately']) {
      expect(subIcon(id).classList, id).toContain(MIRROR);
    }
  });

  it('leaves the group, delete and an app-supplied icon as drawn', () => {
    for (const id of ['organise', 'delete', 'custom']) {
      expect(subIcon(id).classList, id).not.toContain(MIRROR);
    }
  });

  it('mirrors the group chevron, but not pin or save inside the flyout', () => {
    expect(el.querySelector('.cometchat-menu-list__group-chevron')?.classList).toContain(MIRROR);
    const organise = fixture.componentInstance.data.find((item) => item.id === 'organise')!;
    fixture.componentInstance.openGroup(organise);
    expect(subIcon('pin').classList).not.toContain(MIRROR);
    expect(subIcon('save').classList).not.toContain(MIRROR);
  });
});
