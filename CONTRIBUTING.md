# Contributing

This repository holds what the [website](https://github.com/BlueprintrApp/blueprintr-web) and the [command line](https://github.com/BlueprintrApp/blueprintr-cli) share, published as [@blueprintr/core](https://www.npmjs.com/package/@blueprintr/core): the registries, project detection and the commands of each package manager. It has no dependencies, so there is nothing to install. [AGENTS.md](AGENTS.md) holds the project rules; this is the short version for a change.

## Set up once

Use Node.js 22 or newer.

```sh
bash scripts/install-hooks.bash   # commit messages, secret files, and all checks before a push
npm test
```

## Make a change

1. Branch from the latest `main`, with one concern for each branch: `feat/…`, `fix/…`, `refactor/…`, `test/…`, `docs/…` or `chore/…`.
2. Put code where it belongs:
   - a registry: its own file in `src/registries`, listed in `src/registries/index.js`;
   - how packages are added: `src/install.js`;
   - the other commands: `src/manager-actions.js`;
   - which files mean which project: `src/detect.js`;
   - types: the `.d.ts` file beside each module.
3. Add or update tests for the behaviour you change. A bug fix starts with a test that fails without the fix.
4. Update the README when a command, a setting or what is supported changes.

## Check before pushing

```sh
npm run check
```

The pre-push hook runs the same command, and CI repeats the checks. Do not skip or delete a test to get a green result.

## Pull request

- Use a title such as `fix: accept npm package names in Deno projects`.
- Fill in [the template](.github/pull_request_template.md): what changes for people, the checks you ran and their results, and how to undo it.
- Keep `.env` files, secrets, build output and unrelated changes out of the diff.

## Release

Raise `version` in `package.json` in a pull request. After the merge, when CI has passed on `main`, the `Release` workflow hands the new version to npm, where it waits, and makes the GitHub release. A maintainer approves it with a second factor, on npmjs.com or with `npm stage list` and `npm stage approve <id>`, and then it is live. A merge that does not raise the version releases nothing. For that, the package's settings on npm must name this repository and `release.yml` as its trusted publisher, without "Allow npm publish".
