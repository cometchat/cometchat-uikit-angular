/**
 * Right-to-left layouts mirror only what is written with logical properties (RTL guard).
 *
 * `margin-inline-start`, `padding-inline-end`, `inset-inline-start`, `border-inline-start`,
 * `text-align: start` follow the direction; `margin-left`, `padding-right`, `left`, `right`,
 * `border-left`, `float: left` and `text-align: left` stay put, so a component that uses them
 * comes out half-mirrored in RTL.
 *
 * The physical declarations left are deliberate: centring (`left: 50%` with a translate), the toast
 * (centred that way, its overrides must target the same property), audio and video players that are
 * always left to right, play-button triangles, and the RTL alignment rules themselves (a side chosen
 * from the parent's direction) with their `text-align: left` fallback for browsers without `:dir()`. Since the guard also counts x translations, these are counted too:
 * the AI assistant's slide-in sidebar (`translateX(100%)`, from before RTL) and the online-status
 * dots (`translate(25%, 25%)`), each with its `:dir(rtl)` mirror (the sidebar's side shadow too),
 * and the audio player's item nudge (always left to right, from before RTL). Templates are checked
 * as well; the `left` bindings there are window coordinates the kit computes for menus, popovers,
 * tooltips and the floating emoji keyboard, with the right-to-left case handled where they're
 * computed. `physical-properties.baseline.json` lists each file's physical declarations one by
 * one: remove a line when you remove one. A new one needs the logical property instead, or, when
 * it must stay physical, a line in the baseline and a comment saying why.
 *
 * Same check as the React kit's `src/styles/__tests__/logicalProperties.spec.ts`.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const LIB = join(__dirname, '..');
const BASELINE: Record<string, string[]> = JSON.parse(
  readFileSync(join(__dirname, 'physical-properties.baseline.json'), 'utf8')
);

/** Stylesheets, templates, and components (for their inline `styles:` and `template:`). */
function stylesheets(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'node_modules' ? [] : stylesheets(path);
    return name.endsWith('.css') || name.endsWith('.component.ts') || name.endsWith('.component.html') ? [path] : [];
  });
}

/**
 * The template strings (backtick literals) of each `key: …` value in a component's source, where
 * the value is one template string or an array of them. The array is read to its matching `]`,
 * skipping over strings, so a `]` inside the CSS (an attribute selector such as `a[href]`) does
 * not end it.
 */
export function templateStringsOf(source: string, key: 'styles' | 'template'): string[] {
  const out: string[] = [];
  const start = new RegExp(`\\b${key}\\s*:\\s*([\\[\`])`, 'g');
  for (let m = start.exec(source); m; m = start.exec(source)) {
    let i = m.index + m[0].length - 1;
    let depth = 0;
    do {
      const char = source[i];
      if (char === '`' || char === "'" || char === '"') {
        let end = i + 1;
        while (end < source.length && source[end] !== char) end += source[end] === '\\' ? 2 : 1;
        if (char === '`') out.push(source.slice(i + 1, end));
        i = end + 1;
      } else {
        if (char === '[') depth++;
        if (char === ']') depth--;
        i++;
      }
    } while (depth > 0 && i < source.length);
    start.lastIndex = i;
  }
  return out;
}

/** The CSS of a stylesheet, or of a component's inline `styles:` template strings. */
export function cssOf(path: string, source: string): string {
  if (path.endsWith('.html')) return '';
  if (!path.endsWith('.ts')) return source;
  return templateStringsOf(source, 'styles').join('\n');
}

/** The template of a `.component.html`, or a component's inline `template:`. */
function templateOf(path: string, source: string): string {
  if (path.endsWith('.html')) return source;
  if (!path.endsWith('.ts')) return '';
  return templateStringsOf(source, 'template').join('\n');
}

const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** Splits a value at top-level spaces (not inside `calc(…)`, `var(…)`). */
function words(value: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let word = '';
  for (const char of value.replace(/\s*!important\s*$/, '')) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (/\s/.test(char) && depth === 0) {
      if (word) out.push(word);
      word = '';
    } else {
      word += char;
    }
  }
  if (word) out.push(word);
  return out;
}

