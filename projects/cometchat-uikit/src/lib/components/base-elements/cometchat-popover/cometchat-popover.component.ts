import {
  Component,
  Input,
  Output,
  EventEmitter,
  ElementRef,
  ViewChild,
  TemplateRef,
  HostListener,
  OnDestroy,
  AfterViewInit,
  OnInit,
  ChangeDetectorRef,
  inject,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Placement } from '../../../Enums/Enums';
import {
  isDocsMode,
  getTopMostCometChatElement,
  getAvailablePlacement,
  resolvePopoverPlacement,
  calculateViewportPosition,
  calculateParentPosition,
  calculateNoParentHeightPosition,
  getFocusableElements,
  placementInsideContainer,
} from './cometchat-popover.utils';
import { CometChatBaseLayoutDirectionDirective } from '../../../utils/layout-direction.directive';
import { isRtlElement } from '../../../utils/layout-direction';

/**
 * CometChatPopover provides a floating popover positioned relative to a trigger element
 * with viewport-aware positioning and full accessibility support.
 */
@Component({
  selector: 'cometchat-popover',
  hostDirectives: [CometChatBaseLayoutDirectionDirective],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  templateUrl: './cometchat-popover.component.html',
  styleUrls: ['./cometchat-popover.component.css'],
})
export class CometChatPopoverComponent implements OnInit, AfterViewInit, OnDestroy {
  /** Static registry of all currently open popover instances for mutual exclusivity */
  private static openInstances = new Set<CometChatPopoverComponent>();

  private cdr = inject(ChangeDetectorRef);

  /**
   * Where the popover opens relative to its trigger. `left`/`right` are written for a
   * left-to-right layout and mirror in a right-to-left one (read from the trigger's computed
   * direction when the popover opens).
   */
  @Input() placement: Placement = Placement.bottom;
  /**
   * Above or below the trigger: `center` centres the popover on it; `start` lines it up with the
   * trigger's start edge (its left in LTR, its right in RTL), as the React kit's popover does.
   * Applies on every placement path (viewport, parent container, constrained, and with
   * `useParentHeight` off); the popover is then still kept inside the viewport or its parent.
   */
  @Input() align: 'center' | 'start' = 'center';
  @Input() closeOnOutsideClick = true;
  @Input() showOnHover = false;
  @Input() debounceOnHover = 500;
  /**
   * When true, the trigger is inert: click, keyboard, and hover no longer open the
   * popover. Used to disable trigger controls (e.g. the composer's attachment/sticker
   * buttons while editing a message) without unmounting them.
   */
  @Input() disabled = false;
  @Input() content!: TemplateRef<any>;
  @Input() disableBackgroundInteraction = false;
  @Input() useParentContainer = false;
  @Input() useParentHeight = true;
  @Input() showTooltip = false;
  @Input() trapFocus = false;
  @Input() ariaLabel?: string;
  @Input() ariaLabelledBy?: string;
  @Input() ariaDescribedBy?: string;
  @Input() contentStyle: Record<string, string> = {};
  /**
   * When true (and useParentContainer is true), the popover will not overflow
   * the parent container horizontally. Use for popovers that must stay within
   * a bounded horizontal region (e.g. attachment menu in the message composer).
   */
  @Input() constrainHorizontal = false;
  /**
   * When true (and useParentContainer is true), the popover will not overflow
   * the parent container vertically. Use for popovers that must stay within
   * a bounded vertical region (e.g. message bubble context menus in the message list).
   */
  @Input() constrainVertical = false;

  @Output() popoverOpened = new EventEmitter<void>();
  @Output() popoverClosed = new EventEmitter<void>();
  @Output() outsideClick = new EventEmitter<void>();

  isOpen = false;
  isPositioned = false;
  positionStyle: Record<string, string> = {};
  availablePlacement: Placement = Placement.top;

  @ViewChild('popoverRef') popoverRef!: ElementRef<HTMLDivElement>;
  @ViewChild('childRef') childRef!: ElementRef<HTMLDivElement>;

  private hoverTimeout?: number;
  private parentViewRef?: HTMLElement;
  private resizeTimeout?: number;
  private previouslyFocusedElement: HTMLElement | null = null;
  public focusableElements: HTMLElement[] = [];
  private keydownListener: ((event: KeyboardEvent) => void) | null = null;
  private contentResizeObserver: ResizeObserver | null = null;
  private contentResizeFrame: number | null = null;
  private justOpened = false;
  /** The trigger's direction, read once per open: repositioning runs on every scroll and resize. */
  private openedRtl: boolean | null = null;

