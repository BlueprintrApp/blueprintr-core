import type { CatalogPackageSummary, CatalogPackageDetails } from './catalog.js';

export interface NpmSearchResult extends CatalogPackageSummary {
  keywords: string[];
  score: number;
  links: Record<string, unknown>;
}

export interface NpmPackageDetails extends CatalogPackageDetails {
  license: string;
  homepage: string;
  repository: unknown;
  keywords: string[];
  maintainers: number;
  published: string;
  readme: string;
}

export { RegistryError } from './http.js';

export function checkSearch(query: unknown, size: unknown): { search: string; resultSize: number };
export function searchNpmPackages(
  query: string,
  size?: number,
  options?: { signal?: AbortSignal },
): Promise<NpmSearchResult[]>;
export function getNpmPackage(
  name: string,
  options?: { signal?: AbortSignal },
): Promise<NpmPackageDetails>;
export function isNpmPackageName(name: unknown): boolean;
export function isNpmPackageSpec(spec: unknown): boolean;
