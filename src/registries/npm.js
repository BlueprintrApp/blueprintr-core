import { registryErrors } from '../http.js';
import { getNpmPackage, isNpmPackageName, searchNpmPackages } from '../npm-registry.js';
import { details, httpsUrl, purl, summary } from './shared.js';

const errors = registryErrors({ subject: 'the npm registry', host: 'registry.npmjs.org' });
const SEMVER = /^\d+\.\d+\.\d+(?:-[a-z\d.-]+)?(?:\+[a-z\d.-]+)?$/i;

export const npm = {
  id: 'npm',
  name: 'npm',
  languages: ['JavaScript', 'TypeScript'],
  source: 'https://registry.npmjs.org',
  searchMode: 'keyword',
  nameExample: 'react',
  isValidName: isNpmPackageName,
  isValidVersion: (version) => typeof version === 'string' && SEMVER.test(version),
  packageUrl: (name, version) =>
    `https://www.npmjs.com/package/${name}${version ? `/v/${encodeURIComponent(version)}` : ''}`,
  purl: (name, version) => purl('npm', name.split('/'), version),
  async search(query, size = 20, options = {}) {
    const results = await searchNpmPackages(query, size, options);
    return results.map((item) => summary(npm, item)).filter(Boolean);
  },
  async getPackage(name, options = {}) {
    const item = await getNpmPackage(name, options);
    return details(npm, { ...item, repository: httpsUrl(item.repository) }, errors);
  },
};