  Placement = Placement;
  popoverId = `cometchat-popover-${Math.random().toString(36).substr(2, 9)}`;

  ngOnInit(): void {}
  ngAfterViewInit(): void {}

  ngOnDestroy(): void {
    CometChatPopoverComponent.openInstances.delete(this);
    if (this.hoverTimeout) clearTimeout(this.hoverTimeout);
    if (this.resizeTimeout) clearTimeout(this.resizeTimeout);
    if (this.keydownListener) document.removeEventListener('keydown', this.keydownListener);
    this.stopWatchingContentSize();
    if (this.isOpen) this.restoreFocus();
  }

  togglePopover(): void {
    this.isOpen = !this.isOpen;
    if (this.isOpen) {
      this.openPopoverInternal();
    } else {
      this.closePopoverInternal(true);
    }
  }

  openPopover(): void {
    if (!this.isOpen) {
      this.isOpen = true;
      this.openPopoverInternal();
    }
  }

  closePopover(): void {
    if (this.isOpen) {
      this.isOpen = false;
      this.closePopoverInternal(true);
    }
  }

  closePopoverSilently(): void {
    if (this.isOpen) {
      this.isOpen = false;
      this.isPositioned = false;
      CometChatPopoverComponent.openInstances.delete(this);
      this.stopWatchingContentSize();
      this.cleanupFocusTrap();
      this.restoreFocus();
    }
  }

  private openPopoverInternal(): void {
    CometChatPopoverComponent.openInstances.forEach(i => { if (i !== this) i.closePopover(); });
    CometChatPopoverComponent.openInstances.add(this);
    this.isPositioned = false;
    this.openedRtl = null;
    this.justOpened = true;
    setTimeout(() => { this.justOpened = false; }, 0);
    this.saveFocus();
    setTimeout(() => {
      setTimeout(() => {
        this.getPopoverPositionStyle();
        this.watchContentSize();
        this.setupFocusTrap();
        this.focusFirstElement();
      }, 0);
    }, 0);
    this.popoverOpened.emit();
  }

  private closePopoverInternal(emit: boolean): void {
    CometChatPopoverComponent.openInstances.delete(this);
    this.isPositioned = false;
    this.stopWatchingContentSize();
    this.cleanupFocusTrap();
    this.restoreFocus();
    this.cdr.markForCheck();
    this.cdr.detectChanges();
    if (emit) this.popoverClosed.emit();
  }

  onPopoverMouseEnter(): void {
    if (this.hoverTimeout) clearTimeout(this.hoverTimeout);
    if (this.showOnHover && !this.isOpen && !this.disabled) {
      this.hoverTimeout = window.setTimeout(() => this.openPopover(), this.debounceOnHover);
    }
  }

  onPopoverMouseLeave(): void {
    if (this.hoverTimeout) clearTimeout(this.hoverTimeout);
    if (this.showOnHover && this.isOpen) {
      this.hoverTimeout = window.setTimeout(() => this.closePopover(), this.debounceOnHover);
    }
  }

  onChildClick(event: MouseEvent): void {
    event.stopPropagation();
    if (this.disabled) return;
    if (!this.showOnHover) this.togglePopover();
  }

  onChildKeydown(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    if (this.disabled) return;
    if (!this.showOnHover) this.togglePopover();
  }

  @HostListener('document:click', ['$event'])
  handleClickOutside(event: MouseEvent): void {
    if (!this.closeOnOutsideClick || !this.isOpen || this.justOpened || !this.popoverRef) return;
    if (this.popoverRef && this.childRef) {
      const target = event.target as Node;
      if (!this.popoverRef.nativeElement.contains(target) &&
          !this.childRef.nativeElement.contains(target)) {
        this.closePopover();
        this.outsideClick.emit();
      }
    }
  }

  @HostListener('window:resize')
  handleWindowResize(): void {
    if (this.isOpen) {
      if (this.resizeTimeout) clearTimeout(this.resizeTimeout);
      this.resizeTimeout = window.setTimeout(() => {
        requestAnimationFrame(() => this.getPopoverPositionStyle());
      }, 0);
    }
  }

  @HostListener('window:scroll')
  handleWindowScroll(): void {
    if (this.isOpen) requestAnimationFrame(() => this.getPopoverPositionStyle());
  }

