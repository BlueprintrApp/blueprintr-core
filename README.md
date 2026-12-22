# @blueprintr/core

Shared logic for Blueprintr: npm registry search and lookup, project detection, and package-manager install commands. It is used by the [Blueprintr CLI](https://github.com/BlueprintrApp/blueprintr-cli) and the Blueprintr web server.

Requires Node.js 22 or newer.

```sh
npm install @blueprintr/core
```

## Entry points

| Import | Purpose |
| --- | --- |
| `@blueprintr/core/npm-registry` | `searchNpmPackages`, `getNpmPackage`, `isNpmPackageSpec`, `RegistryError` |
| `@blueprintr/core/project` | `resolveProjectRoot`, `readPackageJson`, `validateProject` |
| `@blueprintr/core/package-manager` | `detectPackageManager`, `getInstallCommand`, `SUPPORTED_PACKAGE_MANAGERS` |
| `@blueprintr/core/catalog` | Type-only catalog contract (`CatalogAdapter`) |

Type declarations ship next to each module (`*.d.ts`).

## Development

```sh
npm test
```

The tests use mocked registry responses, so they need no network access.
