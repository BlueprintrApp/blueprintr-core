# Security policy

## Supported version

Security fixes go into a new version of `@blueprintr/core` on npm. Older versions do not receive fixes.

## Reporting a vulnerability

Do not report vulnerabilities in public issues or pull requests. Use GitHub's private vulnerability reporting for this repository. If that is unavailable, contact the maintainers privately through GitHub. Include:

- the version, and the registry or package manager it is about;
- the shortest code or package name that shows it;
- what someone could do with it.

Do not send unusual load to a registry while testing. Do not send real tokens or other people's data.

The website and the command line both use this package, so a problem here affects both.

## Secrets

- No npm token is stored in this repository or its workflows; do not add one. The `Release` workflow uses npm's trusted publishing instead.
