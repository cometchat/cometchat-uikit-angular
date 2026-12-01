/**
 * Layout direction (RTL): Angular side.
 *
 * - `CometChatLayoutDirectionDirective` is a host directive on every public kit component.
 *   It exposes the `layoutDirection` input, writes the resolved `dir` on the host element and
 *   provides itself as the scope that components nested inside it inherit from (the Angular
 *   equivalent of React's `CometChatLayoutDirectionScope`).
 * - `CometChatBaseLayoutDirectionDirective` is a host directive on base components, which have
 *   no setting of their own (F2). Inside a kit component they write nothing; the DOM already
 *   carries the enclosing component's `dir`. Used on their own, they follow the global setting.
 *
 * Inheritance goes through the element injector, so it follows where a component is declared,
 * including overlays that render outside the opener's DOM but are declared in its template.
 * A component the app declares in its own template and hands to a kit component as a custom
 * view (`leadingView`, `subtitleView`...) has no kit component in its injector: it inherits from
 * the kit component it sits inside in the DOM instead (QA rows 27/29).
 *
 * Both directives are internal; the public surface is the `layoutDirection` input,
 * `UIKitSettingsBuilder.setLayoutDirection()` and `CometChatUIKit.setLayoutDirection()`.
 */
import {
  Directive,
  DoCheck,
  ElementRef,
  InjectionToken,
  OnInit,
  Signal,
  computed,
  forwardRef,
  inject,
  input,
  signal,
  HostAttributeToken,
} from '@angular/core';
import { getGlobalLayoutDirection, resolveLayoutDirection } from './layout-direction';
import type { CometChatTextDirection } from './layout-direction';

/** @internal A kit component's resolved direction, for the components nested inside it. */
export interface CometChatLayoutDirectionScope {
  /** The resolved direction, or `undefined` when the component follows the app. */
  readonly dir: Signal<CometChatTextDirection | undefined>;
}

/** @internal DI token for the nearest enclosing kit component's direction. */
export const COMETCHAT_LAYOUT_DIRECTION_SCOPE = new InjectionToken<CometChatLayoutDirectionScope>(
  'COMETCHAT_LAYOUT_DIRECTION_SCOPE'
);

/** Each kit component's host element and its scope, so a component can find the one it sits inside in the DOM. */
const scopesByHost = new WeakMap<Element, CometChatLayoutDirectionScope>();

/**
 * The scope of the nearest kit component above `el` in the DOM, or `null`. For components the
 * app declares in a custom view, whose injector has no kit component in it. Read once the
 * component is in place (`ngOnInit`): when it is created, an embedded view is not inserted yet.
 */
function enclosingScopeInDom(el: Element): CometChatLayoutDirectionScope | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const scope = scopesByHost.get(node);
    if (scope) return scope;
  }
  return null;
}

/**
 * The `dir` an app gives a kit element itself: written in the template
 * (`<cometchat-message-list dir="rtl">`), bound (`[attr.dir]="x"`, `[dir]="x"`) or set later by
 * the app's own code.
 *
 * The directives bind `[attr.dir]`, and an attribute binding writes only when its value changes:
 * binding `undefined` (the kit has nothing to set, the default `auto`) removed the app's `dir` on
 * the first check, and an app value written later was overwritten whenever the kit's changed.
 * So the kit binds `its own direction ?? the app's`, and reads the app's from the element on
 * every check (`ngOnInit`, `ngDoCheck`: after the app's bindings on the element, before the
 * kit's host binding). An attribute that is not the direction the kit wrote last was written by
 * the app: it is remembered, and while the kit sets a direction, that is written back, so an
 * explicit kit setting wins, as it does on the React kit's root element. When the kit has
 * nothing to set again, the remembered app value comes back.
 */
class AppDir {
  /** Seeded with a `dir` written in the template, readable before the first check. */
  readonly value = signal<string | null>(inject(new HostAttributeToken('dir'), { optional: true }));

  /** The direction the kit wrote at the last check, if any. */
  private kitWrote: string | undefined;

  constructor(private readonly host: Element) {}

  /** Reads the app's `dir` from the element; `kitDir` is what the kit writes, if anything. */
  check(kitDir: string | undefined): void {
    const attr = this.host.getAttribute('dir');
    const kitWroteThis = this.kitWrote !== undefined && attr === this.kitWrote;
    this.kitWrote = kitDir;
    if (kitWroteThis) return;
    this.value.set(attr);
    // The host binding won't write again while the kit's value is unchanged.
    if (kitDir !== undefined && attr !== kitDir) this.host.setAttribute('dir', kitDir);
  }
}

/** The app's `dir` as a concrete direction, for the components inside it to inherit. */
function asTextDirection(dir: string | null): CometChatTextDirection | undefined {
  return dir === 'ltr' || dir === 'rtl' ? dir : undefined;
}