  @HostListener('keydown.escape')
  handleEscapeKey(): void {
    if (this.isOpen) this.closePopover();
  }

  getAvailablePlacement(rect: DOMRect, height: number): Placement {
    const rtl = this.isRtl();
    return getAvailablePlacement(
      rect, height, resolvePopoverPlacement(this.placement, rtl), this.useParentContainer, this.parentViewRef, rtl
    );
  }

  /** Whether the trigger lays out right-to-left; read once per open. */
  private isRtl(): boolean {
    if (this.openedRtl === null) {
      this.openedRtl = isRtlElement(this.childRef?.nativeElement);
    }
    return this.openedRtl;
  }

  getPopoverPositionStyle(): void {
    if (!this.popoverRef || !this.childRef) return;

    const effectiveUseParent = this.useParentContainer || isDocsMode();
    const popoverEl = this.popoverRef.nativeElement;
    popoverEl.style.visibility = 'hidden';
    popoverEl.style.display = 'block';
    const height = popoverEl.scrollHeight || popoverEl.offsetHeight;
    const width = popoverEl.scrollWidth || popoverEl.offsetWidth;
    const rect = this.childRef.nativeElement.getBoundingClientRect();
    popoverEl.style.visibility = '';
    popoverEl.style.display = '';

    if (effectiveUseParent) {
      this.parentViewRef = this.parentViewRef || getTopMostCometChatElement(popoverEl);
      this.calculatePopoverPosition();
      return;
    }

    // When constrainHorizontal or constrainVertical is set without useParentContainer,
    // find the parent container for constraint purposes but use viewport for placement.
    if (this.constrainHorizontal || this.constrainVertical) {
      this.parentViewRef = this.parentViewRef || getTopMostCometChatElement(popoverEl);
      if (this.parentViewRef) {
        const parentRect = this.parentViewRef.getBoundingClientRect();
        // Use viewport-based placement (not parent-based) so the menu opens above
        // even when the trigger is at the bottom of the parent container.
        const rtl = this.isRtl();
        let availablePlacement = getAvailablePlacement(
          rect, height, resolvePopoverPlacement(this.placement, rtl), false, undefined, rtl
        );
        if (this.constrainHorizontal) {
          availablePlacement = placementInsideContainer(rect, width, parentRect, availablePlacement);
        }
        this.availablePlacement = availablePlacement;
        this.positionStyle = calculateParentPosition(
          rect, height, width, parentRect, availablePlacement, false, null, this.showTooltip,
          this.constrainHorizontal, this.constrainVertical, this.align, rtl
        );
        this.isPositioned = true;
        this.cdr.detectChanges();
        return;
      }
    }

    const availablePlacement = this.getAvailablePlacement(rect, height);
    this.availablePlacement = availablePlacement;
    this.positionStyle = calculateViewportPosition(rect, height, width, availablePlacement, 10, this.align, this.isRtl());
    this.isPositioned = true;
    this.cdr.detectChanges();
  }

  calculatePopoverPosition(): void {
    if (!this.popoverRef || !this.childRef || !this.parentViewRef) return;

    const popoverEl = this.popoverRef.nativeElement;
    popoverEl.style.visibility = 'hidden';
    popoverEl.style.display = 'block';
    const height = popoverEl.scrollHeight || popoverEl.offsetHeight;
    const width = popoverEl.scrollWidth || popoverEl.offsetWidth;
    const rect = this.childRef.nativeElement.getBoundingClientRect();
    const parentRect = this.parentViewRef.getBoundingClientRect();
    popoverEl.style.visibility = '';
    popoverEl.style.display = '';

    if (!this.useParentHeight) {
      this.setPopoverHeight();
      return;
    }

    const availablePlacement = this.getAvailablePlacement(rect, height);
    this.availablePlacement = availablePlacement;

    const inDocsMode = isDocsMode();
    const hostEl = inDocsMode
      ? (popoverEl.closest('.cometchat-popover') as HTMLElement)
      : null;
    const hostRect = hostEl ? hostEl.getBoundingClientRect() : null;

    this.positionStyle = calculateParentPosition(
      rect, height, width, parentRect, availablePlacement, inDocsMode, hostRect, this.showTooltip,
      this.constrainHorizontal, this.constrainVertical, this.align, this.isRtl()
    );
    this.isPositioned = true;
    this.cdr.detectChanges();
  }

