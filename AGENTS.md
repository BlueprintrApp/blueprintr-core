# Blueprintr repository instructions

This repository holds what the [website](https://github.com/BlueprintrApp/blueprintr-web) and the [command line](https://github.com/BlueprintrApp/blueprintr-cli) share, published as [@blueprintr/core](https://www.npmjs.com/package/@blueprintr/core): the registries, project detection and the commands of each package manager. It has no dependencies, so there is nothing to install.

Preserve existing work. Never print or commit private environment files, tokens or keys.

## Rules

- Keep it free of dependencies. The caller passes a YAML reader for the lockfiles that need one.
- Use only a registry's own public API, within its terms. Never scrape a page, and never add an index or a cache.
- Check every name and version against the registry's rules before it becomes part of a command.
- A command is a list of separate arguments, never one line of shell text.
- Where a manager has no add command, return the lines to paste. Never edit a manifest.
- A plan that cannot check everything must say so instead of passing.
- Send no package name anywhere unless the lockfile, or npm itself, says that it is public.
- Starters and extras in `src/create.js` are chosen by hand. Check that each exists and is not deprecated before adding it.
- Tests use recorded answers and never the network.

## Words

Say what happens, in plain words and sentence case. An error says what went wrong and what to do. Never show a number that was not measured.

## Checks

Run this before pushing. The pre-push hook runs it too:

```sh
npm run check
```

Every pull request, and `main` after every merge, must pass `test (22)` and `test (24)`. Never get a green result by deleting, disabling or weakening a check or test.

## Commits and pull requests

Use short imperative summaries with `feat:`, `fix:`, `refactor:`, `test:`, `docs:` or `chore:`. Keep one concern in each pull request and fill in [the template](.github/pull_request_template.md). See [CONTRIBUTING.md](CONTRIBUTING.md).
