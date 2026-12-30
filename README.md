# @blueprintr/core

Shared logic for Blueprintr: package search, package metadata, project detection and install plans for 16 package registries. It is used by the [Blueprintr CLI](https://github.com/BlueprintrApp/blueprintr-cli) and the Blueprintr web server.

Requires Node.js 22 or newer. No dependencies.

```sh
npm install @blueprintr/core
```

## Registries

| Ecosystem   | Languages                      | Search                                 | Install                                      |
| ----------- | ------------------------------ | -------------------------------------- | -------------------------------------------- |
| `npm`       | JavaScript, TypeScript         | keyword                                | npm, pnpm, Yarn, Bun                         |
| `jsr`       | TypeScript, JavaScript         | keyword                                | Deno, `npx jsr`                              |
| `pypi`      | Python                         | exact name                             | pip, uv, Poetry, Pipenv, PDM                 |
| `conda`     | Python, R, C/C++ (conda-forge) | keyword                                | conda, mamba, pixi                           |
| `maven`     | Java, Kotlin, Scala, Groovy    | keyword, or exact `groupId:artifactId` | Maven, Gradle, Gradle (Kotlin), sbt snippets |
| `nuget`     | C#, F#, Visual Basic           | keyword                                | .NET CLI, PackageReference snippet           |
| `crates`    | Rust                           | keyword                                | Cargo                                        |
| `go`        | Go                             | exact module path                      | `go get`                                     |
| `packagist` | PHP                            | keyword                                | Composer                                     |
| `rubygems`  | Ruby                           | keyword                                | Bundler, gem                                 |
| `pub`       | Dart, Flutter                  | exact name                             | Dart, Flutter                                |
| `hex`       | Elixir, Erlang, Gleam          | keyword                                | Mix, rebar3 snippets                         |
| `cran`      | R                              | keyword                                | R, renv, pak snippets                        |
| `cpan`      | Perl                           | keyword                                | cpanm, cpanfile snippet                      |
| `clojars`   | Clojure                        | keyword                                | Clojure CLI, Leiningen snippets              |
| `hackage`   | Haskell                        | exact name                             | Cabal, Stack snippets                        |

**Search** says what a registry's API supports. _keyword_ searches names and descriptions. _exact name_ means the registry offers no search API (PyPI, the Go module proxy) or none for other clients (pub.dev), so a search is a lookup of that exact name.

**Order.** Results keep the registry's own order, with exact name matches first. Two registries let many publishers use the same name, and list them by upload time or alphabetically, so @blueprintr/core orders those matches itself:

- Maven Central: by the number of releases in the repository, weighted towards a group named after the project (`com.google.code.gson:gson`).
- JSR: the standard library (`@std`), then packages JSR features, then the number of releases.

**Versions.** The version offered is the newest stable one. Maven Central, conda-forge and Clojars can name an alpha or a release candidate as their latest; it is used only when a package has no stable release.

**Install** lists native add commands, or a snippet to paste where an ecosystem has no add command. Blueprintr never edits a manifest itself.

**Manage** lists, checks, updates, installs, removes, audits and explains packages with the project's own package manager. `listManagers` reports the `actions` each one supports:

| Managers                                                                                     | list, outdated, update | install | remove | audit       | why |
| -------------------------------------------------------------------------------------------- | ---------------------- | ------- | ------ | ----------- | --- |
| npm, pnpm, Yarn, Bun, Deno, uv, Composer, .NET CLI                                           | yes                    | yes     | yes    | own command | yes |
| pip, Poetry, Pipenv, PDM, Cargo, Go, Bundler                                                 | yes                    | yes     | yes    | osv-scanner | yes |
| Dart, Flutter                                                                                | yes                    | yes     | yes    | osv-scanner | no  |
| Mix                                                                                          | yes                    | yes     | no     | own command | yes |
| pixi                                                                                         | yes                    | yes     | yes    | no          | yes |
| gem                                                                                          | yes                    | no      | yes    | no          | yes |
| conda, mamba                                                                                 | yes                    | no      | yes    | no          | no  |
| `npx jsr`                                                                                    | no                     | no      | yes    | no          | no  |
| Gradle, renv, Cabal                                                                          | no                     | no      | no     | osv-scanner | no  |
| Maven, Stack, sbt, PackageReference, rebar3, R, pak, cpanm, cpanfile, Clojure CLI, Leiningen | no                     | no      | no     | no          | no  |

An audit plan carries what is needed to read its result correctly. The .NET CLI exits with 0 even when it finds vulnerable packages (`problemText`), and osv-scanner cannot check pip requirements without exact versions (`snapshot`). Maven and Stack have no audit, because osv-scanner would skip some of their packages and still report that all is well.

pip and the .NET CLI update one named package at a time. Yarn 2 and newer has no `outdated` command and also updates by name. An unsupported action is an error that says what to do instead.

Every response is read live from the registry's own API, with a `User-Agent` that identifies Blueprintr. Nothing is cached and nothing is scraped.

## Entry points

| Import                             | Purpose                                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| `@blueprintr/core/ecosystems`      | `listEcosystems`, `getEcosystem`, `searchEcosystems`, `resolveEcosystemIds`, `RegistryError`    |
| `@blueprintr/core/install`         | `getInstallPlan`, `listInstallPlans`, `listManagers`, `parsePackageSpec`, `COMMAND_EXECUTABLES` |
| `@blueprintr/core/actions`         | `getActionPlan`, `ACTIONS`                                                                      |
| `@blueprintr/core/managers`        | `getManagerFacts`, `OSV_SCANNER`                                                                |
| `@blueprintr/core/detect`          | `detectEcosystems`, `findProject`, `PROJECT_FILES`                                              |
| `@blueprintr/core/http`            | `RegistryError`, `registryErrors`, `requestRegistry`                                            |
| `@blueprintr/core/npm-registry`    | `searchNpmPackages`, `getNpmPackage`, `isNpmPackageSpec` (1.0 API, unchanged)                   |
| `@blueprintr/core/project`         | `resolveProjectRoot`, `readPackageJson`, `validateProject` (1.0 API, unchanged)                 |
| `@blueprintr/core/package-manager` | `detectPackageManager`, `getInstallCommand` (1.0 API, unchanged), `detectYarnVariant`           |
| `@blueprintr/core/catalog`         | Type-only catalog contract                                                                      |
| `@blueprintr/core/lockfile`        | `readLockfile`, `onlyPublic`, `compareWithManifest`, `LockfileError`                            |
| `@blueprintr/core/check`           | `checkPackages`, `settlePublic`                                                                 |
| `@blueprintr/core/vulnerabilities` | `findVulnerabilities`, `readAdvisory`, `SEVERITIES`                                             |
| `@blueprintr/core/npm-releases`    | `getNpmReleases`, `isOnNpm`                                                                     |
| `@blueprintr/core/versions`        | `newerThan`, `nearestFix`, `fixForAll`, `isCompatible`, `compareVersions`                       |
| `@blueprintr/core/upgrade`         | `getAddPlans`, `getDeepUpdatePlan`, `getOverride`, `rangeFor`                                   |
| `@blueprintr/core/create`          | `listStarters`, `listExtras`, `getCreatePlan`, `packagesForExtras`                              |

Type declarations ship next to each module (`*.d.ts`).

```js
import { getEcosystem, searchEcosystems } from '@blueprintr/core/ecosystems';
import { getActionPlan } from '@blueprintr/core/actions';
import { getInstallPlan } from '@blueprintr/core/install';

const crates = getEcosystem('crates');
const [first] = await crates.search('serde', 5);
const details = await crates.getPackage(first.name);
// { name, version, description, license, homepage, repository, published, registryUrl, purl, ... }

const plan = getInstallPlan({ ecosystem: 'crates', name: details.name, version: details.version });
// { kind: 'command', command: 'cargo', args: ['add', 'serde@1.0.230'], display: 'cargo add serde@1.0.230' }

getActionPlan({ ecosystem: 'crates', action: 'remove', name: 'serde' });
// { command: 'cargo', args: ['remove', 'serde'], display: 'cargo remove serde', successCodes: [0], ... }

const { results } = await searchEcosystems('json', { ecosystems: 'npm,pypi,crates', size: 5 });
// One entry per registry: { ecosystem, status: 'ok' | 'error' | 'timeout', packages, error? }
```

`searchEcosystems` asks several registries at once with bounded concurrency, a per-registry timeout and an overall deadline. Results stay grouped by registry and are never merged into one ranking, and a failing registry is reported beside the others.

### Check a JavaScript project

`readLockfile` reads the lockfile of npm, pnpm, Yarn or Bun without running anything. Core has no YAML reader, so pass one for pnpm and newer Yarn, and let it refuse aliases:

```js
import { parse } from 'yaml';
import { checkPackages, settlePublic } from '@blueprintr/core/check';
import { readLockfile } from '@blueprintr/core/lockfile';

const files = new Map([['pnpm-lock.yaml', content]]);
const list = await readLockfile(files, { parseYaml: (text) => parse(text, { maxAliasCount: 0 }) });
const report = await checkPackages(await settlePublic(list));
// { vulnerabilities: { ok: true, problems }, updates: { ok: true, updates, deprecated } }
```

A part with `ok: false` was not checked and has an `error`. Do not show it as healthy. `settlePublic` leaves out packages that are not on the public npm registry, and names them in `leftOut`.

## Development

```sh
npm test
```

The tests use recorded registry response shapes through a mocked `fetch`, so they need no network access.
