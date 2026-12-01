/**
 * Utility functions for CometChatPopover component.
 */
import { Placement } from '../../../Enums/Enums';

/**
 * Returns true when running inside a Storybook docs-mode iframe.
 * In docs mode the URL contains 'viewMode=docs'.
 */
export function isDocsMode(): boolean {
  try {
    return window.location.search.includes('viewMode=docs');
  } catch {
    return false;
  }
}

/**
 * Finds the nearest [data-cometchat-container] ancestor, or falls back to
 * the topmost element with the 'cometchat' class.
 */
export function getTopMostCometChatElement(startEl: HTMLElement): HTMLElement | undefined {
  let current = startEl as HTMLElement;

  // Prefer the nearest [data-cometchat-container] ancestor
  while (current) {
    if (current.hasAttribute?.('data-cometchat-container')) return current;
    current = current.parentElement as HTMLElement;
  }

  // Fall back to topmost .cometchat element
  current = startEl;
  let topMostElement: HTMLElement | null = null;
  while (current) {
    if (current.classList?.contains('cometchat')) topMostElement = current;
    current = current.parentElement as HTMLElement;
  }

  return topMostElement || undefined;
}

/**
 * Resolves the `placement` a host asked for to the physical side the popover opens on.
 *
 * `left`/`right` are written for a left-to-right layout; in a right-to-left one everything is
 * mirrored, so they swap (RTL NG1.2): an incoming bubble's reaction list that opens `right`, away
 * from the bubble, opens leftwards in RTL. LTR is unchanged, and `top`/`bottom` never change.
 */
export function resolvePopoverPlacement(placement: Placement, isRtl: boolean): Placement {
  if (!isRtl) return placement;
  if (placement === Placement.left) return Placement.right;
  if (placement === Placement.right) return Placement.left;
  return placement;
}

/**
 * Determines the best placement for the popover based on available space.
 *
 * `placement` is physical (see `resolvePopoverPlacement`). When it has no room, the fallbacks are
 * tried above, below, then the start side before the end side: left then right in LTR, right then
 * left when `isRtl`.
 */
export function getAvailablePlacement(
  rect: DOMRect,
  height: number,
  placement: Placement,
  useParentContainer: boolean,
  parentViewRef: HTMLElement | undefined,
  isRtl = false
): Placement {
  const startSide = isRtl ? Placement.right : Placement.left;
  const endSide = isRtl ? Placement.left : Placement.right;
  const spaceAbove = rect.top;
  const spaceBelow = window.innerHeight - rect.bottom;
  const spaceLeft = rect.left;
  const spaceRight = window.innerWidth - rect.right;

  const effectiveUseParent = useParentContainer || isDocsMode();

  if (effectiveUseParent && parentViewRef) {
    const parentRect = parentViewRef.getBoundingClientRect();
    const spaceAboveParent = rect.top - parentRect.top;
    const spaceBelowParent = parentRect.bottom - rect.bottom;
    const spaceLeftParent = rect.left - parentRect.left;
    const spaceRightParent = parentRect.right - rect.right;
    const offset = 10;

    if (placement === Placement.top && spaceAboveParent >= height + offset) return Placement.top;
    if (placement === Placement.bottom && spaceBelowParent >= height + offset) return Placement.bottom;
    if (placement === Placement.left && spaceLeftParent >= height + 10) return Placement.left;
    if (placement === Placement.right && spaceRightParent >= height + 10) return Placement.right;

    if (spaceAboveParent >= height + 10) return Placement.top;
    if (spaceBelowParent >= height + 10) return Placement.bottom;
    const spaceStartParent = isRtl ? spaceRightParent : spaceLeftParent;
    const spaceEndParent = isRtl ? spaceLeftParent : spaceRightParent;
    if (spaceStartParent >= height + 10) return startSide;
    if (spaceEndParent >= height + 10) return endSide;
  }

  if (placement === Placement.top && spaceAbove >= height + 10) return Placement.top;
  if (placement === Placement.bottom && spaceBelow >= height + 10) return Placement.bottom;
  if (placement === Placement.left && spaceLeft >= height + 10) return Placement.left;
  if (placement === Placement.right && spaceRight >= height + 10) return Placement.right;

  if (spaceAbove >= height + 10) return Placement.top;
  if (spaceBelow >= height + 10) return Placement.bottom;
  const spaceStart = isRtl ? spaceRight : spaceLeft;
  const spaceEnd = isRtl ? spaceLeft : spaceRight;
  if (spaceStart >= height + 10) return startSide;
  if (spaceEnd >= height + 10) return endSide;

  return placement;
}

