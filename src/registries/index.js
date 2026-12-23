import { RegistryError } from '../http.js';
import { clojars } from './clojars.js';
import { conda } from './conda.js';
import { cpan } from './cpan.js';
import { crates } from './crates.js';
import { cran } from './cran.js';
import { go } from './go.js';
import { hackage } from './hackage.js';
import { hex } from './hex.js';
import { jsr } from './jsr.js';
import { maven } from './maven.js';
import { npm } from './npm.js';
import { nuget } from './nuget.js';
import { packagist } from './packagist.js';
import { pub } from './pub.js';
import { pypi } from './pypi.js';
import { rubygems } from './rubygems.js';

/** Every supported registry, in the order Blueprintr lists them. */
export const ECOSYSTEMS = Object.freeze([
  npm,
  jsr,
  pypi,
  conda,
  maven,
  nuget,
  crates,
  go,
  packagist,
  rubygems,
  pub,
  hex,
  cran,
  cpan,
  clojars,
  hackage,
]);

const byId = new Map(ECOSYSTEMS.map((ecosystem) => [ecosystem.id, ecosystem]));

export function getEcosystem(id = 'npm') {
  const key = String(id ?? 'npm')
    .trim()
    .toLowerCase();
  const ecosystem = byId.get(key || 'npm');
  if (!ecosystem) {
    throw new RegistryError(
      `Unsupported ecosystem "${String(id).slice(0, 40)}". Available: ${[...byId.keys()].join(', ')}.`,
      400,
      'UNSUPPORTED_ECOSYSTEM',
    );
  }
  return ecosystem;
}
