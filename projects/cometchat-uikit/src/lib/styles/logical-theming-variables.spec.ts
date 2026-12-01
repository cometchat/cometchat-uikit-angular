/**
 * Theming variables named `-left` / `-right` that set a start or end side (RTL guard).
 *
 * Right to left, such a variable applies to the opposite physical side from what its name says,
 * so an app that themes it needs to know. The RTL docs list each one; this check fails when a
 * stylesheet feeds one into a logical property (`inset-inline-start`, `margin-inline-end`, …)
 * and the docs don't list it.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const LIB = join(__dirname, '..');
const DOCS = join(__dirname, '../../../../../docs/customization/right-to-left.mdx');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'node_modules' ? [] : sources(path);
    return name.endsWith('.css') || name.endsWith('.component.ts') ? [path] : [];
  });
}

/** `--cometchat-…-left` / `-right` variables used in a start/end (logical) declaration. */
export function logicalSideVariables(css: string): string[] {
  const found = new Set<string>();
  const declaration = /[a-z-]*-inline(?:-start|-end)?[a-z-]*\s*:[^;{}]*/g;
  for (const [decl] of css.matchAll(declaration)) {
    for (const [, name] of decl.matchAll(/var\((--cometchat-[a-z0-9-]*-(?:left|right))\b/g)) found.add(name);
  }
  return [...found];
}

describe('theming variables named left or right that follow the direction', () => {
  it('finds a -left variable in a logical declaration, and ignores a physical one', () => {
    expect(logicalSideVariables('.a { inset-inline-start: var(--cometchat-x-left, 0); }')).toEqual(['--cometchat-x-left']);
    expect(logicalSideVariables('.a { margin-inline-end: var(--cometchat-x-margin-right); }')).toEqual(['--cometchat-x-margin-right']);
    expect(logicalSideVariables('.a { left: var(--cometchat-x-left, 0); }')).toEqual([]);
  });

  it('lists every one of them in the RTL docs', () => {
    const docs = readFileSync(DOCS, 'utf8');
    const missing: string[] = [];
    for (const file of sources(LIB)) {
      for (const name of logicalSideVariables(readFileSync(file, 'utf8'))) {
        if (!docs.includes('`' + name + '`')) missing.push(`${name} (${relative(LIB, file)})`);
      }
    }
    expect(missing, 'Add these to "Theming Variables Named Left or Right" in docs/customization/right-to-left.mdx').toEqual([]);
  });
});