/**
 * A popover kept inside its container horizontally (`constrainHorizontal`) can't open beside a
 * trigger that sits near the container's edge: pulled back inside, it would cover the trigger
 * (ENG-41607, the composer's attachment menu in a short window). It opens above or below
 * instead, on the side with more room, and scrolls there if it is too tall.
 */
export function placementInsideContainer(
  rect: DOMRect,
  width: number,
  parentRect: DOMRect,
  placement: Placement,
  offset = 10
): Placement {
  let room: number;
  if (placement === Placement.left) room = rect.left - parentRect.left;
  else if (placement === Placement.right) room = parentRect.right - rect.right;
  else return placement;
  if (room >= width + offset) return placement;
  return rect.top >= window.innerHeight - rect.bottom ? Placement.top : Placement.bottom;
}

/** Keeps a popover `width` wide inside the viewport, 10px from each edge, when it fits. */
function clampToViewport(left: number, width: number, viewportWidth: number): number {
  if (width + 20 > viewportWidth) return left;
  return Math.max(10, Math.min(left, viewportWidth - width - 10));
}

/** Below this much room, a popover is left at its own height rather than squeezed to a sliver. */
const MIN_VERTICAL_ROOM = 48;

/**
 * The room for a popover opened above or below its trigger: the space on that side, less the
 * gap to the trigger and a 10px margin from the window's edge. `null` for a side placement, or
 * when there is too little room to be worth capping to.
 */
export function verticalRoom(rect: DOMRect, placement: Placement, offset = 10): number | null {
  let room: number;
  if (placement === Placement.top) room = rect.top - offset - 10;
  else if (placement === Placement.bottom) room = window.innerHeight - rect.bottom - offset - 10;
  else return null;
  return room >= MIN_VERTICAL_ROOM ? Math.floor(room) : null;
}

/**
 * Caps a popover opened above or below its trigger to the room on that side (ENG-41607), so
 * content taller than the room scrolls inside the popover instead of running off the window or
 * covering its trigger. An app's own `--cometchat-popover-content-max-height` still applies when
 * it is smaller. Returns the height the popover will show at, to place it by.
 */
function capToVerticalRoom(
  positionStyle: Record<string, string>,
  rect: DOMRect,
  height: number,
  placement: Placement,
  offset: number
): number {
  const room = verticalRoom(rect, placement, offset);
  if (room === null) return height;
  positionStyle['maxHeight'] =
    `min(var(--cometchat-popover-content-max-height, calc(100vh - 20px)), ${room}px)`;
  return Math.min(height, room);
}

/**
 * Calculates viewport-based popover position style.
 */
