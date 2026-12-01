/**
 * CometChatMarkdownRenderer — text direction (RTL plan NG3.2).
 *
 * Code blocks read left to right in every language. Every other block (paragraph, heading,
 * quote, list, list item, table) follows its own text, so an English answer reads left to right
 * in a right-to-left layout, with its bullets, quote bar and columns, and an Arabic one right to
 * left. A block with no letter follows its container.
 */
import { TestBed } from '@angular/core/testing';
import { CometChatMarkdownRenderer } from './cometchat-markdown-renderer.component';

describe('CometChatMarkdownRenderer — text direction', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CometChatMarkdownRenderer] }).compileComponents();
  });

  it('renders a code block with dir="ltr", whatever the layout', () => {
    const host = document.createElement('div');
    host.dir = 'rtl';
    document.body.appendChild(host);
    const fixture = TestBed.createComponent(CometChatMarkdownRenderer);
    host.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput('text', 'مثال:\n\n```ts\nconst a = 1;\n```');
    fixture.detectChanges();
    const pre = (fixture.nativeElement as HTMLElement).querySelector(
      '.cometchat-markdown-renderer__code-block pre'
    );
    expect(pre?.getAttribute('dir')).toBe('ltr');
    expect(pre?.textContent).toContain('const a = 1;');
    host.remove();
  });

  function render(text: string): HTMLElement {
    const fixture = TestBed.createComponent(CometChatMarkdownRenderer);
    fixture.componentRef.setInput('text', text);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it.each([
    ['an English', '# Release notes\n\nThe build is green.\n\n> Ship it on Friday.\n\n- First item.\n- Second item.\n\n| Name | Status |\n| --- | --- |\n| API | Done |', 'ltr'],
    ['an Arabic', '# ملاحظات الإصدار\n\nالبناء ناجح.\n\n> انشره يوم الجمعة.\n\n- البند الأول.\n- البند الثاني.\n\n| الاسم | الحالة |\n| --- | --- |\n| API | تم |', 'rtl'],
  ])('gives every block of %s answer its own direction', (_, text, dir) => {
    const el = render(text);
    for (const cls of ['heading', 'paragraph', 'blockquote', 'unordered-list', 'list-item', 'table-wrapper']) {
      const blocks = el.querySelectorAll(`.cometchat-markdown-renderer__${cls}`);
      expect(blocks.length, cls).toBeGreaterThan(0);
      blocks.forEach((block) => expect(block.getAttribute('dir'), cls).toBe(dir));
    }
  });

  it('leaves a paragraph with no letters to follow its container', () => {
    expect(render('2024 — 12:00').querySelector('p')?.hasAttribute('dir')).toBe(false);
  });

  it('gives each list item its own direction, an item with no letters the list\'s', () => {
    const items = render('- First item.\n- البند الثاني.\n- 2024').querySelectorAll('li');
    expect([...items].map((li) => li.getAttribute('dir'))).toEqual(['ltr', 'rtl', null]);
  });

  it.each([
    ['- First item.\n- Second item.', 'ul', 'ltr'],
    ['1. First item.\n2. Second item.', 'ol', 'ltr'],
    ['- البند الأول.\n- البند الثاني.', 'ul', 'rtl'],
    ['1. البند الأول.\n2. Second item.', 'ol', 'rtl'],
  ])('gives the list %j the direction of its first letter', (text, tag, dir) => {
    // A fixed dir, not "auto": its items carry a dir, which dir="auto" on the list would skip.
    expect(render(text).querySelector(tag)?.getAttribute('dir')).toBe(dir);
  });

  it('leaves a list with no letters to follow its container', () => {
    expect(render('- 2024\n- 2025').querySelector('ul')?.hasAttribute('dir')).toBe(false);
  });

  it('a nested list takes its own first letter', () => {
    const lists = render('- English item\n  - عنصر متداخل').querySelectorAll('ul');
    expect(lists.length).toBe(2);
    expect(lists[0].getAttribute('dir')).toBe('ltr');
    expect(lists[1].getAttribute('dir')).toBe('rtl');
  });
});