/** A zero length: `0`, `0px`, `0%`. */
const isZero = (word: string | undefined) => word === undefined || /^[-+]?0+(\.0+)?([a-z%]+)?$/i.test(word);

/** `margin`/`padding`/`inset` with four values whose right (2nd) and left (4th) differ. */
function asymmetricBox(value: string): boolean {
  const v = words(value);
  return v.length === 4 && v[1] !== v[3];
}

/**
 * `border-radius` whose corners don't mirror onto themselves: mirroring swaps top-left with
 * top-right and bottom-right with bottom-left. Checked on each side of an elliptical `/`.
 */
function asymmetricRadius(value: string): boolean {
  return value.split('/').some((half) => {
    const v = words(half.trim());
    const [tl, tr = tl, br = tl, bl = tr] = v;
    return tl !== tr || br !== bl;
  });
}

/** A transform that moves along x: `translateX(n)`, or `translate(n, …)`/`translate3d(n, …)` with n ≠ 0. */
function movesAlongX(value: string): boolean {
  return [...value.matchAll(/\b(?:translateX|translate3d|translate)\(([^)]*)\)/gi)].some(
    ([, args = '']) => movesX(args.split(',')[0]?.trim())
  );
}

/** Splits a value at top-level commas (not inside `calc(…)`, `var(…)`, `rgb(…)`). */
function layers(value: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let layer = '';
  for (const char of value) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (char === ',' && depth === 0) {
      out.push(layer.trim());
      layer = '';
    } else {
      layer += char;
    }
  }
  out.push(layer.trim());
  return out;
}

/**
 * A `box-shadow` with a layer whose x offset isn't zero: the shadow falls to one side and doesn't
 * mirror. The x offset is a layer's first length (`inset` and colours are skipped); a layer that
 * is a single `var(…)` can't be read and doesn't count.
 */
