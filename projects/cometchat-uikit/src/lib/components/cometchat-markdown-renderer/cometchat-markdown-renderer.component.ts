import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  inject,
  output,
  signal,
  WritableSignal,
  input,
  PLATFORM_ID,
  untracked,
} from '@angular/core';
import { safeEffect } from '../../utils/safe-effect';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { CometChatMarkdownParser, MarkdownNode, parseInline } from './cometchat-markdown-parser';
import { CometChatLocalize } from '../../resources/CometChatLocalize/cometchat-localize';
import { HtmlSanitizerService } from '../../services/html-sanitizer.service';
import type { Config as DOMPurifyConfig } from 'dompurify';
import { CometChatLayoutDirectionDirective } from '../../utils/layout-direction.directive';
import { firstStrongDirection } from '../../utils/layout-direction';

/**
 * Walks a MarkdownNode[] AST and produces an HTML string.
 * Code blocks are given a `data-code-block-index` attribute for copy-button wiring.
 */
function renderToHtml(nodes: MarkdownNode[], codeBlockIndex: { value: number }): string {
  let html = '';
  for (const node of nodes) {
    html += renderNode(node, codeBlockIndex);
  }
  return html;
}

function renderChildren(node: MarkdownNode, codeBlockIndex: { value: number }): string {
  if (!node.children?.length) return node.content ?? '';
  return renderToHtml(node.children, codeBlockIndex);
}

/**
 * Recursively parse inline content for nested formatting (e.g. bold containing italic).
 * If the content has no formatting markers it returns the text as-is.
 */
