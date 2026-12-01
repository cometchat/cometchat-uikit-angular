/**
 * Layout direction on kit components, base components and overlays (RTL plan NG1.3,
 * QA rows 26–32). Stand-in components follow the exact pattern every public and base
 * component uses (the same `hostDirectives` entry), so these tests don't need the SDK.
 */
import { Component, TemplateRef, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CometChatBaseLayoutDirectionDirective,
  CometChatLayoutDirectionDirective,
} from './layout-direction.directive';
import { setGlobalLayoutDirection } from './layout-direction';
import type { CometChatTextDirection } from './layout-direction';
import { CometChatAvatarComponent } from '../components/base-elements/cometchat-avatar/cometchat-avatar.component';
import { CometChatButtonComponent } from '../components/base-elements/cometchat-button/cometchat-button.component';

/** Stand-in for a public kit component. */
@Component({
  selector: 'cometchat-test-kit',
  standalone: true,
  hostDirectives: [{ directive: CometChatLayoutDirectionDirective, inputs: ['layoutDirection'] }],
  template: '<ng-content />',
})
class KitComponent {}

/** Stand-in for a kit component that declares a base component in its own template. */
@Component({
  selector: 'cometchat-test-kit-with-base',
  standalone: true,
  imports: [CometChatAvatarComponent],
  hostDirectives: [{ directive: CometChatLayoutDirectionDirective, inputs: ['layoutDirection'] }],
  template: '<cometchat-avatar name="Ana" />',
})
class KitWithBaseComponent {}

/** Stand-in for a base component. */
@Component({
  selector: 'cometchat-test-base',
  standalone: true,
  hostDirectives: [CometChatBaseLayoutDirectionDirective],
  template: '',
})
class BaseComponent {}

/**
 * Stand-in for a kit component that portals an overlay out of its DOM, as the context menu
 * does: the overlay is declared in the opener's template, then moved to `document.body`.
 */
@Component({
  selector: 'cometchat-test-kit-overlay',
  standalone: true,
  imports: [KitComponent],
  hostDirectives: [{ directive: CometChatLayoutDirectionDirective, inputs: ['layoutDirection'] }],
  template: '<cometchat-test-kit class="overlay" />',
})
class KitWithOverlayComponent {}

/**
 * Stand-in for a kit component that renders an app's custom view (`leadingView`, `subtitleView`):
 * the template is declared in the app, so its injector has no kit component in it.
 */
@Component({
  selector: 'cometchat-test-kit-with-view',
  standalone: true,
  imports: [NgTemplateOutlet],
  hostDirectives: [{ directive: CometChatLayoutDirectionDirective, inputs: ['layoutDirection'] }],
  template: '<div class="slot"><ng-container *ngTemplateOutlet="view()" /></div>',
})
class KitWithViewComponent {
  readonly view = input<TemplateRef<unknown> | null>(null);
}

function render<T>(template: string, imports: unknown[], state: Partial<T> = {}) {
  @Component({ standalone: true, imports: imports as never[], template })
  class Host {
    dir = signal<CometChatTextDirection | undefined>(undefined);
    outer = signal<CometChatTextDirection | undefined>(undefined);
  }
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  Object.assign(fixture.componentInstance, state);
  fixture.detectChanges();
  return fixture;
}

const q = (root: HTMLElement, sel: string) => root.querySelector(sel) as HTMLElement;

