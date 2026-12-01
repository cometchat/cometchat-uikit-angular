import {
  Component,
  Input,
  Output,
  EventEmitter,
  ElementRef,
  ViewChild,
  OnInit,
  OnDestroy,
  ChangeDetectorRef,
  inject,
  AfterViewInit,
  HostListener,
  QueryList,
  ViewChildren,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '../../../resources/CometChatLocalize';
import { Placement } from '../../../Enums/Enums';
import { CometChatActionsIcon, CometChatActionsView, CometChatOption } from '../../../modals';
import {
  getNextIndex,
  getNavigationDirection,
  isActivationKey,
  isEscapeKey,
  isTabKey,
} from '../../../utils/keyboard-utils';
import { CometChatBaseLayoutDirectionDirective } from '../../../utils/layout-direction.directive';
import { isRtlElement } from '../../../utils/layout-direction';
import { isMirroredIcon } from '../../../utils/mirrored-icons';

// Re-export type for backward compatibility
export type { ContextMenuItem } from './cometchat-context-menu.types';
import type { ContextMenuItem } from './cometchat-context-menu.types';
import {
  isContextMenuDocsMode,
  getContextMenuTopElement,
  getContextMenuPlacement,
  calculateContextMenuPosition,
  resolveContextMenuPlacement,
} from './cometchat-context-menu.utils';

/**
 * Width to position against before the dropdown has been laid out and can be
 * measured, used only when `--cometchat-context-menu-menu-width` cannot be
 * resolved. The stylesheet is the source of truth — see resolveMenuWidth.
 */
const DEFAULT_MENU_WIDTH = 205;

/** Breathing room kept between a nested flyout and the edge of the box it must stay in. */
const GROUP_FLYOUT_EDGE_MARGIN = 8;

/**
 * Width to assume when the flyout has not been laid out yet.
 *
 * Matches the `min-width` the stylesheet guarantees, so a decision made before
 * layout is the same one a measurement would produce for the narrowest flyout.
 */
const GROUP_FLYOUT_MIN_WIDTH = 180;

/**
 * CometChatContextMenu displays menu data in a required format.
 * Accepts a data array and topMenuSize to specify how many items are visible by default.
 */
@Component({
  selector: 'cometchat-context-menu',
  hostDirectives: [CometChatBaseLayoutDirectionDirective],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './cometchat-context-menu.component.html',
  styleUrls: ['./cometchat-context-menu.component.css'],
})
export class CometChatContextMenuComponent implements OnInit, OnDestroy, AfterViewInit {
  @Input({ transform: (v: ContextMenuItem[] | null | undefined): ContextMenuItem[] => v ?? [] }) data: ContextMenuItem[] = [];
  @Input() topMenuSize = 2;
  @Input() moreIconHoverText?: string;
  /**
   * Where the dropdown opens relative to its trigger. `left`/`right` are written for a
   * left-to-right layout and mirror in a right-to-left one (read from the trigger's computed
   * direction): a menu that opens `left`, towards the start, opens rightwards in RTL.
   */
  @Input() placement: Placement = Placement.left;
  @Input() closeOnOutsideClick = false;
  @Input() disableBackgroundInteraction = false;
  @Input() useParentContainer = false;
  @Input() useParentHeight = false;
  @Input() forceStaticPlacement = false;
  /**
   * Anchor the dropdown to this component's own box instead of to the "…"
   * button inside it.
   *
   * The "…" is the LAST control in a hover column that also holds the quick
   * options, so anchoring to it opens the dropdown a full column-width away
   * from whatever the column belongs to. Hosts that sit their column flush
   * against their content — the message bubble — set this so the dropdown lands
   * against the content instead, overlapping the quick options rather than
   * clearing them.
   */
  @Input() anchorToHost = false;

  @Output() optionClick = new EventEmitter<ContextMenuItem>();
  /**
   * Fires when the dropdown opens or closes. A host that renders this menu only
   * on hover needs it: the dropdown portals to document.body, so reaching for
   * it moves the pointer off the host, and without this the host unmounts the
   * menu before anything in it can be clicked.
   */
  @Output() openChange = new EventEmitter<boolean>();

  @ViewChild('moreButtonRef') moreButtonRef!: ElementRef<HTMLDivElement>;
  @ViewChild('subMenuRef') subMenuRef!: ElementRef<HTMLDivElement>;
  @ViewChild('groupFlyoutRef') groupFlyoutRef?: ElementRef<HTMLDivElement>;
  @ViewChildren('menuItemRef') menuItemRefs!: QueryList<ElementRef<HTMLDivElement>>;
  @ViewChildren('topMenuItemRef') topMenuItemRefs!: QueryList<ElementRef<HTMLDivElement>>;

  showSubMenu = false;
  positionStyle: Record<string, string> = {};
  private positionPreCalculated = false;
  focusedItemIndex = -1;
  focusedTopMenuIndex = -1;

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly hostRef: ElementRef<HTMLElement> = inject(ElementRef);
  private parentViewRef: HTMLElement | null = null;
  private resizeTimeoutRef: ReturnType<typeof setTimeout> | null = null;
  private boundHandleClickOutside: (event: MouseEvent) => void;
  private boundHandleOtherMenuOpen: (event: Event) => void;
  private readonly instanceId = Math.random().toString(36).substring(2);

  constructor() {
    this.boundHandleClickOutside = this.handleClickOutside.bind(this);
    this.boundHandleOtherMenuOpen = this.handleOtherMenuOpen.bind(this);
  }

  ngOnInit(): void {
    if (this.closeOnOutsideClick) {
      document.addEventListener('click', this.boundHandleClickOutside);
    }
    document.addEventListener('cometchat-context-menu-open', this.boundHandleOtherMenuOpen);
  }

  ngAfterViewInit(): void {
    if (this.useParentContainer) {
      this.parentViewRef = getContextMenuTopElement(this.moreButtonRef?.nativeElement);
    }
  }

  ngOnDestroy(): void {
    document.removeEventListener('click', this.boundHandleClickOutside);
    document.removeEventListener('cometchat-context-menu-open', this.boundHandleOtherMenuOpen);
    window.removeEventListener('resize', this.boundHandleResize);
    if (this.resizeTimeoutRef) clearTimeout(this.resizeTimeoutRef);
    // If sub-menu was portaled to body, move it back before Angular destroys the view
    if (this.subMenuRef?.nativeElement && this.subMenuRef.nativeElement.parentElement === document.body) {
      this.subMenuRef.nativeElement.remove();
    }
  }

  private handleOtherMenuOpen(event: Event): void {
    const detail = (event as CustomEvent).detail;
    if (detail?.instanceId !== this.instanceId && this.showSubMenu) {
      this.closeSubMenu();
    }
  }

  private boundHandleResize = this.handleResize.bind(this);

  @HostListener('keydown', ['$event'])
  handleKeydown(event: KeyboardEvent): void {
    if (!this.showSubMenu) {
      const isMoreButton = this.moreButtonRef?.nativeElement === event.target;
      if (isMoreButton && isActivationKey(event)) { event.preventDefault(); this.handleMenuClick(event); }
      return;
    }

    // This handler is bound both as a @HostListener and on the (portaled) submenu
    // element. Stop propagation so it is not invoked twice (which would double-step
    // arrow navigation when the submenu is not portaled out of the host).
    event.stopPropagation();

    if (isEscapeKey(event)) {
      event.preventDefault();
      this.closeSubMenu();
      this.moreButtonRef?.nativeElement?.focus();
      return;
    }

    if (isTabKey(event)) { this.closeSubMenu(); return; }

    // Logical arrows: "right" is forward (→ in LTR, ← in RTL), the side a group's flyout opens on.
    // With the submenu not rendered yet, the element the key was pressed on gives the direction,
    // as in the radio button, so the arrows don't fall back to physical ones in RTL.
    const direction = getNavigationDirection(
      event,
      this.subMenuRef?.nativeElement ?? (event.currentTarget as Element | null)
    );

    // Focus inside an open group's flyout: the arrows move within it, back closes it.
    const flyoutItems = this.groupFlyoutItems();
    const flyoutIndex = flyoutItems.indexOf(document.activeElement as HTMLElement);
    if (flyoutIndex >= 0) {
      if (direction === 'down' || direction === 'up') {
        event.preventDefault();
        flyoutItems[getNextIndex(flyoutIndex, direction, flyoutItems.length, { wrap: true })].focus();
      } else if (direction === 'left') {
        event.preventDefault();
        this.closeGroupToAnchor();
      } else if (direction === 'right') {
        event.preventDefault();
      }
      // Enter, Space and Escape on a flyout item are handled by onGroupChildKeydown.
      return;
    }

    if (direction === 'right' || direction === 'left') {
      event.preventDefault();
      const index = this.focusedMenuItemIndex();
      const item = index >= 0 ? this.subMenu[index] : undefined;
      if (direction === 'right' && item && this.hasChildren(item)) this.openGroupWithFocus(item);
      else if (direction === 'left') this.closeGroup();
      return;
    }

    if (direction === 'down' || direction === 'up') {
      event.preventDefault();
      this.closeGroup();
      const items = this.menuItemRefs.toArray();
      if (items.length === 0) return;
      const activeEl = document.activeElement as HTMLElement;
      const currentIndex = items.findIndex(ref => ref.nativeElement === activeEl);
      const baseIndex = currentIndex >= 0 ? currentIndex : this.focusedItemIndex;
      const nextIndex = getNextIndex(baseIndex, direction, items.length, { wrap: true });
      this.focusedItemIndex = nextIndex;
      this.focusItemAtIndex(nextIndex);
      return;
    }

    if (isActivationKey(event)) {
      event.preventDefault();
      const activeEl = document.activeElement as HTMLElement;
      const items = this.menuItemRefs.toArray();
      const domIndex = items.findIndex(ref => ref.nativeElement === activeEl);
      const index = domIndex >= 0 ? domIndex : this.focusedItemIndex;
      if (index >= 0 && index < this.subMenu.length) {
        const item = this.subMenu[index];
        // From the keyboard a group opens with focus on its first item, so its actions can be reached.
        if (this.hasChildren(item)) this.openGroupWithFocus(item);
        else this.onMenuItemClick(item);
      }
      return;
    }
  }

  /** Index in the submenu of the focused top-level item, or -1. */
  private focusedMenuItemIndex(): number {
    return this.menuItemRefs.toArray().findIndex((ref) => ref.nativeElement === document.activeElement);
  }

  /** The items of the open group's flyout, in order (empty when none is open). */
  private groupFlyoutItems(): HTMLElement[] {
    const flyout = this.groupFlyoutRef?.nativeElement;
    return flyout ? Array.from(flyout.querySelectorAll<HTMLElement>('[role="menuitem"]')) : [];
  }

  /** Opens a group's flyout and focuses its first item (keyboard). */
  private openGroupWithFocus(item: ContextMenuItem): void {
    this.openGroup(item);
    this.groupFlyoutItems()[0]?.focus();
  }

  /** Closes the open group's flyout and returns focus to the group item it belongs to. */
  private closeGroupToAnchor(): void {
    const anchorId = this.openGroupId;
    this.closeGroup();
    const anchor = this.menuItemRefs.toArray().find((ref) => ref.nativeElement.id === anchorId);
    anchor?.nativeElement.focus();
  }

  private focusItemAtIndex(index: number): void {
    const items = this.menuItemRefs.toArray();
    if (items[index]) items[index].nativeElement.focus();
  }

  private originalSubMenuParent: HTMLElement | null = null;

  /**
   * Outside the opener's DOM the sub-menu would take the page's direction. When the opener's
   * differs (a kit `layoutDirection` setting), carry it across (RTL NG1.3: overlays get the
   * opener's dir). Recomputed on every open and written only when it differs, so a stale
   * value never outlives a direction change.
   */
  private carryOpenerDirection(subMenu: HTMLElement, opener: HTMLElement | null): void {
    subMenu.removeAttribute('dir');
    if (!opener) return;
    const openerDirection = getComputedStyle(opener).direction;
    if (openerDirection !== getComputedStyle(document.body).direction) {
      subMenu.setAttribute('dir', openerDirection);
    }
  }

  private closeSubMenu(): void {
    this.showSubMenu = false;
    this.openChange.emit(false);
    // A flyout cannot outlive the list it hangs off.
    this.openGroupId = null;
    // Move sub-menu back from document.body to its original parent
    if (this.subMenuRef?.nativeElement && this.originalSubMenuParent) {
      this.subMenuRef.nativeElement.removeAttribute('dir');
      this.originalSubMenuParent.appendChild(this.subMenuRef.nativeElement);
      this.originalSubMenuParent = null;
    }
    this.positionStyle = {};
    this.positionPreCalculated = false;
    this.focusedItemIndex = -1;
    window.removeEventListener('resize', this.boundHandleResize);
    this.cdr.detectChanges();
  }

  get topMenu(): ContextMenuItem[] {
    return this.data.slice(0, this.topMenuSize > 0 ? this.topMenuSize - 1 : 0);
  }

  get subMenu(): ContextMenuItem[] {
    return this.data.slice(this.topMenuSize > 0 ? this.topMenuSize - 1 : 0);
  }

  get shouldShowMoreButton(): boolean {
    return this.data.length > this.topMenu.length;
  }

  /**
   * The menu's width before it has been measured.
   *
   * Read from `--cometchat-context-menu-menu-width` so the stylesheet stays the
   * single source of truth: the constant below is only a last resort for when
   * the property cannot be resolved. Hard-coding it here meant a theme that
   * retuned the width silently pushed a left-opening menu off by the
   * difference, with nothing but a comment to catch it.
   */
  private resolveMenuWidth(): number {
    const el = this.subMenuRef?.nativeElement ?? this.moreButtonRef?.nativeElement;
    if (!el) return DEFAULT_MENU_WIDTH;
    try {
      const raw = getComputedStyle(el).getPropertyValue('--cometchat-context-menu-menu-width');
      const parsed = Number.parseFloat(raw);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MENU_WIDTH;
    } catch {
      return DEFAULT_MENU_WIDTH;
    }
  }

  private handleClickOutside(event: MouseEvent): void {
    if (this.moreButtonRef?.nativeElement &&
        !this.moreButtonRef.nativeElement.contains(event.target as Node)) {
      // Route through closeSubMenu rather than clearing the flag directly: it
      // also emits `openChange(false)`, clears `openGroupId` and returns the
      // flyout to its original parent. Skipping it left hosts that track
      // `openChange` believing the menu was still open — a conversation row
      // would keep its trailing menu trigger visible for good.
      this.closeSubMenu();
      this.cdr.detectChanges();
    }
  }

  private handleResize(): void {
    if (this.resizeTimeoutRef) clearTimeout(this.resizeTimeoutRef);
    this.resizeTimeoutRef = setTimeout(() => {
      if (this.showSubMenu) this.getPopoverPositionStyle();
    }, 100);
  }

  handleMenuClick(event?: Event): void {
    if (event) event.stopPropagation();
    this.showSubMenu = !this.showSubMenu;
    this.openChange.emit(this.showSubMenu);

    if (this.showSubMenu) {
      document.dispatchEvent(new CustomEvent('cometchat-context-menu-open', {
        detail: { instanceId: this.instanceId },
      }));

      if (!this.positionPreCalculated) this.getPopoverPositionStyle();
      this.cdr.detectChanges();

      // Portal the sub-menu to document.body to escape any overflow:hidden
      // ancestors that clip position:fixed elements.
      requestAnimationFrame(() => {
        this.getPopoverPositionStyle();
        if (this.subMenuRef?.nativeElement && this.subMenuRef.nativeElement.parentElement !== document.body) {
          this.originalSubMenuParent = this.subMenuRef.nativeElement.parentElement;
          this.carryOpenerDirection(this.subMenuRef.nativeElement, this.originalSubMenuParent);
          document.body.appendChild(this.subMenuRef.nativeElement);
        }
      });

      if (this.useParentContainer && !this.useParentHeight) {
        window.addEventListener('resize', this.boundHandleResize);
      }

      this.focusedItemIndex = 0;
      requestAnimationFrame(() => this.focusItemAtIndex(0));
    } else {
      this.closeSubMenu();
    }
  }

  onMenuItemClick(item: ContextMenuItem, event?: Event): void {
    if (event) event.stopPropagation();
    // A group holds actions rather than being one: opening it is the whole
    // interaction, so it must not close the menu or emit a selection.
    //
    // Opens rather than toggles. Pointer input reaches a group by hovering it,
    // which has already opened the flyout by the time the click lands — so a
    // toggle here would close what the hover just opened and read as the click
    // doing nothing at all.
    if (this.hasChildren(item)) {
      this.openGroup(item);
      return;
    }
    this.closeSubMenu();
    this.closeGroup();
    this.optionClick.emit(item);
    if ('onClick' in item && typeof item.onClick === 'function') item.onClick(0);
  }

  // ==================== Nested groups ====================

  /** Id of the group whose flyout is open, or null. One at a time. */
  openGroupId: string | null = null;

  hasChildren(item: ContextMenuItem): boolean {
    return !!(item as CometChatActionsIcon).children?.length;
  }

  childrenOf(item: ContextMenuItem): CometChatActionsIcon[] {
    return (item as CometChatActionsIcon).children ?? [];
  }

  /**
   * True when the flyout opens towards the inline START (left in LTR, right in RTL)
   * because the end side has no room.
   */
  groupFlyoutFlipped = false;

  /**
   * Inline `inset-inline-start` for the flyout, in px from the anchor's start
   * edge, when neither side of the menu can hold it — a narrow window, where
   * flipping just swaps which edge does the clipping. Null whenever a side fits
   * and CSS can place it.
   */
  groupFlyoutShift: number | null = null;

  openGroup(item: ContextMenuItem): void {
    this.openGroupId = this.getItemId(item);
    // Measure from the default side, then decide; starting flipped would make
    // the measurement describe a position we are trying to choose.
    this.groupFlyoutFlipped = false;
    this.groupFlyoutShift = null;
    this.cdr.detectChanges();
    this.alignGroupFlyout();
  }

  /**
   * Open the flyout towards the inline end (right in LTR, left in RTL), and flip it to
   * the start side when the end side would run off screen.
   *
   * Which side has room depends on where the MENU sits, not on how wide the
   * window is — a menu near the edge of a wide window overflows exactly as it
   * would on a narrow one. So this measures the rendered flyout instead of
   * relying on a width breakpoint, and only flips when the other side can
   * actually hold it, since flipping into a clipped edge fixes nothing.
   *
   * The direction is read from the anchor row: the menu is portaled to
   * document.body but carries its opener's `dir` (see carryOpenerDirection), so
   * this matches the logical sides the stylesheet places the flyout on. With
   * `useParentContainer` the flyout stays inside the same container as the menu,
   * as well as the window: a side that spills out of it can be painted over by a
   * neighbouring panel even though the window has room.
   */
  private alignGroupFlyout(): void {
    const flyout = this.groupFlyoutRef?.nativeElement;
    const anchor = flyout?.parentElement;
    if (!flyout || !anchor) return;

    // `offsetWidth` is 0 while any ancestor is still `display: none`, and the
    // submenu this flyout lives in is exactly that until it opens. A zero makes
    // every overflow test below pass trivially, so the flyout stayed on the
    // end side and was clipped — fall back to the width the stylesheet guarantees.
    const width = flyout.offsetWidth || GROUP_FLYOUT_MIN_WIDTH;
    const rect = anchor.getBoundingClientRect();
    const rtl = isRtlElement(anchor);
    const margin = GROUP_FLYOUT_EDGE_MARGIN;
    const room = (bounds: { left: number; right: number }) => {
      const right = bounds.right - margin - rect.right;
      const left = rect.left - bounds.left - margin;
      return { end: rtl ? left : right, start: rtl ? right : left };
    };
    // Prefer the menu's container (with `useParentContainer`), so the flyout isn't painted over
    // by a neighbouring panel. When the container can't hold it on either side, use the window
    // instead: opening beside the menu beats being pulled back over the menu itself.
    const container = this.groupFlyoutBoundary();
    const inContainer = room(container);
    const fitsContainer = inContainer.end >= width || inContainer.start >= width;
    const bounds = fitsContainer ? container : { left: 0, right: window.innerWidth };
    const { left: boundLeft, right: boundRight } = bounds;
    const { end: roomEnd, start: roomStart } = fitsContainer ? inContainer : room(bounds);

    // End if it fits, then start. If neither does — a narrow window, where the
    // menu leaves under a flyout's width on either side — flipping only swaps
    // which edge clips, so place it by hand instead: pull it back until its end
    // edge sits inside the boundary. The shift is the distance from the anchor's
    // start edge to the flyout's start edge, measured towards the end.
    let flipped = false;
    let shift: number | null = null;
    if (roomEnd >= width) {
      flipped = false;
    } else if (roomStart >= width) {
      flipped = true;
    } else if (rtl) {
      const clampedRight = Math.min(
        boundRight - margin,
        Math.max(rect.left, boundLeft + margin + width)
      );
      shift = Math.round(rect.right - clampedRight);
    } else {
      const clampedLeft = Math.max(
        boundLeft + margin,
        Math.min(rect.right, boundRight - margin - width)
      );
      shift = Math.round(clampedLeft - rect.left);
    }

    if (flipped === this.groupFlyoutFlipped && shift === this.groupFlyoutShift) return;
    this.groupFlyoutFlipped = flipped;
    this.groupFlyoutShift = shift;
    this.cdr.detectChanges();
  }

  /**
   * The horizontal box the flyout must stay inside: the window, narrowed to the
   * menu's container when `useParentContainer` is set (the same box the menu
   * itself is kept in).
   */
  private groupFlyoutBoundary(): { left: number; right: number } {
    let left = 0;
    let right = window.innerWidth;
    if (this.useParentContainer) {
      const container =
        this.parentViewRef ?? getContextMenuTopElement(this.moreButtonRef?.nativeElement ?? null);
      const box = container?.getBoundingClientRect();
      if (box && box.right > box.left) {
        left = Math.max(left, box.left);
        right = Math.min(right, box.right);
      }
    }
    return { left, right };
  }

  closeGroup(): void {
    if (this.openGroupId === null) return;
    this.openGroupId = null;
    this.groupFlyoutFlipped = false;
    this.groupFlyoutShift = null;
    this.cdr.detectChanges();
  }


  /** Enter and Space activate a child; Escape returns to the group in the parent list. */
  onGroupChildKeydown(event: KeyboardEvent, child: ContextMenuItem): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.onMenuItemClick(child, event);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeGroupToAnchor();
    }
  }

  onMoreButtonMouseEnter(): void {
    this.getPopoverPositionStyle();
    this.positionPreCalculated = true;
  }

  onOverlayClick(event: MouseEvent): void {
    event.stopPropagation();
    this.closeSubMenu();
  }

  isActionsView(item: ContextMenuItem): item is CometChatActionsView {
    return item instanceof CometChatActionsView && !!item.customView;
  }

  getIconStyle(item: ContextMenuItem): Record<string, string> {
    if (item.iconURL) {
      return {
        '-webkit-mask': `url(${item.iconURL}) center center no-repeat`,
        '-webkit-mask-size': 'contain',
        display: 'flex',
      };
    }
    return {};
  }

  /** The kit's own directional icons (reply, copy, send privately…) mirror in RTL (NG2.1). */
  isIconMirrored(item: ContextMenuItem): boolean { return isMirroredIcon(item.iconURL); }

  getItemId(item: ContextMenuItem): string { return item.id || ''; }
  getItemTitle(item: ContextMenuItem): string { return item.title || ''; }

  /**
   * Whether the menu lays out right-to-left, read from its trigger (which stays in the
   * opener's DOM when the dropdown is portaled out).
   */
  private isRtl(): boolean {
    return isRtlElement(this.moreButtonRef?.nativeElement ?? this.hostRef?.nativeElement);
  }

  private getPopoverPositionStyle(): void {
    const effectiveUseParent = this.useParentContainer || isContextMenuDocsMode();

    if (effectiveUseParent) {
      this.parentViewRef = this.parentViewRef || getContextMenuTopElement(this.moreButtonRef?.nativeElement);
      this.calculatePopoverPosition();
      return;
    }

    if (this.useParentHeight) { this.setMenuHeight(); return; }

    const height = this.subMenuRef?.nativeElement?.clientHeight || 48 * this.subMenu.length;
    const width = this.subMenuRef?.nativeElement?.clientWidth || this.resolveMenuWidth();
    const rect = this.moreButtonRef?.nativeElement?.getBoundingClientRect();
    if (!rect) return;

    const rtl = this.isRtl();
    const placement = resolveContextMenuPlacement(this.placement, rtl);
    const availablePlacement = getContextMenuPlacement(
      rect, height, placement, this.useParentContainer, this.forceStaticPlacement, this.parentViewRef
    );
    this.positionStyle = calculateContextMenuPosition(
      rect, { width, height }, null, availablePlacement, 'viewport', this.forceStaticPlacement, this.useParentHeight, rtl
    );
    this.applyHostAnchor(this.positionStyle, width, null, placement);
    this.cdr.detectChanges();
  }

  private calculatePopoverPosition(): void {
    if (!this.moreButtonRef?.nativeElement || !this.parentViewRef) return;

    const height = this.subMenuRef?.nativeElement?.clientHeight || 48 * this.data.length;
    const width = this.subMenuRef?.nativeElement?.clientWidth || DEFAULT_MENU_WIDTH;
    const rect = this.moreButtonRef.nativeElement.getBoundingClientRect();
    const parentViewRect = this.parentViewRef.getBoundingClientRect();
    if (!rect || !parentViewRect) return;

    const rtl = this.isRtl();
    const placement = resolveContextMenuPlacement(this.placement, rtl);
    const availablePlacement = getContextMenuPlacement(
      rect, height, placement, this.useParentContainer, this.forceStaticPlacement, this.parentViewRef
    );
    const positionStyle = calculateContextMenuPosition(
      rect, { width, height }, parentViewRect, availablePlacement, 'parent', this.forceStaticPlacement, this.useParentHeight, rtl
    );

    if (isContextMenuDocsMode() && positionStyle['top'] && positionStyle['left']) {
      const topVal = parseFloat(positionStyle['top']);
      const leftVal = parseFloat(positionStyle['left']);
      if (!isNaN(topVal) && !isNaN(leftVal)) {
        positionStyle['top'] = `${topVal - parentViewRect.top}px`;
        positionStyle['left'] = `${leftVal - parentViewRect.left}px`;
        positionStyle['position'] = 'absolute';
      }
    }

    this.applyHostAnchor(positionStyle, width, parentViewRect, placement);

    this.positionStyle = positionStyle;
    this.cdr.detectChanges();
  }

  /**
   * Re-anchor the dropdown horizontally to the edge of this component's own box
   * that faces the content it belongs to. See `anchorToHost`.
   *
   * Vertical placement is left exactly as computed — the flip between above and
   * below still depends on the room available, and only the sideways offset was
   * ever wrong.
   */
  private applyHostAnchor(
    style: Record<string, string>,
    width: number,
    parentRect: DOMRect | null,
    placement: Placement = resolveContextMenuPlacement(this.placement, this.isRtl())
  ): void {
    if (!this.anchorToHost) return;
    const host = this.hostRef?.nativeElement?.getBoundingClientRect();
    if (!host) return;

    const padding = 10;
    // `placement` is what the HOST asked for (resolved to a physical side for the
    // layout direction), not what the available room settled on, so it still
    // says which side of the content this column sits on: `left` means the menu
    // opens leftwards, i.e. the column is to the content's left and its RIGHT
    // edge is the one touching it.
    let left = placement === Placement.left ? host.right - width : host.left;

    const min = parentRect ? parentRect.left + padding : padding;
    const max = (parentRect ? parentRect.right : window.innerWidth) - width - padding;
    left = Math.max(min, Math.min(left, max));

    style['left'] = `${left}px`;
  }

  private setMenuHeight(): void {
    if (!this.subMenuRef?.nativeElement || !this.moreButtonRef?.nativeElement) return;

    const menuWidth = this.subMenuRef.nativeElement.scrollWidth;
    const menuHeight = this.subMenuRef.nativeElement.scrollHeight;
    const rect = this.moreButtonRef.nativeElement.getBoundingClientRect();
    const parentRect = this.parentViewRef?.getBoundingClientRect() || {
      left: 0, right: window.innerWidth, width: window.innerWidth,
      height: window.innerHeight, top: 0, bottom: window.innerHeight,
      x: 0, y: 0, toJSON: () => ({}),
    };

    const rtl = this.isRtl();
    this.positionStyle = calculateContextMenuPosition(
      rect, { width: menuWidth, height: menuHeight }, parentRect as DOMRect,
      resolveContextMenuPlacement(this.placement, rtl), 'centered', this.forceStaticPlacement,
      this.useParentHeight, rtl
    );
    this.cdr.detectChanges();
  }

  getSubMenuItemIndex(item: ContextMenuItem): number { return this.subMenu.indexOf(item); }

  trackByItem(index: number, item: ContextMenuItem): string {
    return item.id || item.title || index.toString();
  }
}