function parseAndRenderInline(content: string, codeBlockIndex: { value: number }): string {
  // Quick check: if there are no formatting markers, just return as-is
  if (!/[*_~`]/.test(content)) return content;
  const nodes = parseInline(content);
  // If parsing produced only a single text node with same content, no nesting found
  if (nodes.length === 1 && nodes[0].type === 'text') return content;
  return renderToHtml(nodes, codeBlockIndex);
}

/**
 * Text direction of the rendered blocks (RTL): each paragraph, heading, quote, list, list item
 * and table follows its own text, so an English answer reads left to right in a right-to-left
 * layout (bullets, quote bar and columns with it) and an Arabic one right to left.
 *
 * The `dir` is the direction of the block's first letter, as `dir="auto"` would pick, but
 * written out: `dir="auto"` skips descendants that have a `dir` (a list would find none in its
 * items), and falls back to left to right without a letter. A block with no letter (only
 * numbers or emoji) gets no `dir` and follows its container.
 */
function blockDirAttr(innerHtml: string): string {
  const dir = firstStrongDirection(innerHtml);
  return dir ? ` dir="${dir}"` : '';
}

function renderNode(node: MarkdownNode, codeBlockIndex: { value: number }): string {
  switch (node.type) {
    case 'heading': {
      const lvl = node.level ?? 1;
      const inner = renderChildren(node, codeBlockIndex);
      return `<h${lvl}${blockDirAttr(inner)} class="cometchat-markdown-renderer__heading cometchat-markdown-renderer__heading--${lvl}">${inner}</h${lvl}>`;
    }
    case 'paragraph': {
      const inner = renderChildren(node, codeBlockIndex);
      return `<p${blockDirAttr(inner)} class="cometchat-markdown-renderer__paragraph">${inner}</p>`;
    }
    case 'bold': {
      const inner = parseAndRenderInline(node.content ?? '', codeBlockIndex);
      return `<strong class="cometchat-markdown-renderer__bold">${inner}</strong>`;
    }
    case 'italic': {
      const inner = parseAndRenderInline(node.content ?? '', codeBlockIndex);
      return `<em class="cometchat-markdown-renderer__italic">${inner}</em>`;
    }
    case 'underline': {
      const inner = parseAndRenderInline(node.content ?? '', codeBlockIndex);
      return `<u class="cometchat-markdown-renderer__underline">${inner}</u>`;
    }
    case 'strikethrough': {
      const inner = parseAndRenderInline(node.content ?? '', codeBlockIndex);
      return `<del class="cometchat-markdown-renderer__strikethrough">${inner}</del>`;
    }
    case 'inlineCode':
      return `<code class="cometchat-markdown-renderer__inline-code">${node.content ?? ''}</code>`;
    case 'codeBlock': {
      const idx = codeBlockIndex.value++;
      const lang = node.lang ?? '';
      const escaped = escapeHtmlContent(node.content ?? '');
      const langLabel = lang
        ? `<span class="cometchat-markdown-renderer__code-lang">${escapeHtmlContent(lang)}</span>`
        : '';
      return (
        `<div class="cometchat-markdown-renderer__code-block">` +
        `<div class="cometchat-markdown-renderer__code-header">` +
        langLabel +
        `<button data-copy-btn data-code-index="${idx}" class="cometchat-markdown-renderer__code-copy-btn" title="${CometChatLocalize.getLocalizedString('markdown_copy_code')}" aria-label="${CometChatLocalize.getLocalizedString('markdown_copy_code')}">` +
        `<span class="cometchat-markdown-renderer__code-copy-icon cometchat-icon--mirror"></span>` +
        `</button>` +
        `</div>` +
        // dir="ltr": code reads left to right in every language (RTL).
        `<pre dir="ltr"><code class="language-${lang}">${escaped}</code></pre>` +
        `</div>`
      );
    }
    case 'blockquote': {
      const inner = renderChildren(node, codeBlockIndex);
      return `<blockquote${blockDirAttr(inner)} class="cometchat-markdown-renderer__blockquote">${inner}</blockquote>`;
    }
    case 'orderedList': {
      const inner = renderChildren(node, codeBlockIndex);
      return `<ol${blockDirAttr(inner)} class="cometchat-markdown-renderer__ordered-list">${inner}</ol>`;
    }
    case 'unorderedList': {
      const inner = renderChildren(node, codeBlockIndex);
      return `<ul${blockDirAttr(inner)} class="cometchat-markdown-renderer__unordered-list">${inner}</ul>`;
    }
    case 'listItem': {
      const inner = renderChildren(node, codeBlockIndex);
      return `<li${blockDirAttr(inner)} class="cometchat-markdown-renderer__list-item">${inner}</li>`;
    }
    case 'link': {
      const href = safeUrl(node.href, SAFE_LINK_SCHEMES) || '#';
      const content = node.content ?? '';
      return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="cometchat-markdown-renderer__link">${content}</a>`;
    }
    case 'image': {
      const src = safeUrl(node.href, SAFE_IMAGE_SCHEMES);
      const alt = node.alt ?? '';
      return `<img src="${src}" alt="${alt}" class="cometchat-markdown-renderer__image" data-img-click="${src}" />`;
    }
    case 'hr':
      return `<hr class="cometchat-markdown-renderer__hr" />`;
    case 'lineBreak':
      return `<br />`;
    case 'table': {
      const headers = node.headers ?? [];
      const rows = node.rows ?? [];
      const headerHtml = headers
        .map((h) => `<th class="cometchat-markdown-renderer__table-header-cell">${h}</th>`)
        .join('');
      const rowsHtml = rows
        .map(
          (row) =>
            `<tr class="cometchat-markdown-renderer__table-row">${row
              .map((cell) => `<td class="cometchat-markdown-renderer__table-cell">${cell}</td>`)
              .join('')}</tr>`
        )
        .join('');
      return (
        // On the wrapper: the columns run, and the table sits, in the direction of its first
        // letter (RTL).
        `<div${blockDirAttr(headerHtml + rowsHtml)} class="cometchat-markdown-renderer__table-wrapper">` +
        `<table class="cometchat-markdown-renderer__table">` +
        `<thead class="cometchat-markdown-renderer__table-head"><tr class="cometchat-markdown-renderer__table-row">${headerHtml}</tr></thead>` +
        `<tbody class="cometchat-markdown-renderer__table-body">${rowsHtml}</tbody>` +
        `</table>` +
        `</div>`
      );
    }
    case 'text':
      return node.content ?? '';
    default:
      return node.content ?? '';
  }
}

// The rendered HTML is trusted (bypassSecurityTrustHtml), so URLs from message text must
// be limited to schemes that can't run script. Browsers ignore ASCII whitespace and control
// characters inside a scheme ("java\tscript:"), so those are stripped before the check.
const SAFE_LINK_SCHEMES = ['http:', 'https:', 'mailto:', 'tel:'];
const SAFE_IMAGE_SCHEMES = ['http:', 'https:'];

/**
 * DOMPurify allow-list for the renderer's own output: exactly the tags and attributes
 * renderToHtml() emits, with URLs limited to the same safe schemes. A second layer behind the
 * parser's escaping and safeUrl(), applied right before the HTML is marked as trusted.
 */
const MARKDOWN_SANITIZE_CONFIG: DOMPurifyConfig = {
  ALLOWED_TAGS: [
    'a', 'blockquote', 'br', 'button', 'code', 'del', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'hr', 'img', 'li', 'ol', 'p', 'pre', 'span', 'strong', 'table', 'tbody', 'td', 'th', 'thead', 'tr',
    'u', 'ul',
  ],
  ALLOWED_ATTR: [
    'alt', 'aria-label', 'class', 'data-code-index', 'data-copy-btn', 'data-img-click', 'dir', 'href',
    'rel', 'src', 'target', 'title',
  ],
  ALLOW_DATA_ATTR: false,
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
};

