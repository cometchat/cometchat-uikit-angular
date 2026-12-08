# Contributing to CometChat UI Kit for Angular

Thank you for helping improve the CometChat Angular UI Kit. Bug reports, fixes and docs improvements are welcome.

Releases are published to this repository from CometChat's internal source by an automated pipeline.
A change merged here is overwritten by the next release unless a maintainer carries it upstream, so
small fixes are welcome as pull requests and larger changes should start with an issue.

## Reporting issues

Open a [GitHub issue](https://github.com/cometchat/cometchat-uikit-angular/issues) and include:

- The kit and version (`@cometchat/chat-uikit-angular`), and the Chat SDK version
- Browser and OS, Angular version, and Node version
- Steps to reproduce, expected result and actual result
- Console output or logs (with App IDs, Auth Keys, auth tokens and user data removed), and a minimal repro if you can

Security problems must not go in a public issue. Follow [SECURITY.md](SECURITY.md).

## Submitting changes

1. Fork the repository and clone your fork.
2. Create a branch from `v5` using the naming rules below.
3. Make the change. Keep the public API backwards compatible and add or update tests.
4. Run the checks and fix what fails:
   ```sh
   npm ci
   npx tsc -b --noEmit
   npm run lint
   npx ng build cometchat-uikit
   npm test
   ```
   `npm run verify` runs most of these in one go against `origin/v5`; the pre-push hook runs it too.
5. Commit with a clear Conventional Commits message, `type(scope): summary`, for example
   `fix(users): keep selection while searching`.
6. Push the branch to your fork.
7. Open a pull request against `v5` and fill in the template.

## Branch naming

Use lowercase kebab-case with no special characters except hyphens.

- Community contributors: `fix/<description>`, `docs/<description>`, `community/<description>`
  (for example `fix/conversation-list-scroll-jump`, `docs/readme-install-steps`)
- CometChat team: `feature/<name>`, `docs/<name>`, `release/<version>`, `chore/<task>`, `hotfix/<issue>`

`feature/`, `release/`, `chore/` and `hotfix/` are for CometChat organization members.

## Pull request checklist

- The type check, lint, library build and `npm test` pass
- Tests are added or updated for the change
- CHANGELOG.md has an entry for any user-visible change
- README or the docs are updated if behaviour changed
- No App IDs, auth keys, REST API keys or tokens are committed
- The description says what changed, why, and how you tested it

## Using an AI coding agent?

[AGENTS.md](AGENTS.md) has the commands and rules for this repository. Claude Code, Codex, Cursor,
GitHub Copilot and Gemini CLI read it.

## License

By contributing you agree that your contribution is covered by the terms in [LICENSE.md](LICENSE.md).

## Questions?

Open an issue, or see the [CometChat docs](https://www.cometchat.com/docs).
