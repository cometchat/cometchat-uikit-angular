# CometChat UI Kit for Angular

This repository is the CometChat Angular UI Kit (v5), an npm workspace that publishes the library
`@cometchat/chat-uikit-angular` (from `projects/cometchat-uikit`) and holds a sample app, Storybook and
the docs source. App developers use the library to add chat and calling UI to an Angular app. README.md
is for people who install the kit; this file is for agents and people who change the kit itself.

Releases are published to this repository from CometChat's internal source by an automated pipeline.
A change merged here is overwritten by the next release unless a maintainer carries it upstream, so
small fixes are welcome as pull requests and larger changes should start with an issue.

## Commands
- Toolchain: Node >=20.19.0 (`engines`; `.nvmrc` pins 24), npm 10 (`packageManager` npm@10.9.3),
  Angular 21 and TypeScript ~5.9 for development. The library's peer range is Angular >=18 <23.
- Install: `npm ci`
- Build the library: `npm run build:lib`; sample app: `npm run build:app`
- Lint: `npm run lint` (`npm run lint:fix` to autofix); format: `npm run format` / `npm run format:check`
- Typecheck: `npx tsc -b --noEmit`
- Unit tests (Vitest): `npm test`; watch: `npm run test:watch`; coverage: `npm run test:coverage`
- One test file: `npx vitest run projects/cometchat-uikit/src/lib/components/cometchat-conversations/cometchat-conversations.component.spec.ts`
- Sample app: `npm start`. Storybook: `npm run storybook`; static build: `npm run build-storybook`.
- E2E (Playwright, needs your own CometChat app keys in a git-ignored `.env`, see `e2e/.env.example`):
  `npm run e2e`. Do not run it without keys.
- Local gate: `npm run verify` (lockfile, versions, lint, typecheck, related unit tests, library build).
  It compares against `origin/v5` (run `git fetch origin` first); `--base <ref>` or `VERIFY_BASE` overrides it.
- What this repository's CI runs on a PR to `v5` (the workflow file in .github/workflows): `npx tsc -b --noEmit`,
  `npx ng build cometchat-uikit`, `npx ng build sample-app`, and `npx vitest run` in four shards.
  A PR must pass those.

## Layout
- `projects/cometchat-uikit/`: the library. The public entry is `projects/cometchat-uikit/src/public-api.ts`;
  code is in `projects/cometchat-uikit/src/lib/` (components, services, utils, resources/CometChatLocalize,
  styles, events, formatters).
- `projects/sample-app/`: sample app (app code in `projects/sample-app/src/app/`, credentials in `projects/sample-app/src/environments/environment.ts`).
- `e2e/`: Playwright specs. `.storybook/`: Storybook config. `docs/`: Mintlify docs source.
- `scripts/`: repository tooling (verify, hooks, accessibility audits).
- dist/ and .angular/ are build output (git-ignored): never edit them.

## Conventions
- Components are standalone, `OnPush`, with a class, `.html` template and `.css` file per component
  (see `projects/cometchat-uikit/src/lib/components/cometchat-conversations/`). Selectors use the `cometchat-` prefix in kebab-case.
- Use `safeEffect()` from `projects/cometchat-uikit/src/lib/utils/safe-effect.ts`, not Angular's `effect()`, and no `console.log()`
  or `debugger;` in library code.
- Do not bypass Angular's sanitizer (`bypassSecurityTrust*` is a lint error); sanitize HTML with
  `HtmlSanitizerService`.
- Theming uses `--cometchat-*` CSS variables from `projects/cometchat-uikit/src/lib/styles/css-variables.css`; prefer CSS
  logical properties for RTL. User-visible text goes through `CometChatLocalize`.
- Prettier (`.prettierrc`): single quotes, 2 spaces, 100 columns, semicolons. Tests sit beside the code as
  `*.spec.ts`.
- Commits: Conventional Commits, `type(scope): summary` (for example `fix(conversations): keep unread badge`).
- Branches (lowercase kebab-case, hyphens only):
  - CometChat team: `feature/<name>`, `docs/<name>`, `release/<version>`, `chore/<task>`, `hotfix/<issue>`
  - Community contributors: `fix/<description>`, `docs/<description>`, `community/<description>`

## Boundaries
- **Always:** run the CI commands above (and `npm run lint`) before a PR and report them with exit
  codes; add an entry under Unreleased in CHANGELOG.md for user-visible changes; keep the public API
  backwards compatible; take CometChat behaviour from https://www.cometchat.com/docs/ui-kit/angular/overview
  or the code, never memory; update this file in the same PR when a command or path in it changes.
- **Ask first (open an issue):** public API changes or breaking changes, new dependencies, version
  bumps, changes to build, release or CI files, changes to the sample app's credentials setup.
- **Never:**
  - Commit App IDs, auth keys, REST API keys or tokens. Keep `projects/sample-app/src/environments/environment.ts`
    at its placeholders and put real keys in the git-ignored `.env`. Enforced by the pre-commit hook
    (`scripts/pre-commit-checks.sh`, installed by `npm install` unless you have your own hooks, or by
    `npm run hooks:install`), which also runs gitleaks when installed; a clone without hooks is not checked.
  - Hand-edit generated output (dist/, .angular/). Enforced by `.gitignore` (not tracked).
  - Bump the version or publish a release. Not enforced by a check in this repository.
  - Commit with `--no-verify`. Not enforced by a check; it skips the hooks above.

## More context
- README.md (setup, testing), CHANGELOG.md, SECURITY.md, SUPPORT.md, CONTRIBUTING.md.
- Docs for this kit: https://www.cometchat.com/docs/ui-kit/angular/overview
- https://www.cometchat.com/docs/agent-skills covers the CometChat skills that help agents integrate
  the kit into an app; this file is about changing the kit itself.