/** Returns the URL if it is relative or uses an allowed scheme, otherwise ''. */
function safeUrl(url: string | undefined, allowedSchemes: string[]): string {
  if (!url) return '';
  // eslint-disable-next-line no-control-regex
  const compact = url.replace(/[\u0000-\u0020\u007f]/g, '').toLowerCase();
  const scheme = compact.match(/^([a-z][a-z0-9+.-]*):/);
  if (!scheme) return url;
  return allowedSchemes.includes(`${scheme[1]}:`) ? url : '';
}

function escapeHtmlContent(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function collectCodeBlocks(nodes: MarkdownNode[], out: string[]): void {
  for (const node of nodes) {
    if (node.type === 'codeBlock') {
      out.push(node.content ?? '');
    }
    if (node.children?.length) {
      collectCodeBlocks(node.children, out);
    }
  }
}

const _parser = new CometChatMarkdownParser();

/** Internal parse result — HTML string + extracted code block contents. */
interface ParseResult {
  html: string;
  codeContents: string[];
}

@Component({
  selector: 'cometchat-markdown-renderer',
  hostDirectives: [{ directive: CometChatLayoutDirectionDirective, inputs: ['layoutDirection'] }],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule],
  templateUrl: './cometchat-markdown-renderer.component.html',
  styleUrls: ['./cometchat-markdown-renderer.component.css'],
  host: {
    style: 'display: block; min-width: 0; max-width: 100%;',
  },
})
export class CometChatMarkdownRenderer {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly htmlSanitizer = inject(HtmlSanitizerService);
  private readonly platformId = inject(PLATFORM_ID);

  readonly text = input.required<string>();
  readonly streaming = input<boolean>(false);

  readonly imageClick = output<string>();

  /** Tracks copy state per code block (parallel array to parsed code blocks). */
  isCopied: WritableSignal<boolean>[] = [];

  /**
   * Internal computed that parses the AST and produces both the HTML string
   * and the list of raw code block contents. Pure computation — no side effects.
   */
  private readonly _parseResult = computed<ParseResult>(() => {
    const ast = _parser.parse(this.text(), this.streaming());
    const codeContents: string[] = [];
    collectCodeBlocks(ast, codeContents);
    const codeBlockIndex = { value: 0 };
    const html = renderToHtml(ast, codeBlockIndex);
    return { html, codeContents };
  });

  /** Sanitized HTML bound via [innerHTML]. Re-runs only when text() or streaming() changes. */
  readonly renderedHtml = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(
      this.htmlSanitizer.sanitizeWithConfig(this._parseResult().html, MARKDOWN_SANITIZE_CONFIG)
    )
  );

  /** Raw code content per code block — derived from the parse result. */
  readonly codeBlocks = computed<string[]>(() => this._parseResult().codeContents);

  constructor() {
    // Sync isCopied array length whenever the number of code blocks changes.
    // Uses untracked() to avoid circular dependency — we only read codeBlocks()
    // to determine the new length, then mutate the plain array outside the signal graph.
    safeEffect(() => {
      const count = this.codeBlocks().length;
      untracked(() => {
        while (this.isCopied.length < count) {
          this.isCopied.push(signal(false));
        }
        this.isCopied.length = count;
      });
    });
  }

  onContainerClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;

    // Handle copy button clicks
    const copyBtn = target.closest('[data-copy-btn]') as HTMLElement | null;
    if (copyBtn) {
      const indexStr = copyBtn.getAttribute('data-code-index');
      if (indexStr !== null) {
        const idx = parseInt(indexStr, 10);
        this._copyCode(idx);
      }
      return;
    }

    // Handle image clicks
    if (target.tagName === 'IMG') {
      const imgSrc = target.getAttribute('data-img-click') ?? (target as HTMLImageElement).src;
      if (imgSrc) {
        this.imageClick.emit(imgSrc);
      }
    }
  }

  private _copyCode(index: number): void {
    const blocks = this.codeBlocks();
    if (index < 0 || index >= blocks.length) return;
    const code = blocks[index];

    this._writeToClipboard(code);

    const sig = this.isCopied[index];
    if (sig) {
      sig.set(true);
      setTimeout(() => sig.set(false), 2000);
    }
  }

  private _writeToClipboard(text: string): void {
    if (isPlatformBrowser(this.platformId) && navigator?.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {
        // Silently fail per spec: no error surfaced to user
      });
    } else if (isPlatformBrowser(this.platformId)) {
      // Fallback for older browsers
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } catch {
        // Silently fail
      }
      document.body.removeChild(textarea);
    }
  }
}