describe('layoutDirection on components', () => {
  afterEach(() => {
    setGlobalLayoutDirection('auto');
    TestBed.resetTestingModule();
  });

  it("writes no dir with global 'auto' and nothing set (QA row 32)", () => {
    const f = render('<cometchat-test-kit><cometchat-test-base /></cometchat-test-kit>', [KitComponent, BaseComponent]);
    expect(q(f.nativeElement, 'cometchat-test-kit').hasAttribute('dir')).toBe(false);
    expect(q(f.nativeElement, 'cometchat-test-base').hasAttribute('dir')).toBe(false);
  });

  it('follows the global setting (QA row 26)', () => {
    setGlobalLayoutDirection('rtl');
    const f = render('<cometchat-test-kit />', [KitComponent]);
    expect(q(f.nativeElement, 'cometchat-test-kit').getAttribute('dir')).toBe('rtl');
  });

  it('lets the input override the global setting (QA row 27)', () => {
    setGlobalLayoutDirection('rtl');
    const f = render('<cometchat-test-kit layoutDirection="ltr" />', [KitComponent]);
    expect(q(f.nativeElement, 'cometchat-test-kit').getAttribute('dir')).toBe('ltr');
  });

  it('updates when the input changes', () => {
    const f = render('<cometchat-test-kit [layoutDirection]="dir()" />', [KitComponent]);
    const kit = q(f.nativeElement, 'cometchat-test-kit');
    expect(kit.hasAttribute('dir')).toBe(false);
    f.componentInstance.dir.set('rtl');
    f.detectChanges();
    expect(kit.getAttribute('dir')).toBe('rtl');
    f.componentInstance.dir.set(undefined);
    f.detectChanges();
    expect(kit.hasAttribute('dir')).toBe(false);
  });

  it('nested components inherit the enclosing setting over the global one (QA row 28)', () => {
    setGlobalLayoutDirection('ltr');
    const f = render(
      '<cometchat-test-kit class="outer" [layoutDirection]="outer()"><cometchat-test-kit class="inner" /></cometchat-test-kit>',
      [KitComponent],
      { outer: signal<CometChatTextDirection | undefined>('rtl') } as never
    );
    expect(q(f.nativeElement, '.outer').getAttribute('dir')).toBe('rtl');
    expect(q(f.nativeElement, '.inner').getAttribute('dir')).toBe('rtl');
  });

  it("a nested component's own input wins over the enclosing one", () => {
    const f = render(
      '<cometchat-test-kit layoutDirection="rtl"><cometchat-test-kit class="inner" layoutDirection="ltr" /></cometchat-test-kit>',
      [KitComponent]
    );
    expect(q(f.nativeElement, '.inner').getAttribute('dir')).toBe('ltr');
  });

  it('reads the global setting at creation; later changes apply to new components only', () => {
    const f = render('<cometchat-test-kit />', [KitComponent]);
    setGlobalLayoutDirection('rtl');
    f.detectChanges();
    expect(q(f.nativeElement, 'cometchat-test-kit').hasAttribute('dir')).toBe(false);
    TestBed.resetTestingModule();
    const g = render('<cometchat-test-kit />', [KitComponent]);
    expect(q(g.nativeElement, 'cometchat-test-kit').getAttribute('dir')).toBe('rtl');
  });

  describe('base components (QA row 29)', () => {
    it('write no dir inside a kit component; the DOM carries it', () => {
      setGlobalLayoutDirection('rtl');
      const f = render('<cometchat-test-kit-with-base layoutDirection="ltr" />', [KitWithBaseComponent]);
      const avatar = q(f.nativeElement, 'cometchat-avatar');
      expect(avatar.hasAttribute('dir')).toBe(false);
      expect(avatar.closest('[dir]')?.getAttribute('dir')).toBe('ltr');
    });

    it("keep an app's dir wrapper (such as an always-LTR element) between them and the kit", () => {
      const f = render(
        '<cometchat-test-kit layoutDirection="rtl"><div dir="ltr"><cometchat-test-base /></div></cometchat-test-kit>',
        [KitComponent, BaseComponent]
      );
      const base = q(f.nativeElement, 'cometchat-test-base');
      expect(base.hasAttribute('dir')).toBe(false);
      expect(base.closest('[dir]')?.getAttribute('dir')).toBe('ltr');
    });

    it('follow the global setting when used on their own', () => {
      setGlobalLayoutDirection('rtl');
      const f = render('<cometchat-avatar name="Ana" /><cometchat-button text="Send" />', [
        CometChatAvatarComponent,
        CometChatButtonComponent,
      ]);
      expect(q(f.nativeElement, 'cometchat-avatar').getAttribute('dir')).toBe('rtl');
      expect(q(f.nativeElement, 'cometchat-button').getAttribute('dir')).toBe('rtl');
    });

    it("write nothing on their own with global 'auto'", () => {
      const f = render('<cometchat-avatar name="Ana" />', [CometChatAvatarComponent]);
      expect(q(f.nativeElement, 'cometchat-avatar').hasAttribute('dir')).toBe(false);
    });
  });

  describe("components in an app's custom view (QA rows 27/29)", () => {
    const view = (outer: string, inner: string) =>
      `<cometchat-test-kit-with-view ${outer} [view]="t" /><ng-template #t>${inner}</ng-template>`;
    const parts = '<cometchat-avatar name="Q A" /><cometchat-test-kit class="nested" />';
    const imports = [KitWithViewComponent, KitComponent, CometChatAvatarComponent];

    it("follow the component they sit inside, not the global setting (row 27)", () => {
      setGlobalLayoutDirection('rtl');
      const f = render(view('layoutDirection="ltr"', parts), imports);
      const avatar = q(f.nativeElement, 'cometchat-avatar');
      expect(avatar.closest('.slot')).not.toBeNull();
      expect(avatar.hasAttribute('dir')).toBe(false);
      expect(avatar.closest('[dir]')?.getAttribute('dir')).toBe('ltr');
      expect(q(f.nativeElement, '.nested').getAttribute('dir')).toBe('ltr');
    });

    it('inherit an outer rtl under a global ltr (row 29)', () => {
      setGlobalLayoutDirection('ltr');
      const f = render(view('layoutDirection="rtl"', parts), imports);
      expect(q(f.nativeElement, 'cometchat-avatar').closest('[dir]')?.getAttribute('dir')).toBe('rtl');
      expect(q(f.nativeElement, '.nested').getAttribute('dir')).toBe('rtl');
    });

    it('inherit the global setting through a component that has none of its own', () => {
      setGlobalLayoutDirection('rtl');
      const f = render(view('', parts), imports);
      expect(q(f.nativeElement, 'cometchat-test-kit-with-view').getAttribute('dir')).toBe('rtl');
      expect(q(f.nativeElement, 'cometchat-avatar').hasAttribute('dir')).toBe(false);
      expect(q(f.nativeElement, '.nested').getAttribute('dir')).toBe('rtl');
    });

    it('keep their own input', () => {
      setGlobalLayoutDirection('ltr');
      const f = render(view('layoutDirection="rtl"', '<cometchat-test-kit class="nested" layoutDirection="ltr" />'), imports);
      expect(q(f.nativeElement, '.nested').getAttribute('dir')).toBe('ltr');
    });

    it("follow a change of the outer component's input", () => {
      setGlobalLayoutDirection('rtl');
      const f = render(view('[layoutDirection]="outer()"', parts), imports, {
        outer: signal<CometChatTextDirection | undefined>('ltr'),
      } as never);
      const nested = q(f.nativeElement, '.nested');
      expect(nested.getAttribute('dir')).toBe('ltr');
      f.componentInstance.outer.set('rtl');
      f.detectChanges();
      expect(nested.getAttribute('dir')).toBe('rtl');
    });

    it("write nothing with global 'auto' and nothing set", () => {
      const f = render(view('', parts), imports);
      expect(q(f.nativeElement, 'cometchat-avatar').hasAttribute('dir')).toBe(false);
      expect(q(f.nativeElement, '.nested').hasAttribute('dir')).toBe(false);
    });

    it('a base component outside any kit component still follows the global setting', () => {
      setGlobalLayoutDirection('rtl');
      const f = render(`${view('layoutDirection="ltr"', '')}<cometchat-avatar class="alone" name="Ana" />`, imports);
      expect(q(f.nativeElement, '.alone').getAttribute('dir')).toBe('rtl');
    });
  });

  it("an overlay moved out of the opener's DOM keeps the opener's direction (QA row 30)", () => {
    const f = render('<cometchat-test-kit-overlay layoutDirection="rtl" />', [KitWithOverlayComponent]);
    const overlay = q(f.nativeElement, '.overlay');
    document.body.appendChild(overlay);
    try {
      f.detectChanges();
      expect(overlay.getAttribute('dir')).toBe('rtl');
    } finally {
      overlay.remove();
    }
  });
});
