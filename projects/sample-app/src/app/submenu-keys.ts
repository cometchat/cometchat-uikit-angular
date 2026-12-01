/**
 * What ← / → do on an item of the Chats header menu that opens its choices in place (Language,
 * Kit direction), following the kit's menus: the forward arrow (→ in a left-to-right menu, ← in a
 * right-to-left one) opens the choices and moves into them; the back arrow closes them and returns
 * to the item. `null`: the key does nothing there.
 */
export function submenuArrowAction(
  key: string,
  { rtl, onTrigger, open }: { rtl: boolean; onTrigger: boolean; open: boolean }
): 'open' | 'close' | null {
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return null;
  const forward = (key === 'ArrowRight') !== rtl;
  if (forward) return onTrigger ? 'open' : null;
  return open ? 'close' : null;
}