export function calculateViewportPosition(
  rect: DOMRect,
  height: number,
  width: number,
  availablePlacement: Placement,
  offset = 10,
  align: 'center' | 'start' = 'center',
  isRtl = false
): Record<string, string> {
  const viewportHeight = window.innerHeight;
  const viewportWidth = window.innerWidth;
  const positionStyle: Record<string, string> = {};
  // Above or below the trigger: centred on it, or lined up with its start edge (its left in LTR,
  // its right in RTL), as the React kit's popover does.
  const verticalLeft = align === 'start'
    ? (isRtl ? rect.right - width : rect.left)
    : rect.left + rect.width / 2 - width / 2;

  if (availablePlacement === Placement.top) {
    const shownHeight = capToVerticalRoom(positionStyle, rect, height, availablePlacement, offset);
    // Clamp top to minimum 10px — Safari won't render fixed elements with negative top
    let top = rect.top - shownHeight - offset;
    top = Math.max(10, top);
    positionStyle['top'] = `${top}px`;
    let left = verticalLeft;
    left = Math.max(10, Math.min(left, viewportWidth - width - 10));
    positionStyle['left'] = `${left}px`;
  } else if (availablePlacement === Placement.bottom) {
    capToVerticalRoom(positionStyle, rect, height, availablePlacement, offset);
    positionStyle['top'] = `${rect.bottom + offset}px`;
    let left = verticalLeft;
    left = Math.max(10, Math.min(left, viewportWidth - width - 10));
    positionStyle['left'] = `${left}px`;
  } else if (availablePlacement === Placement.left) {
    // Kept on screen at both edges: a side placement near either edge is pulled back in.
    positionStyle['left'] = `${clampToViewport(rect.left - width - offset, width, viewportWidth)}px`;
    let top = rect.top + rect.height / 2 - height / 2;
    top = Math.max(10, Math.min(top, viewportHeight - height - 10));
    positionStyle['top'] = `${top}px`;
  } else if (availablePlacement === Placement.right) {
    positionStyle['left'] = `${clampToViewport(rect.right + offset, width, viewportWidth)}px`;
    let top = rect.top + rect.height / 2 - height / 2;
    top = Math.max(10, Math.min(top, viewportHeight - height - 10));
    positionStyle['top'] = `${top}px`;
  }

  return positionStyle;
}

/**
 * Calculates parent-container-based popover position style.
 * 
 * @param constrainHorizontal - When true, clamp left so the popover stays within parentRect horizontally
 * @param constrainVertical - When true, clamp top so the popover stays within parentRect vertically
 */
export function calculateParentPosition(
  rect: DOMRect,
  height: number,
  width: number,
  parentRect: DOMRect,
  availablePlacement: Placement,
  inDocsMode: boolean,
  hostRect: DOMRect | null,
  showTooltip: boolean,
  constrainHorizontal = false,
  constrainVertical = false,
  align: 'center' | 'start' = 'center',
  isRtl = false
): Record<string, string> {
  const positionStyle: Record<string, string> = {};
  const offset = !showTooltip ? 10 : 5;
  // Above or below the trigger: centred on it, or lined up with its start edge, as in
  // calculateViewportPosition.
  const verticalLeft = align === 'start'
    ? (isRtl ? rect.right - width : rect.left)
    : rect.left + rect.width / 2 - width / 2;

  if (inDocsMode && hostRect) {
    positionStyle['position'] = 'absolute';
    if (availablePlacement === Placement.top) {
      positionStyle['top'] = `${rect.top - height - offset - hostRect.top}px`;
      let left = verticalLeft;
      left = Math.max(parentRect.left + 10, Math.min(left, parentRect.right - width - 10));
      positionStyle['left'] = `${left - hostRect.left}px`;
    } else if (availablePlacement === Placement.bottom) {
      positionStyle['top'] = `${rect.bottom + offset - hostRect.top}px`;
      let left = verticalLeft;
      left = Math.max(parentRect.left + 10, Math.min(left, parentRect.right - width - 10));
      positionStyle['left'] = `${left - hostRect.left}px`;
    } else if (availablePlacement === Placement.left) {
      positionStyle['left'] = `${rect.left - width - offset - hostRect.left}px`;
      let top = rect.top + rect.height / 2 - height / 2;
      top = Math.max(parentRect.top + 10, Math.min(top, parentRect.bottom - height - 10));
      positionStyle['top'] = `${top - hostRect.top}px`;
    } else if (availablePlacement === Placement.right) {
      positionStyle['left'] = `${rect.right + offset - hostRect.left}px`;
      let top = rect.top + rect.height / 2 - height / 2;
      top = Math.max(parentRect.top + 10, Math.min(top, parentRect.bottom - height - 10));
      positionStyle['top'] = `${top - hostRect.top}px`;
    }
  } else {
    if (availablePlacement === Placement.top) {
      const shownHeight = capToVerticalRoom(positionStyle, rect, height, availablePlacement, offset);
      // Vertical: clamp to parentRect if constrainVertical, else use viewport
      const rawTop = rect.top - shownHeight - offset;
      positionStyle['top'] = constrainVertical
        ? `${Math.max(parentRect.top, rawTop)}px`
        : `${rawTop}px`;
      // Horizontal: clamp to parentRect if constrainHorizontal, else clamp to viewport
      let left = verticalLeft;
      if (constrainHorizontal) {
        left = Math.max(parentRect.left + 10, Math.min(left, parentRect.right - width - 10));
      } else {
        left = Math.max(10, Math.min(left, window.innerWidth - width - 10));
      }
      positionStyle['left'] = `${left}px`;
    } else if (availablePlacement === Placement.bottom) {
      // Kept inside the parent by the height it will show at, as above: a menu capped to the
      // room below must not be pulled up over its trigger by its uncapped height.
      const shownHeight = capToVerticalRoom(positionStyle, rect, height, availablePlacement, offset);
      const rawTop = rect.bottom + offset;
      positionStyle['top'] = constrainVertical
        ? `${Math.min(parentRect.bottom - shownHeight, rawTop)}px`
        : `${rawTop}px`;
      let left = verticalLeft;
      if (constrainHorizontal) {
        left = Math.max(parentRect.left + 10, Math.min(left, parentRect.right - width - 10));
      } else {
        left = Math.max(10, Math.min(left, window.innerWidth - width - 10));
      }
      positionStyle['left'] = `${left}px`;
    } else if (availablePlacement === Placement.left) {
      const rawLeft = rect.left - width - offset;
      positionStyle['left'] = constrainHorizontal
        ? `${Math.max(parentRect.left, rawLeft)}px`
        : `${rawLeft}px`;
      let top = rect.top + rect.height / 2 - height / 2;
      if (constrainVertical) {
        top = Math.max(parentRect.top + 10, Math.min(top, parentRect.bottom - height - 10));
      } else {
        top = Math.max(10, Math.min(top, window.innerHeight - height - 10));
      }
      positionStyle['top'] = `${top}px`;
    } else if (availablePlacement === Placement.right) {
      const rawLeft = rect.right + offset;
      positionStyle['left'] = constrainHorizontal
        ? `${Math.min(parentRect.right - width, rawLeft)}px`
        : `${rawLeft}px`;
      let top = rect.top + rect.height / 2 - height / 2;
      if (constrainVertical) {
        top = Math.max(parentRect.top + 10, Math.min(top, parentRect.bottom - height - 10));
      } else {
        top = Math.max(10, Math.min(top, window.innerHeight - height - 10));
      }
      positionStyle['top'] = `${top}px`;
    }
  }

  return positionStyle;
}

