/**
 * Utility functions for CometChatContextMenu component.
 */
import { Placement } from '../../../Enums/Enums';
import { isMobileDevice } from '../../../utils/util';

/**
 * Returns true when running inside a Storybook docs-mode iframe.
 */
export function isContextMenuDocsMode(): boolean {
  try {
    return window.parent !== window;
  } catch {
    return false;
  }
}

/**
 * Finds the nearest [data-cometchat-container] ancestor, or falls back to
 * the topmost element with the 'cometchat' class.
 */
export function getContextMenuTopElement(startEl: HTMLElement | null): HTMLElement | null {
  let current: HTMLElement | null = startEl;

  while (current) {
    if (current.hasAttribute?.('data-cometchat-container')) return current;
    current = current.parentElement;
  }

  current = startEl;
  let topMostElement: HTMLElement | null = null;
  while (current) {
    if (current.classList?.contains('cometchat')) topMostElement = current;
    current = current.parentElement;
  }

  return topMostElement;
}

/**
 * Determines the available placement for the context menu based on available space.
 */
export function getContextMenuPlacement(
  rect: DOMRect,
  height: number,
  placement: Placement,
  useParentContainer: boolean,
  forceStaticPlacement: boolean,
  parentViewRef: HTMLElement | null
): Placement {
  if (forceStaticPlacement) return placement;

  const spaceAbove = rect.top;
  const parentViewRect = parentViewRef?.getBoundingClientRect();
  const spaceBelow = parentViewRect ? parentViewRect.bottom - rect.bottom : 0;

  if (!useParentContainer) {
    if (isMobileDevice()) {
      return spaceBelow >= height + 10 ? Placement.bottom : Placement.top;
    }
    return placement;
  }

  if (!parentViewRect) return placement;

  if (spaceBelow >= height + 10) return Placement.bottom;
  if (spaceAbove >= height + 10) return Placement.top;
  return placement;
}

/**
 * Resolves the `placement` a host asked for to the physical side the menu opens on.
 *
 * Hosts pass `left`/`right` meaning the side towards the content the menu belongs to: a list row's
 * trailing menu opens `left`, inwards; an incoming bubble's options open `right`, away from it.
 * In a right-to-left layout everything is mirrored, so those sides swap (RTL NG1.2). LTR is unchanged,
 * and `top`/`bottom` never change.
 */
export function resolveContextMenuPlacement(placement: Placement, isRtl: boolean): Placement {
  if (!isRtl) return placement;
  if (placement === Placement.left) return Placement.right;
  if (placement === Placement.right) return Placement.left;
  return placement;
}

/**
 * Calculates the position style for the context menu.
 *
 * `availablePlacement` is physical (see `resolveContextMenuPlacement`). `isRtl` mirrors the
 * horizontal alignment of a `top`/`bottom` menu: it lines up with the trigger's start edge, its left
 * in LTR and its right in RTL, and extends towards the end.
 */
export function calculateContextMenuPosition(
  rect: DOMRect,
  menuDimensions: { width: number; height: number },
  parentRect: DOMRect | null,
  availablePlacement: Placement,
  positioningStrategy: 'viewport' | 'parent' | 'centered',
  forceStaticPlacement: boolean,
  useParentHeight: boolean,
  isRtl = false
): Record<string, string> {
  const { width, height } = menuDimensions;
  const padding = 10;

  if (forceStaticPlacement) {
    return calculateStaticPosition(rect, width, height, availablePlacement, padding, isRtl);
  }

  if (positioningStrategy === 'parent' && parentRect) {
    return calculateParentStrategyPosition(
      rect, width, height, parentRect, availablePlacement, padding, useParentHeight, isRtl
    );
  }

  if (positioningStrategy === 'centered' && parentRect) {
    return calculateCenteredPosition(rect, width, height, parentRect, availablePlacement, padding);
  }

  return calculateViewportStrategyPosition(rect, width, height, availablePlacement, padding, isRtl);
}

function calculateStaticPosition(
  rect: DOMRect, width: number, height: number, placement: Placement, padding: number, isRtl: boolean
): Record<string, string> {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const positionStyle: Record<string, string> = {};

  // Above or below: aligned with the trigger's start edge (its right in RTL).
  const startAlignedLeft = isRtl ? rect.right - width : rect.left;
  let left = rect.left;
  let top = rect.top;

  switch (placement) {
    case Placement.top: top = rect.top - height - padding; left = startAlignedLeft; break;
    case Placement.bottom: top = rect.bottom + padding; left = startAlignedLeft; break;
    case Placement.left: top = rect.top; left = rect.left - width - padding; break;
    case Placement.right: top = rect.top; left = rect.right + padding; break;
    default: top = rect.top; left = rect.left - width - padding; break;
  }

  if (left < padding) left = padding;
  if (left + width > viewportWidth - padding) left = viewportWidth - width - padding;
  if (top < padding) top = padding;
  if (top + height > viewportHeight - padding) top = viewportHeight - height - padding;

  positionStyle['top'] = `${top}px`;
  positionStyle['left'] = `${left}px`;
  return positionStyle;
}