function shadowMovesAlongX(value: string): boolean {
  return layers(value.replace(/\s*!important\s*$/, '')).some((layer) => {
    const x = words(layer).find((word) => /^[-+]?(\d|\.\d)/.test(word) || /^calc\(/i.test(word));
    return !isZero(x);
  });
}

/**
 * A move along x that doesn't mirror. `-50%` is left out: it is the centring idiom with
 * `left: 50%`, which is symmetric and already counted by its `left`.
 */
const movesX = (x: string | undefined) => !isZero(x) && x !== '-50%';

/**
 * Physical left/right declarations:
 * - the box properties by name (`margin-left`, `border-right-color`, `left`…) and the corner
 *   radii (`border-top-left-radius`…);
 * - `float`, `clear` and `text-align` with a left or right value;
 * - `background-position` and `transform-origin` that name left or right;
 * - four-value `margin`/`padding`/`inset` with different left and right values, and
 *   `border-radius` whose corners differ between the left and right sides;
 * - a transform or `translate` that moves along x (`translateX(8px)`, `translate(25%, 25%)`),
 *   except the `-50%` centring idiom.
 * Custom properties (`--…-left`) are names, not declarations of a side, and don't count.
 */
const PHYSICAL =
  /(?<![-\w])((?:scroll-)?margin-(?:left|right)|(?:scroll-)?padding-(?:left|right)|border-(?:top|bottom)-(?:left|right)-radius|border-(?:left|right)(?:-[a-z]+)?|left|right|float|clear|text-align|background-position(?:-x)?|transform-origin|transform|translate|(?:scroll-)?margin|(?:scroll-)?padding|inset|border-radius|box-shadow)\s*:\s*([^;{}]+)/g;

function isPhysical(property: string, value: string): boolean {
  switch (property) {
    case 'float':
    case 'clear':
    case 'text-align':
      return /^(left|right)\b/.test(value);
    case 'background-position':
    case 'background-position-x':
    case 'transform-origin':
      return /\b(left|right)\b/.test(value);
    case 'margin':
    case 'padding':
    case 'scroll-margin':
    case 'scroll-padding':
    case 'inset':
      return asymmetricBox(value);
    case 'box-shadow':
      return shadowMovesAlongX(value);
    case 'border-radius':
      return asymmetricRadius(value);
    case 'transform':
      return movesAlongX(value);
    case 'translate':
      return movesX(words(value)[0]);
    default:
      return true;
  }
}

/** Properties that are physical by name, whatever their value. */
const PHYSICAL_BY_NAME =
  /^(?:(?:scroll-)?margin-(?:left|right)|(?:scroll-)?padding-(?:left|right)|border-(?:top|bottom)-(?:left|right)-radius|border-(?:left|right)(?:-[a-z]+)?|left|right)$/;

/**
 * Physical left/right styles in a template:
 * - a style binding for a physical property, `[style.left.px]`, `[style.margin-right]`;
 * - a static `style="…"` attribute, checked like CSS;
 * - a physical key in an `[ngStyle]` object, `{ 'margin-left': … }`.
 * A binding's value is only known at run time, so `[style.text-align]` and the like aren't counted.
 */
export function physicalTemplateStyles(template: string): string[] {
  const found: string[] = [];
  for (const [, property = '', unit = ''] of template.matchAll(/\[style\.([a-z-]+)(\.[a-z%]+)?\]/gi)) {
    if (PHYSICAL_BY_NAME.test(property)) found.push(`[style.${property}${unit}]`);
  }
  for (const [, css = ''] of template.matchAll(/(?<![-\w[.])style\s*=\s*"([^"]*)"/g)) {
    found.push(...physicalDeclarations(css).map((declaration) => `style="${declaration}"`));
  }
  for (const [, object = ''] of template.matchAll(/\[ngStyle\]\s*=\s*"([^"]*)"/g)) {
    for (const [, key = ''] of object.matchAll(/['"]?([a-z-]+)['"]?\s*:/gi)) {
      if (PHYSICAL_BY_NAME.test(key)) found.push(`[ngStyle] ${key}`);
    }
  }
  return found;
}

/** Every physical left/right style of a file: its CSS, inline styles and template. */
function physicalStylesOf(path: string, source: string): string[] {
  return [...physicalDeclarations(cssOf(path, source)), ...physicalTemplateStyles(templateOf(path, source))];
}

export function physicalDeclarations(css: string): string[] {
  return [...withoutComments(css).matchAll(PHYSICAL)]
    .map(([, property = '', value = '']) => ({ property, value: value.trim() }))
    .filter(({ property, value }) => isPhysical(property, value))
    .map(({ property, value }) => `${property}: ${value}`);
}

describe('logical properties (RTL guard)', () => {
  it('finds physical declarations and leaves logical ones and custom properties alone', () => {
    expect(
      physicalDeclarations(`
        .a { margin-right: 8px; margin-inline-end: 8px; /* left: 0 */ }
        .b { inset-inline-start: 0; left: 50%; text-align: start; text-align: right; }
        .c { border-left-color: red; float: none; float: left; transform-origin: left; }
        .d { --cometchat-x-margin-left: 4px; margin-inline-start: var(--cometchat-x-margin-left); }
      `)
    ).toEqual([
      'margin-right: 8px',
      'left: 50%',
      'text-align: right',
      'border-left-color: red',
      'float: left',
      'transform-origin: left',
    ]);
  });

  it('finds physical corners, asymmetric shorthands, x translations and left/right origins', () => {
    expect(
      physicalDeclarations(`
        .a { border-top-left-radius: 4px; border-start-start-radius: 4px; }
        .b { border-radius: 0 4px 4px 0; border-radius: 4px; border-radius: 4px 0; border-radius: 0; }
        .c { border-radius: 4px 4px 0 0; border-radius: 2px 4px / 4px 4px; }
        .d { margin: 0 8px 0 4px; margin: 0 8px 0 8px; padding: 1px 2px; inset: 0 auto 0 0; }
        .e { padding: calc(var(--a) * 2) var(--b) 0 var(--b); padding: 0 var(--b, 4px) 0 0; }
        .f { transform: translateX(8px); transform: translateY(8px); transform: translateX(-50%); }
        .g { transform: translate(25%, 25%); transform: translate(0, 25%) rotate(4deg); translate: 4px 0; }
        .h { background-position: left center; background-position: center; transform-origin: right top; }
      `)
    ).toEqual([
      'border-top-left-radius: 4px',
      'border-radius: 0 4px 4px 0',
      'border-radius: 4px 0',
      'border-radius: 2px 4px / 4px 4px',
      'margin: 0 8px 0 4px',
      'inset: 0 auto 0 0',
      'padding: 0 var(--b, 4px) 0 0',
      'transform: translateX(8px)',
      'transform: translate(25%, 25%)',
      'translate: 4px 0',
      'background-position: left center',
      'transform-origin: right top',
    ]);
  });

  it("reads a component's inline styles", () => {
    const source = "@Component({ selector: 'x', styles: [`.a { margin-left: 4px; }`, `.b { right: 0; }`] })";
    expect(physicalDeclarations(cssOf('x.component.ts', source))).toEqual(['margin-left: 4px', 'right: 0']);
  });

  it("reads every inline style, past a ']' inside the CSS", () => {
    const source =
      "@Component({ styles: [`a[href] { color: red; }`, `.b { right: 0; }`], template: `<i [style.left.px]=\"x\"></i>` })";
    expect(physicalDeclarations(cssOf('x.component.ts', source))).toEqual(['right: 0']);
    expect(physicalTemplateStyles(templateStringsOf(source, 'template').join(''))).toEqual(['[style.left.px]']);
  });

  it('finds scroll margins and paddings, and shadows that fall to one side', () => {
    expect(
      physicalDeclarations(`
        .a { scroll-margin-left: 4px; scroll-padding-right: 4px; scroll-margin-inline-start: 4px; }
        .b { scroll-padding: 0 4px 0 0; scroll-margin: 4px; }
        .c { box-shadow: 2px 0 4px red; box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1); }
        .d { box-shadow: inset 0 0 0 1px var(--x), -1px 0 0 var(--y); box-shadow: var(--shadow); box-shadow: none; }
      `)
    ).toEqual([
      'scroll-margin-left: 4px',
      'scroll-padding-right: 4px',
      'scroll-padding: 0 4px 0 0',
      'box-shadow: 2px 0 4px red',
      'box-shadow: inset 0 0 0 1px var(--x), -1px 0 0 var(--y)',
    ]);
  });

  it('finds physical styles in templates: bindings, style attributes and ngStyle keys', () => {
    expect(
      physicalTemplateStyles(`
        <div [style.left.px]="x" [style.inset-inline-start.px]="x" [style.text-align]="a"></div>
        <div style="margin-right: 4px; margin-inline-start: 4px" [attr.style]="s"></div>
        <div [ngStyle]="{ 'padding-left': p, top: t, right: r }"></div>
      `)
    ).toEqual(['[style.left.px]', 'style="margin-right: 4px"', '[ngStyle] padding-left', '[ngStyle] right']);
  });

  it('component stylesheets pick the direction with :dir(), not an ancestor [dir] selector', () => {
    // Emulated encapsulation scopes `[dir='rtl'] .x` to the component's own elements, so a `dir`
    // on the page or on the host never matches it.
    const offenders = stylesheets(LIB)
      .filter((path) => path.endsWith('.component.css'))
      .filter((path) => /(^|[,{}\s])\[dir=['"]?(rtl|ltr)['"]?\]\s+[.#\w]/m.test(withoutComments(readFileSync(path, 'utf8'))))
      .map((path) => relative(LIB, path));
    expect(offenders).toEqual([]);
  });

  it('the physical left/right styles of each file are exactly the ones in the baseline', () => {
    // Listed one by one, not counted, so swapping one deliberate declaration for another new one
    // shows up as well.
    const found = Object.fromEntries(
      stylesheets(LIB)
        .map((path) => [relative(LIB, path), physicalStylesOf(path, readFileSync(path, 'utf8'))] as const)
        .filter(([, list]) => list.length > 0)
        .sort(([a], [b]) => a.localeCompare(b))
    );
    expect(found).toEqual(BASELINE);
  });
});