  setPopoverHeight(): void {
    if (!this.popoverRef || !this.childRef) return;
    const popoverWidth = this.popoverRef.nativeElement.scrollWidth;
    const rect = this.childRef.nativeElement.getBoundingClientRect();
    const parentRect = this.parentViewRef?.getBoundingClientRect() || {
      left: 0, right: window.innerWidth, width: window.innerWidth,
    };
    const height = this.popoverRef.nativeElement.scrollHeight;
    this.positionStyle = calculateNoParentHeightPosition(
      rect, popoverWidth, height, parentRect, this.placement, this.align, this.isRtl()
    );
    this.isPositioned = true;
    this.cdr.detectChanges();
  }

  getTopMostCometChatElement(): HTMLElement | undefined {
    if (!this.popoverRef) return undefined;
    return getTopMostCometChatElement(this.popoverRef.nativeElement);
  }

  getPopoverContentStyle(): Record<string, string> {
    const baseStyle = { ...this.positionStyle, ...this.contentStyle };
    if (this.disableBackgroundInteraction && this.isOpen) {
      baseStyle['zIndex'] = '1000';
      baseStyle['pointerEvents'] = 'auto';
    }
    return baseStyle;
  }

  private saveFocus(): void {
    this.previouslyFocusedElement = document.activeElement as HTMLElement;
  }

  private restoreFocus(): void {
    if (this.previouslyFocusedElement && typeof this.previouslyFocusedElement.focus === 'function') {
      setTimeout(() => this.previouslyFocusedElement?.focus(), 0);
    }
  }

  /**
   * Re-position when the content changes size. Content that renders after opening (a deferred
   * block, async data) is measured as 0 high at first, so a top-placed popover would hang below
   * its trigger once the content grows.
   */
  private watchContentSize(): void {
    if (!this.popoverRef || typeof ResizeObserver === 'undefined') return;
    this.stopWatchingContentSize();
    let lastHeight = this.popoverRef.nativeElement.offsetHeight;
    let lastWidth = this.popoverRef.nativeElement.offsetWidth;
    this.contentResizeObserver = new ResizeObserver(() => {
      const el = this.popoverRef?.nativeElement;
      if (!this.isOpen || !el) return;
      if (el.offsetHeight === lastHeight && el.offsetWidth === lastWidth) return;
      lastHeight = el.offsetHeight;
      lastWidth = el.offsetWidth;
      if (this.contentResizeFrame !== null) cancelAnimationFrame(this.contentResizeFrame);
      this.contentResizeFrame = requestAnimationFrame(() => {
        this.contentResizeFrame = null;
        // Closed or destroyed since the resize: nothing to position.
        if (this.isOpen) this.getPopoverPositionStyle();
      });
    });
    this.contentResizeObserver.observe(this.popoverRef.nativeElement);
  }

  private stopWatchingContentSize(): void {
    this.contentResizeObserver?.disconnect();
    this.contentResizeObserver = null;
    if (this.contentResizeFrame !== null) cancelAnimationFrame(this.contentResizeFrame);
    this.contentResizeFrame = null;
  }

  private setupFocusTrap(): void {
    if (!this.trapFocus || !this.popoverRef) return;
    this.focusableElements = getFocusableElements(this.popoverRef.nativeElement);
    this.keydownListener = this.handleKeydownForFocusTrap.bind(this);
    document.addEventListener('keydown', this.keydownListener);
  }

  private cleanupFocusTrap(): void {
    if (this.keydownListener) {
      document.removeEventListener('keydown', this.keydownListener);
      this.keydownListener = null;
    }
    this.focusableElements = [];
  }

  private handleKeydownForFocusTrap(event: KeyboardEvent): void {
    if (!this.trapFocus || !this.isOpen || this.focusableElements.length === 0) return;

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.stopPropagation();
    }

    if (event.key === 'Tab') {
      const first = this.focusableElements[0];
      const last = this.focusableElements[this.focusableElements.length - 1];
      const active = document.activeElement as HTMLElement;
      if (event.shiftKey && active === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
    }
  }

  private focusFirstElement(): void {
    if (!this.trapFocus || !this.popoverRef) return;
    setTimeout(() => {
      if (this.focusableElements.length > 0) this.focusableElements[0].focus();
      else this.popoverRef.nativeElement.focus();
    }, 0);
  }
}
