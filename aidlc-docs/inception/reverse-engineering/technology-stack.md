# Technology Stack

## Programming Languages
- TypeScript — primary (components, services, utils).
- HTML templates, CSS/SCSS for styling.

## Frameworks / Core
- Angular `^21.0.0` — standalone components, signals, `OnPush` change detection.
- `@cometchat/chat-sdk-javascript` `^4.1.11` — chat models + transport.

## Styling
- Global CSS custom properties (`css-variables.css`) + BEM per-component CSS with override variables.

## Build / Tooling
- Angular CLI + ng-packagr (library build).
- ESLint (`eslint.config.mjs`), Prettier.

## Testing
- vitest — unit + property-based specs (`*.property.spec.ts`).
- Playwright — `e2e/` (incl. `e2e/message-composer`).
- pa11y (`.pa11yci.json`) — accessibility checks.

## Docs / Demos
- Storybook (`.storybook/`, `*.stories.ts`).
- MDX docs under `docs/components/`.
- `projects/sample-app` — runnable demo app.
