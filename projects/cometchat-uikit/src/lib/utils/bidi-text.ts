/**
 * Text direction helpers for content inside a right-to-left (or mixed) layout (RTL plan NG3.2).
 *
 * The kit lays out in the app's direction, but the text it shows can be in any language: an
 * English message in an Arabic chat, an Arabic name in an English label. These helpers keep such
 * text in its own order without touching the layout:
 * - `isolateForBidi`: wraps a value placed next to other text (a sender name before ":") in
 *   FSI…PDI, the plain-text form of `<bdi>`, when right-to-left text is involved.
 * - `isolateEmailsIn` / `isolateEmailsInHtml`: wraps email addresses in `<bdi dir="ltr">`, so an
 *   address inside right-to-left text is not split and reordered at its punctuation.
 *
 * - `labelDirection`: the UI language's direction, for the kit's own labels ("5 Replies",
 *   "You:"), which read in that direction whatever the layout is. The kit's empty, error and
 *   dialog texts get the same direction from the global stylesheet `styles/text-direction.css`
 *   (from the attribute `CometChatLocalize.init()` writes on the body), with no binding.
 * - `formatCount`: a count in the UI locale's digits.
 *
 * Message text itself takes its direction from its own content in CSS (`unicode-bidi: plaintext`
 * plus `dir="auto"`), and code blocks are always left to right.
 */
import { containsRtl, getGlobalLayoutDirection } from './layout-direction';
import type { CometChatTextDirection } from './layout-direction';
import { CometChatLocalize } from '../resources/CometChatLocalize/cometchat-localize';
import { formatLocaleNumber } from '../resources/CometChatLocalize/localize-helpers';

/** FIRST STRONG ISOLATE and POP DIRECTIONAL ISOLATE: `<bdi>` for plain text (Unicode UAX #9). */
export const FSI = '⁨';
export const PDI = '⁩';

/**
 * @internal
 * Isolates `value` (FSI…PDI) when it or any of the `context` strings has right-to-left text, or
 * the kit's global layout direction is `rtl`, so a name can't reorder the text around it (the
 * ":" after a sender name stays after it). All-left-to-right text in a left-to-right kit is
 * returned unchanged, so LTR output does not gain invisible characters.
 */
export function isolateForBidi(value: string, ...context: string[]): string {
  if (!value) return value;
  const isolate =
    getGlobalLayoutDirection() === 'rtl' || [value, ...context].some(s => containsRtl(s));
  return isolate ? `${FSI}${value}${PDI}` : value;
}

// Bounded and anchored on the left, so a long run before an "@" isn't rescanned from every
// position (it was quadratic: about 750 ms for 40,000 characters). Same pattern as the React kit.
const EMAIL =
  /(?<![\p{L}\p{N}._%+'&-])[\p{L}\p{N}._%+'&-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63})*\.\p{L}{2,63}/gu;
/** Text that is already isolated, or must not be split: links, code, mentions. */
const SKIP = 'a, code, pre, bdi, .cometchat-mentions';

/**
 * @internal
 * Wraps every email address in the text under `root` in `<bdi dir="ltr">`. Works on text nodes
 * only (already unescaped), never on markup or attributes, and skips links, code, mentions and
 * existing `<bdi>`s, so mention and link clicks keep working. Idempotent.
 *
 * @returns The number of addresses wrapped.
 */
export function isolateEmailsIn(root: Element | DocumentFragment): number {
  const doc = root.ownerDocument;
  if (!doc) return 0;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const targets: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (!text.data.includes('@')) continue;
    if (text.parentElement?.closest(SKIP)) continue;
    EMAIL.lastIndex = 0;
    if (EMAIL.test(text.data)) targets.push(text);
  }
  for (const text of targets) {
    const fragment = doc.createDocumentFragment();
    let last = 0;
    EMAIL.lastIndex = 0;
    for (let m = EMAIL.exec(text.data); m; m = EMAIL.exec(text.data)) {
      if (m.index > last) fragment.append(text.data.slice(last, m.index));
      const bdi = doc.createElement('bdi');
      bdi.setAttribute('dir', 'ltr');
      bdi.textContent = m[0];
      fragment.append(bdi);
      last = m.index + m[0].length;
    }
    if (last < text.data.length) fragment.append(text.data.slice(last));
    text.replaceWith(fragment);
  }
  return targets.length;
}

/**
 * @internal
 * `isolateEmailsIn` for an HTML string that is about to be bound with `[innerHTML]`: returns the
 * same HTML with each email address wrapped in `<bdi dir="ltr">`. HTML with no "@" is returned
 * as is, and so is anything outside a browser.
 */
export function isolateEmailsInHtml(html: string): string {
  if (!html || !html.includes('@') || typeof document === 'undefined') return html;
  const template = document.createElement('template');
  template.innerHTML = html;
  // Untouched HTML is returned as written, not re-serialized.
  return isolateEmailsIn(template.content) > 0 ? template.innerHTML : html;
}

/**
 * @internal
 * The direction of the language the kit's strings are shown in (`CometChatLocalize.getDirection()`
 * with no argument, from `getCurrentLanguage()`): a Hebrew browser with no Hebrew strings shows
 * English labels, which read left to right. A label is written in
 * that language, so it reads in its direction whatever the layout is: an English "5 Replies" or
 * "George Alan:" keeps its order in a right-to-left layout, an Arabic one in a left-to-right
 * layout. Bound as the label's `dir`; its place in the layout still follows the layout.
 */
export function labelDirection(): CometChatTextDirection {
  return CometChatLocalize.getDirection();
}

/**
 * @internal
 * A count in the locale's digits ("5" → "٥" in Arabic), for labels such as "5 Replies".
 */
export function formatCount(value: number): string {
  return formatLocaleNumber(value, CometChatLocalize.getDateLocaleLanguage());
}