/**
 * Calculates popover position when not using parent height.
 *
 * Horizontally it is centred on the trigger, or, with `align` `'start'`, lined up with the
 * trigger's start edge (its left in LTR, its right in RTL), as in the other paths; then kept
 * 10px inside the parent.
 */
export function calculateNoParentHeightPosition(
  rect: DOMRect,
  popoverWidth: number,
  popoverHeight: number,
  parentRect: { left: number; right: number },
  placement: Placement,
  align: 'center' | 'start' = 'center',
  isRtl = false
): Record<string, string> {
  const positionStyle: Record<string, string> = {};

  if (placement === Placement.top) {
    positionStyle['top'] = `${rect.top - popoverHeight - 10}px`;
  } else if (placement === Placement.bottom) {
    positionStyle['top'] = `${rect.bottom + 10}px`;
  }

  const popoverLeft =
    align === 'start'
      ? isRtl
        ? rect.right - popoverWidth
        : rect.left
      : rect.left + rect.width / 2 - popoverWidth / 2;
  if (popoverLeft < parentRect.left) {
    positionStyle['left'] = `${parentRect.left + 10}px`;
  } else if (popoverLeft + popoverWidth > parentRect.right) {
    positionStyle['left'] = `${parentRect.right - popoverWidth - 10}px`;
  } else {
    positionStyle['left'] = `${popoverLeft}px`;
  }

  return positionStyle;
}

/**
 * Returns all focusable elements within a container.
 */
export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selectors = [
    'button:not([disabled])',
    '[href]',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ];
  return Array.from(container.querySelectorAll(selectors.join(', '))) as HTMLElement[];
}