/**
 * @internal
 * Host directive for public kit components. Applied through `hostDirectives` with the
 * `layoutDirection` input exposed, so apps write `<cometchat-conversations layoutDirection="rtl">`.
 *
 * The global setting is read once, when the component is created (F2 decision 3: no live
 * re-layout). The component's own input and the enclosing component's direction are signals,
 * so changing either updates the `dir` at once.
 */
@Directive({
  // Only ever applied through `hostDirectives`, never by this selector in a template; the
  // repo's `app` prefix rule is for the sample app.
  // eslint-disable-next-line @angular-eslint/directive-selector
  selector: '[cometchatLayoutDirection]',
  standalone: true,
  host: { '[attr.dir]': 'attrDir()' },
  providers: [
    {
      provide: COMETCHAT_LAYOUT_DIRECTION_SCOPE,
      useExisting: forwardRef(() => CometChatLayoutDirectionDirective),
    },
  ],
})
export class CometChatLayoutDirectionDirective
  implements CometChatLayoutDirectionScope, OnInit, DoCheck
{
  /**
   * The component's direction: `'ltr'` or `'rtl'`. Unset, it inherits from the enclosing kit
   * component, then the global setting, then the app.
   */
  readonly layoutDirection = input<CometChatTextDirection | undefined>(undefined);

  private readonly host: Element = inject(ElementRef).nativeElement;

  private readonly parent = inject(COMETCHAT_LAYOUT_DIRECTION_SCOPE, {
    optional: true,
    skipSelf: true,
  });

  /** With no `parent` (declared in the app's custom view): the kit component it sits inside in the DOM. */
  private readonly parentInDom = signal<CometChatLayoutDirectionScope | null>(null);

  private readonly globalAtCreation = getGlobalLayoutDirection();

  private readonly appDir = new AppDir(this.host);

  /** The kit's own direction for this component: its input, the enclosing one's, or the global. */
  private readonly kitDir = computed(() =>
    resolveLayoutDirection({
      own: this.layoutDirection(),
      inherited: (this.parent ?? this.parentInDom())?.dir(),
      global: this.globalAtCreation,
    })
  );

  /** The kit's direction, else the app's own `dir` on the element (for components inside it). */
  readonly dir = computed(() => this.kitDir() ?? asTextDirection(this.appDir.value()));

  /**
   * The attribute: the kit's direction, else the app's own `dir` on the element, kept as written.
   * An explicit kit setting (input, enclosing component, global `ltr`/`rtl`) wins over the app's.
   */
  readonly attrDir = computed(() => this.kitDir() ?? this.appDir.value() ?? undefined);

  constructor() {
    scopesByHost.set(this.host, this);
  }

  ngOnInit(): void {
    if (!this.parent) this.parentInDom.set(enclosingScopeInDom(this.host));
    this.appDir.check(this.kitDir());
  }

  ngDoCheck(): void {
    this.appDir.check(this.kitDir());
  }
}

/**
 * @internal
 * Host directive for base components (`base-elements`). They have no setting of their own.
 * Inside a kit component they write no `dir`: writing it again would undo an element in between
 * that sets its own (the always-LTR media players, or an app's `dir` wrapper around a custom
 * view). On their own (no enclosing kit component) they follow the global setting.
 * "Inside" is in the injector or, for one the app declares in a custom view, in the DOM.
 */
@Directive({
  // Only ever applied through `hostDirectives`, never by this selector in a template; the
  // repo's `app` prefix rule is for the sample app.
  // eslint-disable-next-line @angular-eslint/directive-selector
  selector: '[cometchatBaseLayoutDirection]',
  standalone: true,
  host: { '[attr.dir]': 'dir()' },
})
export class CometChatBaseLayoutDirectionDirective implements OnInit, DoCheck {
  private readonly host: Element = inject(ElementRef).nativeElement;

  private readonly parent = inject(COMETCHAT_LAYOUT_DIRECTION_SCOPE, { optional: true });

  /** With no `parent` (declared in the app's custom view): whether a kit component is above it in the DOM. */
  private readonly insideKitInDom = signal(false);

  private readonly globalAtCreation = getGlobalLayoutDirection();

  private readonly appDir = new AppDir(this.host);

  /** The global setting when used on its own; nothing inside a kit component. */
  private readonly kitDir = computed(() =>
    this.parent || this.insideKitInDom()
      ? undefined
      : resolveLayoutDirection({ global: this.globalAtCreation })
  );

  /** The kit's direction when used on its own; else the app's own `dir` on the element, if any. */
  readonly dir = computed(() => this.kitDir() ?? this.appDir.value() ?? undefined);

  ngOnInit(): void {
    if (!this.parent) this.insideKitInDom.set(enclosingScopeInDom(this.host) !== null);
    this.appDir.check(this.kitDir());
  }

  ngDoCheck(): void {
    this.appDir.check(this.kitDir());
  }
}