function calculateParentStrategyPosition(
  rect: DOMRect, width: number, height: number, parentRect: DOMRect,
  placement: Placement, padding: number, useParentHeight: boolean, isRtl: boolean
): Record<string, string> {
  const positionStyle: Record<string, string> = {};

  if ([Placement.top, Placement.bottom].includes(placement)) {
    if (useParentHeight) {
      positionStyle['top'] = placement === Placement.bottom
        ? `${Math.min(parentRect.bottom - height, rect.bottom + padding)}px`
        : `${Math.max(parentRect.top, rect.top - height - padding)}px`;
    } else {
      positionStyle['top'] = placement === Placement.bottom
        ? `${rect.bottom + padding}px`
        : `${rect.top - height - padding}px`;
    }
    let adjustedLeft: number;
    if (isRtl) {
      // Mirror of the LTR rule: right edges aligned, kept inside the parent's left edge.
      adjustedLeft = Math.min(parentRect.right, rect.right) - width;
      adjustedLeft = Math.max(adjustedLeft, parentRect.left + padding);
    } else {
      adjustedLeft = Math.max(parentRect.left, rect.left);
      adjustedLeft = Math.min(adjustedLeft, parentRect.right - width - padding);
    }
    positionStyle['left'] = `${adjustedLeft}px`;
  } else {
    positionStyle['left'] = placement === Placement.left
      ? `${Math.max(parentRect.left, rect.left - width - padding)}px`
      : `${Math.min(parentRect.right - width, rect.right + padding)}px`;

    if (useParentHeight) {
      let adjustedTop = Math.max(parentRect.top, rect.top);
      adjustedTop = Math.min(adjustedTop, parentRect.bottom - height - padding);
      positionStyle['top'] = `${adjustedTop}px`;
    } else {
      // Level with the trigger, but inside the window: a menu taller than the room below it
      // (a short window, or 150% zoom) moves up rather than running off the bottom edge.
      let adjustedTop = Math.min(rect.top, window.innerHeight - height - padding);
      adjustedTop = Math.max(adjustedTop, padding);
      positionStyle['top'] = `${adjustedTop}px`;
    }
  }

  return positionStyle;
}

function calculateCenteredPosition(
  rect: DOMRect, width: number, height: number, parentRect: DOMRect,
  placement: Placement, padding: number
): Record<string, string> {
  const positionStyle: Record<string, string> = {};

  if (placement === Placement.top) {
    positionStyle['top'] = `${rect.top - height - padding}px`;
  } else if (placement === Placement.bottom) {
    positionStyle['top'] = `${rect.bottom + padding}px`;
  }

  const menuLeft = rect.left + rect.width / 2 - width / 2;
  if (menuLeft < parentRect.left) {
    positionStyle['left'] = `${parentRect.left + padding}px`;
  } else if (menuLeft + width > parentRect.right) {
    positionStyle['left'] = `${parentRect.right - width - padding}px`;
  } else {
    positionStyle['left'] = `${menuLeft}px`;
  }

  return positionStyle;
}

function calculateViewportStrategyPosition(
  rect: DOMRect, width: number, height: number, placement: Placement, padding: number, isRtl: boolean
): Record<string, string> {
  const viewportHeight = window.innerHeight;
  const viewportWidth = window.innerWidth;
  const positionStyle: Record<string, string> = {};

  if ([Placement.top, Placement.bottom].includes(placement)) {
    positionStyle['top'] = placement === Placement.bottom
      ? `${rect.bottom + height + padding > viewportHeight ? rect.top - height - padding : rect.bottom + padding}px`
      : `${rect.top - height - padding < 0 ? rect.bottom + padding : rect.top - height - padding}px`;
    if (isRtl) {
      // Mirror of the LTR rule: right edge just past the trigger's, kept off both edges.
      const left = rect.right + padding - width;
      positionStyle['left'] = left < 0
        ? `${padding}px`
        : `${Math.min(left, viewportWidth - width - padding)}px`;
    } else {
      positionStyle['left'] = rect.left + width - padding > viewportWidth
        ? `${viewportWidth - width - padding}px`
        : `${rect.left - padding}px`;
    }
  } else {
    positionStyle['left'] = placement === Placement.left
      ? `${rect.left - width - padding < 0 ? rect.right + padding : rect.left - width - padding}px`
      : `${rect.right + width + padding > viewportWidth ? rect.left - width - padding : rect.right + padding}px`;
    positionStyle['top'] = rect.top + height - padding > viewportHeight
      ? `${viewportHeight - height - padding}px`
      : `${rect.top - padding}px`;
  }

  return positionStyle;
}
