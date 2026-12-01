import { ChangeDetectorRef, Component, ElementRef, EventEmitter, HostListener, inject, OnInit, Output, signal, TemplateRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import {
  CometChatConversationsComponent,
  CometChatUsersComponent,
  CometChatGroupsComponent,
  CometChatCallLogsComponent,
  CometChatUIKit,
  CometChatLocalize,
  TranslatePipe,
  safeEffect,
} from '@cometchat/chat-uikit-angular';
import { AppStateService } from '../../services/app-state.service';
import { AuthService } from '../../services/auth.service';
import { NavigationService } from '../../services/navigation.service';
import { GroupService } from '../../services/group.service';
import { KIT_DIRECTIONS, readStoredKitDirection, storeKitDirection } from '../../kit-direction';
import { submenuArrowAction } from '../../submenu-keys';
import {
  SYSTEM_LANGUAGE,
  getLanguageOptionName,
  getLanguageOptions,
  readLanguageChoice,
  storeLanguage,
} from '../../language';
import type { CometChatLayoutDirection } from '@cometchat/chat-uikit-angular';

/**
 * CometChatSelectorComponent
 *
 * Switches between UIKit list components based on the active tab.
 * Delegates item selection to AppStateService and handles
 * tab-specific actions (context menu for chats, create group button).
 */
@Component({
  selector: 'cometchat-selector',
  standalone: true,
  imports: [
    CommonModule,
    CometChatConversationsComponent,
    CometChatUsersComponent,
    CometChatGroupsComponent,
    CometChatCallLogsComponent,
    TranslatePipe,
  ],
  templateUrl: './cometchat-selector.component.html',
  styleUrls: ['./cometchat-selector.component.css'],
})
export class CometChatSelectorComponent implements OnInit {
  protected appStateService = inject(AppStateService);
  private authService = inject(AuthService);
  private navigationService = inject(NavigationService);
  private groupService = inject(GroupService);
  private elementRef = inject(ElementRef);
  private readonly cdr = inject(ChangeDetectorRef);

  protected activeTab = this.appStateService.activeTab;

  /** Emitted when the search bar in conversations is clicked */
  @Output() searchBarClick = new EventEmitter<void>();

  /** Toggle for the chats context menu dropdown */
  protected showContextMenu = signal(false);

  /** Which of the menu's in-place submenus (Kit direction, Language) is open. */
  protected openSubmenu = signal<'kit-direction' | 'language' | null>(null);

  /** Logged-in user's display name for the context menu */
  protected loggedInUserName = signal('');

  /** Close context menu when the active tab changes */
  private tabChangeEffect = safeEffect(() => {
    this.activeTab(); // track the signal
    this.showContextMenu.set(false);
  });

  /** Close context menu on any click outside the menu wrapper */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.showContextMenu()) return;
    const menuWrapper = this.elementRef.nativeElement.querySelector('.cometchat-selector__menu-wrapper');
    if (menuWrapper && !menuWrapper.contains(event.target as Node)) {
      this.showContextMenu.set(false);
    }
  }

  ngOnInit(): void {
    const user = CometChatUIKit.getLoggedInUser();
    this.loggedInUserName.set(user?.getName() ?? '');
  }

  /** Custom menu template for conversations list */
  @ViewChild('conversationsMenu', { static: true })
  conversationsMenuRef!: TemplateRef<any>;

  /** Custom menu template for groups list */
  @ViewChild('groupsMenu', { static: true })
  groupsMenuRef!: TemplateRef<any>;

  // ── Conversation handlers ──

  onSearchBarClick(): void {
    this.searchBarClick.emit();
  }

  onConversationClick(conversation: CometChat.Conversation): void {
    this.appStateService.setSelectedConversation(conversation);

    const entity = conversation.getConversationWith();
    if (entity instanceof CometChat.User) {
      this.appStateService.setSelectedUser(entity);
    } else if (entity instanceof CometChat.Group) {
      this.appStateService.setSelectedGroup(entity);
    }

    if (this.navigationService.isMobile()) {
      this.navigationService.navigateToMessages();
    }
  }

  // ── User handlers ──

  onUserClick(user: CometChat.User): void {
    this.appStateService.setSelectedUser(user);
    if (this.navigationService.isMobile()) {
      this.navigationService.navigateToMessages();
    }
  }

  // ── Group handlers ──

  async onGroupClick(group: CometChat.Group): Promise<void> {
    if (group.getHasJoined()) {
      this.appStateService.setSelectedGroup(group);
      if (this.navigationService.isMobile()) {
        this.navigationService.navigateToMessages();
      }
      return;
    }

    const groupType = group.getType();
    if (groupType === CometChat.GROUP_TYPE.PASSWORD) {
      this.appStateService.pendingJoinGroup.set(group);
      this.appStateService.showJoinGroup.set(true);
      return;
    }

    // Public group — auto-join
    try {
      const joined = await this.groupService.joinGroup(
        group.getGuid(),
        groupType
      );
      this.appStateService.setSelectedGroup(joined);
      if (this.navigationService.isMobile()) {
        this.navigationService.navigateToMessages();
      }
    } catch {
      // Error toast already shown by GroupService
    }
  }

  // ── Call log handlers ──

  onCallLogClick(callLog: any): void {
    this.navigationService.showCallLogDetailsPanel(callLog);
    if (this.navigationService.isMobile()) {
      this.navigationService.navigateToSidePanel();
    }
  }

  // ── Context menu actions (Chats tab) ──

  toggleContextMenu(): void {
    // Opening the menu starts with every submenu closed.
    this.openSubmenu.set(null);
    this.showContextMenu.update((v) => !v);
  }

  closeContextMenu(): void {
    this.showContextMenu.set(false);
  }

  toggleSubmenu(id: 'kit-direction' | 'language'): void {
    this.openSubmenu.update((open) => (open === id ? null : id));
  }

  /**
   * ← / → on Language and Kit direction: the forward arrow opens the choices and focuses the first,
   * the back arrow closes them and returns focus to the item (see submenu-keys.ts). The menu
   * follows the page's direction.
   */
  onContextMenuKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const group = target.closest<HTMLElement>('[data-submenu]');
    const id = group?.dataset['submenu'] as 'kit-direction' | 'language' | undefined;
    const trigger = group?.querySelector<HTMLElement>('[aria-haspopup]');
    if (!group || !id || !trigger) return;
    const action = submenuArrowAction(event.key, {
      rtl: getComputedStyle(event.currentTarget as HTMLElement).direction === 'rtl',
      onTrigger: target === trigger,
      open: this.openSubmenu() === id,
    });
    if (!action) return;
    // Handled here: the conversation list around the menu has arrow-key navigation of its own.
    event.preventDefault();
    event.stopPropagation();
    if (action === 'open') {
      this.openSubmenu.set(id);
      this.cdr.detectChanges();
      group.querySelector<HTMLElement>('[role="menuitemradio"]')?.focus();
    } else {
      this.openSubmenu.set(null);
      this.cdr.detectChanges();
      trigger.focus();
    }
  }

  onNewChat(): void {
    this.showContextMenu.set(false);
    this.navigationService.closeSidePanel();
    this.navigationService.closeThreadPanel();
    this.appStateService.showNewChat.set(true);
    if (this.navigationService.isMobile()) {
      this.navigationService.navigateToMessages();
    }
  }

  /**
   * Opens the user-level saved-messages list over the conversation list.
   * No mobile navigation: it replaces this very column, so the user is already
   * looking at the right panel.
   */
  onSavedMessages(): void {
    this.showContextMenu.set(false);
    this.navigationService.openSavedMessages();
  }

  // ── Kit direction (RTL NG1.3) ──

  /** The kit's global layout direction, as chosen in this menu. */
  protected readonly kitDirection = readStoredKitDirection();
  protected readonly kitDirections = KIT_DIRECTIONS;

  /**
   * Stores the choice and reloads: the kit reads its global direction when each
   * component is created, so a reload is what applies it everywhere at once.
   */
  onKitDirection(direction: CometChatLayoutDirection): void {
    this.showContextMenu.set(false);
    if (direction === this.kitDirection) return;
    storeKitDirection(direction);
    window.location.reload();
  }

  /**
   * The direction the kit lays out in, for the Kit direction icon: "Auto" follows the page,
   * which the app sets from the language.
   */
  protected get effectiveKitDirection(): 'ltr' | 'rtl' {
    return this.kitDirection === 'auto' ? this.direction(this.language) : this.kitDirection;
  }

  // ── Language (RTL NG6.1) ──

  /**
   * The language the kit is using; the picker's choice (English, Arabic or System language, as in
   * the React sample app); and the choices.
   */
  protected readonly language = CometChatLocalize.getCurrentLanguage();
  protected readonly languageChoice = readLanguageChoice();
  protected readonly languages = getLanguageOptions();
  protected readonly languageName = getLanguageOptionName;

  /** The `lang` of a choice's label: the language itself, or the UI language for "System language". */
  protected optionLang(choice: string): string {
    return choice === SYSTEM_LANGUAGE ? this.language : choice;
  }

  protected direction(language: string): 'ltr' | 'rtl' {
    return CometChatLocalize.getDirection(language);
  }

  /**
   * Stores the choice and reloads. On the reload the app applies it before bootstrapping
   * (main.ts): the kit's language, then `<html lang>` and `<html dir>`. Switching in place would
   * leave text the components have already worked out (dates, previews, aria labels) in the old
   * language, and a mixed-direction frame; the reload applies it to everything at once.
   */
  onLanguage(language: string): void {
    this.showContextMenu.set(false);
    if (language === this.languageChoice) return;
    storeLanguage(language);
    window.location.reload();
  }

  onLogout(): void {
    this.showContextMenu.set(false);
    this.authService.logout();
  }

  // ── Create group action (Groups tab) ──

  onCreateGroup(): void {
    this.appStateService.showCreateGroup.set(true);
  }
}
