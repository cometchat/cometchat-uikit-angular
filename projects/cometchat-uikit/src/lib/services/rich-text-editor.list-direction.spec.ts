/**
 * RichTextEditor — a list in the composer takes the direction of its first letter (RTL plan NG3.2).
 *
 * The editor's lines follow their own text in CSS (`unicode-bidi: plaintext`), but a list item
 * can't: its marker stays in the list's direction. So each list gets `dir` from its first letter
 * when that differs from the layout, and none otherwise. The attribute is display-only: it is
 * left out of `getHTML()`.
 *
 * jsdom has no UA stylesheet and doesn't inherit `direction`, so the test sets `style.direction`
 * on the editor's content element as well as `dir` on its container.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RichTextEditor } from './rich-text-editor.class';

describe('RichTextEditor — list direction', () => {
  let editor: RichTextEditor;
  let host: HTMLDivElement;

  function setUp(dir: 'ltr' | 'rtl'): void {
    host = document.createElement('div');
    host.dir = dir;
    host.style.direction = dir;
    document.body.appendChild(host);
    editor = new RichTextEditor({ placeholder: 'Type a message...', editable: true });
    host.appendChild(editor.getElement());
    editor.getContentEditable().style.direction = dir;
  }

  function type(html: string): HTMLElement {
    editor.setHTML(html);
    const ce = editor.getContentEditable();
    ce.dispatchEvent(new Event('input'));
    return ce;
  }

  afterEach(() => {
    if (!editor.isDestroyed()) editor.destroy();
    host.remove();
  });

  describe('in a right-to-left composer', () => {
    beforeEach(() => setUp('rtl'));

    it('gives an English list dir="ltr", and leaves it out of the HTML', () => {
      const ce = type('<ul><li>one</li><li>two</li></ul>');
      expect(ce.querySelector('ul')?.getAttribute('dir')).toBe('ltr');
      expect(editor.getHTML()).not.toContain('dir=');
    });

    it('gives an Arabic list no dir: it already follows the layout', () => {
      const ce = type('<ol><li>واحد</li></ol>');
      expect(ce.querySelector('ol')?.hasAttribute('dir')).toBe(false);
    });

    it('gives a list with no letter yet no dir', () => {
      const ce = type('<ol><li>12</li></ol>');
      expect(ce.querySelector('ol')?.hasAttribute('dir')).toBe(false);
    });
  });

  describe('in a left-to-right composer', () => {
    beforeEach(() => setUp('ltr'));

    it('never adds dir to an English list', () => {
      const ce = type('<ul><li>one</li></ul>');
      expect(ce.querySelector('ul')?.hasAttribute('dir')).toBe(false);
    });

    it('gives an Arabic list dir="rtl"', () => {
      const ce = type('<ul><li>واحد</li></ul>');
      expect(ce.querySelector('ul')?.getAttribute('dir')).toBe('rtl');
    });
  });

  // It runs on every input event, so it must stay cheap as the message grows.
  describe('cost per input event', () => {
    beforeEach(() => setUp('rtl'));

    function styleLookupsWhileTyping(html: string): number {
      editor.setHTML(html);
      const spy = vi.spyOn(window, 'getComputedStyle');
      try {
        editor.getContentEditable().dispatchEvent(new Event('input'));
        return spy.mock.calls.length;
      } finally {
        spy.mockRestore();
      }
    }

    it('looks up no style when the message has no list', () => {
      expect(styleLookupsWhileTyping('<div>one</div><div>two</div>')).toBe(0);
    });

    it('looks up the editor\'s direction once for all the lists directly in it', () => {
      const lookups = styleLookupsWhileTyping(
        '<ul><li>one</li></ul><div>x</div><ol><li>two</li></ol><div>y</div><ul><li>three</li></ul>'
      );
      expect(lookups).toBe(1);
      const ce = editor.getContentEditable();
      expect(Array.from(ce.querySelectorAll('ul, ol')).map((l) => l.getAttribute('dir'))).toEqual([
        'ltr',
        'ltr',
        'ltr',
      ]);
    });

    it('still gives a nested list the direction of its own text', () => {
      editor.setHTML('<ul><li>one<ul><li>واحد</li></ul></li></ul>');
      const ce = editor.getContentEditable();
      ce.dispatchEvent(new Event('input'));
      const [outer, inner] = Array.from(ce.querySelectorAll('ul'));
      expect(outer.getAttribute('dir')).toBe('ltr');
      expect(inner.getAttribute('dir')).toBe('rtl');
    });
  });
});
